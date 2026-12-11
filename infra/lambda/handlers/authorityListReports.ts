/**
 * GET /authority/reports — PRIVADO (JWT de Cognito, lo valida API Gateway).
 * Detalle completo para el panel de autoridades: descripción, coordenadas exactas,
 * photoKey, verificación de la foto y createdAt (necesario para PATCH).
 *
 * Query: status, type, urgencyMin (1-5), limit (1-200), nextToken.
 * Respuesta: { items, count, nextToken }
 */
import { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { ok, error } from '../utils/response';
import { BadRequest, encodeCursor } from '../utils/incidentPublic';
import { parseReportQuery, sortReports, PRIVATE_REPORTS_MAX } from '../utils/reportPublic';
import { queryReports } from '../utils/reportQuery';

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

export const handler = async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> => {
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
    const sorted = sortReports(items);
    return ok({ items: sorted, count: sorted.length, nextToken: encodeCursor(lastKey) });
  } catch (err) {
    if (err instanceof Error && err.name === 'ValidationException' && startKey) {
      return error('nextToken inválido: usa el valor devuelto por la página anterior con los mismos filtros.', 400);
    }
    console.error('authorityListReports error:', err instanceof Error ? err.name : 'unknown');
    return error('Error interno del servidor', 500);
  }
};
