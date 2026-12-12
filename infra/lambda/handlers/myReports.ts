/**
 * GET /api/my-reports — PRIVADO (JWT de cualquier cuenta). Cada persona ve SOLO sus reportes:
 * se buscan por el índice author-createdAt-index con el `sub` del token (nunca con un dato del cliente).
 * Los reportes enviados sin cuenta no tienen autor y no aparecen aquí.
 *
 * Por reporte: fecha, tipo, zona, estado, foto (URL firmada de 10 min) y `firstSeenAt`
 * (primera vez que una autoridad abrió el detalle). `seenTracking` distingue «aún no visto»
 * (reporte nuevo con seguimiento) de «sin registro» (reportes anteriores, sin ese dato).
 * Las coordenadas salen redondeadas a ~110 m. No se devuelve la descripción libre de otras personas ni datos del personal.
 */
import { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { BatchGetCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { ddb, TABLE_NAME } from '../utils/dynamo';
import { ok, error } from '../utils/response';
import { getCaller } from '../trama/auth';

const s3 = new S3Client({ region: process.env.REGION || 'us-east-2' });
const BUCKET = process.env.PHOTOS_BUCKET ?? '';
const MAX = 50;
type Rec = Record<string, unknown>;
const r3 = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null);
const str = (v: unknown) => (typeof v === 'string' ? v : null);

async function photoUrl(item: Rec): Promise<string | null> {
  const key = [item.publicPhotoKey, item.photoKey].find((k): k is string => typeof k === 'string' && /^(public|photos)\//.test(k));
  if (!key || !BUCKET) return null;
  try { return await getSignedUrl(s3, new GetObjectCommand({ Bucket: BUCKET, Key: key }), { expiresIn: 600 }); } catch { return null; }
}

export async function toMyReport(item: Rec) {
  const pc = item.photoCheck as { status?: unknown } | undefined;
  return {
    reportId: String(item.reportId),
    createdAt: String(item.createdAt),
    type: str(item.type),
    status: str(item.status),
    zone: str(item.zoneDistrito) ? { distrito: str(item.zoneDistrito), provincia: str(item.zoneProvincia), departamento: str(item.zoneDepartamento) } : null,
    lat: r3(item.latitude), lng: r3(item.longitude),
    hasPhoto: typeof item.publicPhotoKey === 'string' || typeof item.photoKey === 'string',
    photoStatus: str(pc?.status),
    photoUrl: await photoUrl(item),
    firstSeenAt: str(item.firstSeenAt),
    seenTracking: item.trackSeen === true,
  };
}

export const handler = async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> => {
  const caller = getCaller(event);
  if (!caller) return error('Necesitas iniciar sesión.', 401);
  try {
    const idx = await ddb.send(new QueryCommand({
      TableName: TABLE_NAME, IndexName: 'author-createdAt-index',
      KeyConditionExpression: 'authorId = :a', ExpressionAttributeValues: { ':a': caller.sub },
      ScanIndexForward: false, Limit: MAX,
    }));
    const keys = ((idx.Items ?? []) as Rec[]).map(i => ({ reportId: i.reportId, createdAt: i.createdAt }));
    if (!keys.length) return ok({ items: [], count: 0 });
    const got = await ddb.send(new BatchGetCommand({ RequestItems: { [TABLE_NAME]: { Keys: keys } } }));
    const rows = (got.Responses?.[TABLE_NAME] ?? []) as Rec[];
    const items = (await Promise.all(rows.filter(r => r.authorId === caller.sub).map(toMyReport)))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return ok({ items, count: items.length });
  } catch (err) {
    console.error('myReports error:', err instanceof Error ? err.name : 'unknown');
    return error('Error interno del servidor', 500);
  }
};
