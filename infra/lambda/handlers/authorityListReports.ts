/**
 * GET /authority/reports — PRIVADO (JWT de Cognito, lo valida API Gateway).
 * Detalle completo para el panel de autoridades: descripción, coordenadas exactas,
 * verificación de la foto y createdAt (necesario para PATCH).
 * photoUrl: URL firmada (5 min) a la copia PÚBLICA de la foto, sin metadatos ni GPS.
 *
 * Query: status, type, urgencyMin (1-5), limit (1-200), nextToken.
 * Respuesta: { items, count, nextToken }
 */
import { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { ok, error } from '../utils/response';
import { getCaller, isStaff } from '../trama/auth';
import { BadRequest, encodeCursor } from '../utils/incidentPublic';
import { parseReportQuery, sortReports, PRIVATE_REPORTS_MAX } from '../utils/reportPublic';
import { queryReports } from '../utils/reportQuery';

const s3 = new S3Client({ region: process.env.REGION || 'us-east-2' });
const BUCKET = process.env.PHOTOS_BUCKET ?? '';

function decodeReportCursor(token: string): Record<string, unknown> {
  const bad = new BadRequest('nextToken inválido: usa el valor devuelto por la página anterior con los mismos filtros.');
  if (token.length > 2048 || !/^[A-Za-z0-9_-]+$/.test(token)) throw bad;
  let v: unknown;
  try { v = JSON.parse(Buffer.from(token, 'base64url').toString('utf8')); } catch { throw bad; }
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw bad;
  const allowed = new Set(['reportId', 'createdAt', 'status', 'urgency']);
  const keys = Object.keys(v);
  if (!keys.includes('reportId') || !keys.includes('createdAt') || keys.some(k => !allowed.has(k))) throw bad;
  return v as Record<string, unknown>;
}

async function withPhotoUrl(raw: Record<string, unknown>): Promise<Record<string, unknown>> {
  // authorId (cuenta de quien reportó) nunca sale de la base de datos: sirve solo para anonimizar al eliminar la cuenta.
  const { authorId: _author, ...item } = raw;
  const key = item.publicPhotoKey;
  if (typeof key !== 'string' || !key.startsWith('public/') || !BUCKET) return { ...item, photoUrl: null };
  try {
    return { ...item, photoUrl: await getSignedUrl(s3, new GetObjectCommand({ Bucket: BUCKET, Key: key }), { expiresIn: 300 }) };
  } catch {
    return { ...item, photoUrl: null };
  }
}

export const handler = async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> => {
  const caller = getCaller(event);
  if (!caller) return error('Necesitas iniciar sesión.', 401);
  if (!isStaff(caller)) return error('Tu cuenta no tiene permisos para esta acción.', 403);

  let q, startKey;
  try {
    q = parseReportQuery(event.queryStringParameters, PRIVATE_REPORTS_MAX);
    const t = event.queryStringParameters?.nextToken;
    startKey = t !== undefined ? decodeReportCursor(t) : undefined;
  } catch (e) {
    if (e instanceof BadRequest) return error(e.message, 400);
    throw e;
  }
  try {
    const { items, lastKey } = await queryReports(q, { startKey });
    const sorted = await Promise.all(sortReports(items).map(withPhotoUrl));
    return ok({ items: sorted, count: sorted.length, nextToken: encodeCursor(lastKey) });
  } catch (err) {
    if (err instanceof Error && err.name === 'ValidationException' && startKey) {
      return error('nextToken inválido: usa el valor devuelto por la página anterior con los mismos filtros.', 400);
    }
    console.error('authorityListReports error:', err instanceof Error ? err.name : 'unknown');
    return error('Error interno del servidor', 500);
  }
};
