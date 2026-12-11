/**
 * GET /reports — PÚBLICO (sin token).
 * Devuelve solo: type, urgency, status, createdAt, lat, lng (3 decimales).
 * Sin descripción, photoKey, reportId, autor, IP, deviceId ni GPS exacto.
 * Sin cursor: el LastEvaluatedKey de DynamoDB contiene reportId.
 *
 * Query: status, type, urgencyMin (1-5), limit (1-100). Inválido → 400.
 * Respuesta: { items: PublicReport[], count, nextToken: null }
 */
import { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { ok, error } from '../utils/response';
import { BadRequest } from '../utils/incidentPublic';
import { parseReportQuery, toPublicReport, sortReports, PUBLIC_REPORTS_MAX, PUBLIC_REPORT_ATTRS, PUBLIC_REPORT_NAMES } from '../utils/reportPublic';
import { queryReports } from '../utils/reportQuery';

export const handler = async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> => {
  let q;
  try {
    q = parseReportQuery(event.queryStringParameters, PUBLIC_REPORTS_MAX);
  } catch (e) {
    if (e instanceof BadRequest) return error(e.message, 400);
    throw e;
  }
  try {
    const { items } = await queryReports(q, { projection: PUBLIC_REPORT_ATTRS, names: PUBLIC_REPORT_NAMES });
    const pub = sortReports(items.map(toPublicReport));
    return ok({ items: pub, count: pub.length, nextToken: null });
  } catch (err) {
    console.error('listReports error:', err instanceof Error ? err.name : 'unknown');
    return error('Error interno del servidor', 500);
  }
};
