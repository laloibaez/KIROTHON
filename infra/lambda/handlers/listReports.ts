/**
 * GET /reports — PÚBLICO (sin token).
 * Devuelve solo: type, urgency, status, createdAt, lat, lng (3 decimales), zoneUbigeo y photoUrl.
 * photoUrl: copia sin metadatos de la foto, únicamente si la revisión automática no halló alertas.
 * Sin descripción, photoKey, reportId, autor, IP, deviceId ni GPS exacto.
 * Sin cursor: el LastEvaluatedKey de DynamoDB contiene reportId.
 *
 * Query: status, type, urgencyMin (1-5), limit (1-100). Inválido → 400.
 * Los reportes con status «discarded» nunca se devuelven.
 * Los más nuevos van primero. Con Scan, DynamoDB aplica `Limit` ANTES de ordenar: por eso se leen
 * todas las páginas (tope de 2 000 ítems) y recién después se ordena y se corta.
 * Respuesta: { items: PublicReport[], count, nextToken: null }
 */
import { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { ok, error } from '../utils/response';
import { BadRequest } from '../utils/incidentPublic';
import { parseReportQuery, toPublicReport, approvedPhotoKey, PublicReport, PUBLIC_REPORTS_MAX, PUBLIC_REPORT_ATTRS, PUBLIC_REPORT_NAMES, ReportQuery } from '../utils/reportPublic';
import { queryReports } from '../utils/reportQuery';

const s3 = new S3Client({ region: process.env.REGION || 'us-east-2' });
const BUCKET = process.env.PHOTOS_BUCKET ?? '';
const PHOTO_URL_SECONDS = 1800;
const MAX_PAGES = 10;
type Rec = Record<string, unknown>;

async function collect(q: ReportQuery): Promise<Rec[]> {
  const opts = { projection: PUBLIC_REPORT_ATTRS, names: PUBLIC_REPORT_NAMES };
  if (q.status || q.urgencyMin) return (await queryReports(q, opts)).items;
  const all: Rec[] = [];
  let startKey: Rec | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const r = await queryReports({ ...q, limit: 200 }, { ...opts, startKey });
    all.push(...r.items);
    startKey = r.lastKey;
    if (!startKey) break;
  }
  return all;
}

async function withPhoto(item: Rec): Promise<PublicReport> {
  const pub = toPublicReport(item);
  const key = approvedPhotoKey(item);
  if (!key || !BUCKET) return pub;
  try { return { ...pub, photoUrl: await getSignedUrl(s3, new GetObjectCommand({ Bucket: BUCKET, Key: key }), { expiresIn: PHOTO_URL_SECONDS }) }; } catch { return pub; }
}

export const handler = async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> => {
  let q;
  try {
    q = parseReportQuery(event.queryStringParameters, PUBLIC_REPORTS_MAX);
  } catch (e) {
    if (e instanceof BadRequest) return error(e.message, 400);
    throw e;
  }
  try {
    const items = await collect(q);
    // Los reportes descartados (falsos) se conservan para las autoridades pero no se publican.
    const visible = items.filter(i => i.status !== 'discarded')
      .sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')))
      .slice(0, q.limit);
    const pub = await Promise.all(visible.map(withPhoto));
    return ok({ items: pub, count: pub.length, nextToken: null });
  } catch (err) {
    console.error('listReports error:', err instanceof Error ? err.name : 'unknown');
    return error('Error interno del servidor', 500);
  }
};
