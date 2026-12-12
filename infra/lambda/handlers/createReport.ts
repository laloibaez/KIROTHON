/**
 * POST /reports — crea un reporte ciudadano.
 *
 * Corrección: los atributos que son clave de un índice (urgency) NO se escriben
 * como null; DynamoDB lo rechaza ("Type mismatch for Index Key urgency") y eso
 * hacía fallar con 500 todos los reportes nuevos. Ahora se omiten hasta que
 * classifyReport los asigna (índice disperso).
 *
 * Foto (opcional): se lee del bucket privado, se revisa (utils/photoCheck.ts),
 * se registra su hash y se genera una copia pública sin metadatos en public/.
 * Si la fecha de toma está fuera de rango se descarta SOLO la foto.
 *
 * POST /authority/reports — PRIVADO (JWT + trama-autoridad o trama-admin, comprobado aquí).
 * El personal crea un reporte con tipo y urgencia elegidos: no pasa por la clasificación automática,
 * queda «por atender», con historial de creación. La foto se revisa igual pero no se descarta:
 * la decisión la toma la autoridad viendo el resultado de la revisión.
 */
import { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { PutCommand } from '@aws-sdk/lib-dynamodb';
import { LambdaClient, InvokeCommand } from '@aws-sdk/client-lambda';
import { S3Client, GetObjectCommand, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { createHash, randomUUID } from 'crypto';
import { ddb, TABLE_NAME } from '../utils/dynamo';
import { ok, error } from '../utils/response';
import { zoneAttributes } from '../zones/zones';
import { getCaller, isStaff, callerName } from '../trama/auth';
import { REPORT_TYPES } from '../utils/reportPublic';
import { takeSubmission, whoKey, GUEST_LIMITS, ACCOUNT_LIMITS, RATE_LIMIT_MESSAGE } from '../utils/rateLimit';
import { evaluatePhoto, readFileMeta, sanitizeDeclared, stripMetadata, imageKind, PHOTO_MESSAGES, PhotoCheck } from '../utils/photoCheck';

const region = process.env.REGION || 'us-east-2';
const lambdaClient = new LambdaClient({ region });
const s3 = new S3Client({ region });
const BUCKET = process.env.PHOTOS_BUCKET!;
const HASH_TABLE = process.env.PHOTO_HASH_TABLE_NAME!;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const PHOTO_KEY_RE = /^photos\/[0-9a-f-]{36}\.(jpe?g|png|webp|heic|gif)$/i;

const approx3 = (v: number) => Math.round(v * 1000) / 1000;

/** null = no se envió; 'invalid' = envío incompleto o fuera de rango; si no, atributos listos para guardar. */
export function parseReporterOrigin(lat: unknown, lng: unknown, acc: unknown):
  | null | 'invalid' | { reporterLatitude: number; reporterLongitude: number; reporterAccuracy?: number } {
  if (lat === undefined && lng === undefined) return null;
  if (lat === null && lng === null) return null;
  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return 'invalid';
  const out: { reporterLatitude: number; reporterLongitude: number; reporterAccuracy?: number } = { reporterLatitude: approx3(lat), reporterLongitude: approx3(lng) };
  if (typeof acc === 'number' && Number.isFinite(acc) && acc >= 0 && acc <= 100000) out.reporterAccuracy = Math.round(acc);
  return out;
}

const isConditionalFail = (e: unknown) => e instanceof Error && e.name === 'ConditionalCheckFailedException';

/** true si el hash ya estaba registrado (foto repetida). */
async function registerHash(hash: string, reportId: string): Promise<boolean> {
  try {
    await ddb.send(new PutCommand({
      TableName: HASH_TABLE,
      Item: { hash, reportId, firstSeenAt: new Date().toISOString() },
      ConditionExpression: 'attribute_not_exists(#h)',
      ExpressionAttributeNames: { '#h': 'hash' },
    }));
    return false;
  } catch (e) {
    if (isConditionalFail(e)) return true;
    throw e;
  }
}

async function processPhoto(photoKey: string, reportId: string, lat: number, lng: number, declaredRaw: unknown, keepRejected = false) {
  const obj = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: photoKey }));
  if ((obj.ContentLength ?? 0) > MAX_PHOTO_BYTES) throw Object.assign(new Error('La foto supera 5 MB'), { status: 400 });
  const body = Buffer.from(await obj.Body!.transformToByteArray());
  const sha256 = createHash('sha256').update(body).digest('hex');
  const declared = sanitizeDeclared(declaredRaw);
  const declaredHash = typeof (declaredRaw as { originalSha256?: unknown })?.originalSha256 === 'string'
    && /^[0-9a-f]{64}$/.test((declaredRaw as { originalSha256: string }).originalSha256)
    ? (declaredRaw as { originalSha256: string }).originalSha256 : null;

  const dupFile = await registerHash(sha256, reportId);
  const dupOriginal = declaredHash ? await registerHash(`orig:${declaredHash}`, reportId) : false;

  const check: PhotoCheck = evaluatePhoto({
    fileMeta: await readFileMeta(body), declared, kind: imageKind(body),
    reportLat: lat, reportLng: lng, duplicate: dupFile || dupOriginal, sha256,
  });

  if (check.status === 'rechazada' && !keepRejected) {
    await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: photoKey }));
    return { check, photoKey: null, publicPhotoKey: null };
  }
  const clean = stripMetadata(body);
  let publicPhotoKey: string | null = null;
  if (clean) {
    publicPhotoKey = `public/${reportId}.${imageKind(body) === 'png' ? 'png' : 'jpg'}`;
    await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: publicPhotoKey, Body: clean, ContentType: imageKind(body) === 'png' ? 'image/png' : 'image/jpeg' }));
  }
  return { check, photoKey, publicPhotoKey };
}

export const handler = async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> => {
  const staffRoute = event.routeKey === 'POST /authority/reports';
  const caller = getCaller(event);
  if (staffRoute) {
    if (!caller) return error('Necesitas iniciar sesión.', 401);
    if (!isStaff(caller)) return error('Tu cuenta no tiene permisos para esta acción.', 403);
  }
  let body: Record<string, unknown>;
  try { body = JSON.parse(event.body || '{}'); } catch { return error('El cuerpo no es JSON válido', 400); }
  const { description, latitude, longitude, photoKey, photoMeta, reporterLatitude, reporterLongitude, reporterAccuracy } = body as {
    description?: unknown; latitude?: unknown; longitude?: unknown; photoKey?: unknown; photoMeta?: unknown;
    reporterLatitude?: unknown; reporterLongitude?: unknown; reporterAccuracy?: unknown;
  };

  if (typeof description !== 'string' || description.trim().length < 1 || description.length > 500) {
    return error('description es requerida y debe tener entre 1 y 500 caracteres', 400);
  }
  if (typeof latitude !== 'number' || typeof longitude !== 'number' || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
    return error('latitude y longitude son requeridos y deben ser coordenadas válidas', 400);
  }
  const { type: staffType, urgency: staffUrgency } = body as { type?: unknown; urgency?: unknown };
  if (staffRoute) {
    if (!(REPORT_TYPES as readonly unknown[]).includes(staffType)) return error(`type es requerido: ${REPORT_TYPES.join(', ')}`, 400);
    if (typeof staffUrgency !== 'number' || !Number.isInteger(staffUrgency) || staffUrgency < 1 || staffUrgency > 5) return error('urgency es requerida: entero de 1 a 5', 400);
  }
  if (photoKey !== undefined && photoKey !== null && (typeof photoKey !== 'string' || !PHOTO_KEY_RE.test(photoKey))) {
    return error('photoKey inválido: usa el valor devuelto por /presigned-url', 400);
  }

  // Contra spam: máximo de envíos por hora y por día (personas sin cuenta por IP; con cuenta por usuario). El personal no tiene tope.
  if (!staffRoute) {
    const ip = (event.requestContext as { http?: { sourceIp?: string } } | undefined)?.http?.sourceIp ?? 'desconocida';
    const allowed = await takeSubmission(caller ? whoKey('sub', caller.sub) : whoKey('ip', ip), caller ? ACCOUNT_LIMITS : GUEST_LIMITS);
    if (!allowed) return error(RATE_LIMIT_MESSAGE, 429);
  }

  // Punto A (opcional): desde dónde se creó el reporte. Se guarda aproximado (~110 m) y solo lo ve la autoridad.
  const origin = parseReporterOrigin(reporterLatitude, reporterLongitude, reporterAccuracy);
  if (origin === 'invalid') return error('reporterLatitude y reporterLongitude deben enviarse juntos y ser coordenadas válidas', 400);

  const now = new Date().toISOString();
  const reportId = randomUUID();
  const zone = zoneAttributes(latitude, longitude);

  try {
    let photo: Awaited<ReturnType<typeof processPhoto>> | null = null;
    if (typeof photoKey === 'string') {
      try {
        photo = await processPhoto(photoKey, reportId, latitude, longitude, photoMeta, staffRoute);
      } catch (e) {
        if (e instanceof Error && e.name === 'NoSuchKey') return error('La foto no se encontró: súbela otra vez antes de enviar', 400);
        if ((e as { status?: number }).status === 400) return error((e as Error).message, 400);
        throw e;
      }
    }

    // Solo atributos con valor: urgency/type/summary los pone classifyReport.
    const item: Record<string, unknown> = { reportId, createdAt: now, updatedAt: now, description: description.trim(), latitude, longitude, status: 'new', ...zone };
    // Con sesión (ruta POST /api/reports, JWT) el reporte guarda el id de la cuenta solo para poder
    // quitarlo si la persona elimina su cuenta. Nunca se publica ni llega al panel de autoridades.
    if (staffRoute && caller) {
      const by = callerName(event, caller);
      Object.assign(item, {
        type: staffType, urgency: staffUrgency, status: 'classified', classifiedBy: 'manual', source: 'autoridad',
        manualFields: ['type', 'urgency', 'description'], createdBy: by,
        history: [{ at: now, by, action: 'create', changes: {} }],
      });
    } else {
      // trackSeen: este reporte registra cuándo lo abre por primera vez una autoridad (firstSeenAt). Los anteriores no tienen el dato.
      item.trackSeen = true;
      if (caller) item.authorId = caller.sub;
    }
    if (origin) Object.assign(item, origin);
    if (photo?.photoKey) item.photoKey = photo.photoKey;
    if (photo?.publicPhotoKey) item.publicPhotoKey = photo.publicPhotoKey;
    if (photo) item.photoCheck = { status: photo.check.status, reasons: photo.check.reasons, takenAt: photo.check.takenAt, metaSource: photo.check.metaSource, sha256: photo.check.sha256 };

    await ddb.send(new PutCommand({ TableName: TABLE_NAME, Item: item }));

    const classifyFunctionName = process.env.CLASSIFY_FUNCTION_NAME;
    if (classifyFunctionName && !staffRoute) {
      await lambdaClient.send(new InvokeCommand({ FunctionName: classifyFunctionName, InvocationType: 'Event', Payload: Buffer.from(JSON.stringify({ reportId, createdAt: now })) }));
    }

    return ok({
      reportId, status: item.status, createdAt: now,
      zone: zone.zoneDistrito ? { distrito: zone.zoneDistrito, provincia: zone.zoneProvincia, departamento: zone.zoneDepartamento } : null,
      photo: photo ? { status: photo.check.status, reasons: photo.check.reasons, takenAt: photo.check.takenAt, message: PHOTO_MESSAGES[photo.check.status] } : null,
    }, 201);
  } catch (err) {
    console.error('createReport error:', err instanceof Error ? `${err.name}: ${err.message}` : 'unknown');
    return error('Error interno del servidor', 500);
  }
};

