/**
 * Reportes ciudadanos: validación de filtros y proyecciones pública / privada.
 *
 * Pública (GET /reports, sin token): SOLO tipo, urgencia, estado, fecha y
 * coordenadas redondeadas a 3 decimales (~110 m). Nada de descripción libre,
 * photoKey, autor, IP, deviceId, reportId ni GPS exacto.
 *
 * Privada (GET /authority/reports, JWT de Cognito): ítem completo para el panel.
 */
import { BadRequest, PUBLIC_COORD_DECIMALS } from './incidentPublic';

export const REPORT_STATUSES = ['new', 'classified', 'attended', 'resolved', 'discarded'] as const;
export const REPORT_TYPES = ['inundacion', 'puente_dañado', 'persona_en_riesgo', 'corte_vial', 'otro'] as const;
export const PUBLIC_REPORTS_MAX = 100;
export const PRIVATE_REPORTS_MAX = 200;

/** Atributos que se piden a DynamoDB en la ruta pública (defensa en profundidad). */
export const PUBLIC_REPORT_ATTRS = ['#t', 'urgency', '#s', 'createdAt', 'latitude', 'longitude', 'zoneUbigeo', 'publicPhotoKey', 'photoCheck'];
export const PUBLIC_REPORT_NAMES = { '#t': 'type', '#s': 'status' };

export interface ReportQuery {
  status?: (typeof REPORT_STATUSES)[number];
  type?: (typeof REPORT_TYPES)[number];
  urgencyMin?: number;
  limit: number;
}

export function parseReportQuery(qs: Record<string, string | undefined> | undefined, max: number): ReportQuery {
  const q = qs ?? {};
  const out: ReportQuery = { limit: Math.min(50, max) };
  if (q.status !== undefined) {
    if (!(REPORT_STATUSES as readonly string[]).includes(q.status)) throw new BadRequest(`status inválido: usa uno de ${REPORT_STATUSES.join(', ')}.`);
    out.status = q.status as ReportQuery['status'];
  }
  if (q.type !== undefined) {
    if (!(REPORT_TYPES as readonly string[]).includes(q.type)) throw new BadRequest(`type inválido: usa uno de ${REPORT_TYPES.join(', ')}.`);
    out.type = q.type as ReportQuery['type'];
  }
  if (q.urgencyMin !== undefined) {
    if (!/^[1-5]$/.test(q.urgencyMin)) throw new BadRequest('urgencyMin inválido: debe ser un entero de 1 a 5.');
    out.urgencyMin = Number(q.urgencyMin);
  }
  if (q.limit !== undefined) {
    if (!/^\d{1,6}$/.test(q.limit) || Number(q.limit) < 1) throw new BadRequest(`limit inválido: debe ser un entero entre 1 y ${max}.`);
    out.limit = Math.min(Number(q.limit), max);
  }
  return out;
}

const round = (v: unknown): number | null => {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  const f = 10 ** PUBLIC_COORD_DECIMALS;
  return Math.round(v * f) / f;
};
const strOrNull = (v: unknown) => (typeof v === 'string' ? v : null);

export interface PublicReport {
  type: string | null;
  urgency: number | null;
  status: string | null;
  createdAt: string | null;
  lat: number | null;
  lng: number | null;
  /** Distrito (ubigeo) estimado por coordenadas; sirve para filtrar por zona. */
  zoneUbigeo: string | null;
  /** URL firmada (temporal) de la copia SIN metadatos de la foto. Solo si la revisión automática no halló alertas. */
  photoUrl: string | null;
}

/** Clave de la foto que se puede mostrar al público: copia limpia y revisión sin alertas. */
export function approvedPhotoKey(item: Record<string, unknown>): string | null {
  const key = item.publicPhotoKey;
  const status = (item.photoCheck as { status?: unknown } | undefined)?.status;
  return typeof key === 'string' && key.startsWith('public/') && status === 'sin_alertas' ? key : null;
}

/** Lista blanca: cualquier otro atributo del ítem se descarta. */
export function toPublicReport(item: Record<string, unknown>): PublicReport {
  return {
    type: strOrNull(item.type),
    urgency: typeof item.urgency === 'number' ? item.urgency : null,
    status: strOrNull(item.status),
    createdAt: strOrNull(item.createdAt),
    lat: round(item.latitude),
    lng: round(item.longitude),
    zoneUbigeo: strOrNull(item.zoneUbigeo),
    photoUrl: null,
  };
}

export function sortReports<T extends { urgency?: unknown; createdAt?: unknown }>(items: T[]): T[] {
  return items.sort((a, b) => {
    const ua = typeof a.urgency === 'number' ? a.urgency : 0;
    const ub = typeof b.urgency === 'number' ? b.urgency : 0;
    if (ub !== ua) return ub - ua;
    return String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? ''));
  });
}
