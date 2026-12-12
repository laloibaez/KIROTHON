/**
 * Contrato público de incidentes Trama.
 *
 * - Validación de query params y cursores (errores → 400, nunca 500).
 * - Proyección a campos públicos mediante lista blanca: cualquier campo que no
 *   esté aquí (notas privadas, IP, deviceId, autor, metadatos de imagen, GPS de
 *   ciudadanos, metadatos de carga) NO sale en la respuesta.
 */
import { zoneFromCoords } from '../zones/zones';

export const CATEGORIES = ['emergencia', 'aviso', 'pendiente'] as const;
export type Category = (typeof CATEGORIES)[number];

export const DEFAULT_LIMIT = 50;
export const MAX_LIMIT = 100;

/** Decimales para coordenadas públicas: 3 ≈ 110 m. Nunca se publica GPS exacto. */
export const PUBLIC_COORD_DECIMALS = 3;

export class BadRequest extends Error {}

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);
const bool = (v: unknown): boolean | undefined => (typeof v === 'boolean' ? v : undefined);
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

// ─── Query params ────────────────────────────────────────────────────────────

export interface ListQuery {
  dept?: string;
  category?: Category;
  limit: number;
  startKey?: Rec;
}

const DEPT_RE = /^[\p{L} .'-]{2,60}$/u;
const ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

export function parseListQuery(qs: Record<string, string | undefined> | undefined): ListQuery {
  const q = qs ?? {};

  let dept: string | undefined;
  if (q.dept !== undefined) {
    const d = q.dept.trim();
    if (!DEPT_RE.test(d)) throw new BadRequest('dept inválido: usa el nombre del departamento (2 a 60 letras), por ejemplo "Lambayeque".');
    dept = d;
  }

  let category: Category | undefined;
  if (q.category !== undefined) {
    if (!(CATEGORIES as readonly string[]).includes(q.category)) {
      throw new BadRequest(`category inválida: usa una de ${CATEGORIES.join(', ')}.`);
    }
    category = q.category as Category;
  }

  let limit = DEFAULT_LIMIT;
  if (q.limit !== undefined) {
    if (!/^\d{1,6}$/.test(q.limit)) throw new BadRequest(`limit inválido: debe ser un entero entre 1 y ${MAX_LIMIT}.`);
    const n = Number(q.limit);
    if (n < 1) throw new BadRequest(`limit inválido: debe ser un entero entre 1 y ${MAX_LIMIT}.`);
    limit = Math.min(n, MAX_LIMIT); // por encima del máximo se recorta
  }

  const startKey = q.nextToken !== undefined ? decodeCursor(q.nextToken, dept !== undefined) : undefined;
  return { dept, category, limit, startKey };
}

/**
 * Cursor opaco = base64url(JSON de LastEvaluatedKey).
 * Se valida la forma exacta de la clave según el modo de consulta: un cursor de
 * la consulta por departamento no sirve para el scan general y viceversa.
 */
export function decodeCursor(token: string, byDept: boolean): Rec {
  const invalid = new BadRequest('nextToken inválido: usa el valor devuelto por la página anterior con los mismos filtros.');
  if (token.length === 0 || token.length > 1024 || !/^[A-Za-z0-9_-]+$/.test(token)) throw invalid;
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(token, 'base64url').toString('utf8'));
  } catch {
    throw invalid;
  }
  if (!isRec(parsed)) throw invalid;
  const expected = byDept ? ['departamento', 'eventDate', 'incidentId'] : ['incidentId'];
  const keys = Object.keys(parsed).sort();
  if (keys.length !== expected.length || keys.some((k, i) => k !== expected[i])) throw invalid;
  if (!keys.every(k => typeof parsed[k as keyof typeof parsed] === 'string')) throw invalid;
  return parsed;
}

export function encodeCursor(key: Rec | undefined): string | null {
  return key ? Buffer.from(JSON.stringify(key), 'utf8').toString('base64url') : null;
}

export function parseIncidentId(raw: string | undefined): string {
  if (!raw) throw new BadRequest('Falta el identificador del incidente.');
  let id: string;
  try {
    id = decodeURIComponent(raw);
  } catch {
    throw new BadRequest('Identificador del incidente mal codificado.');
  }
  if (!ID_RE.test(id)) throw new BadRequest('Identificador inválido: solo letras, números, "-" o "_" (máx. 128).');
  return id;
}

// ─── Proyección pública ──────────────────────────────────────────────────────

const round = (v: unknown): number | null => {
  const n = num(v);
  if (n === undefined) return null;
  const f = 10 ** PUBLIC_COORD_DECIMALS;
  return Math.round(n * f) / f;
};

/** Copia solo las claves pedidas que tengan el tipo esperado. */
function pickStrings(src: Rec, keys: string[]): Rec {
  const out: Rec = {};
  for (const k of keys) {
    const v = str(src[k]);
    if (v !== undefined) out[k] = v;
  }
  return out;
}

const SUMMARY_STRINGS = [
  'incidentId', 'slug', 'category', 'title', 'district', 'province', 'departamento',
  'locationLabel', 'status', 'backing', 'summary', 'eventDate', 'publishedAt', 'retrievedAt',
];

export function toPublicSummary(item: Rec): Rec {
  return {
    ...pickStrings(item, SUMMARY_STRINGS),
    lat: round(item.lat),
    lng: round(item.lng),
    // Distrito (código ubigeo) según las coordenadas exactas, para filtrar por zona. No revela el punto exacto.
    zoneUbigeo: typeof item.lat === 'number' && typeof item.lng === 'number' ? zoneFromCoords(item.lat, item.lng)?.ubigeo ?? null : null,
    coordPrecision: `${PUBLIC_COORD_DECIMALS} decimales (~110 m)`,
    isDemo: Array.isArray(item.citizenObservations) && item.citizenObservations.some(o => isRec(o) && o.isSimulated === true),
  };
}

function publicSource(s: unknown): Rec | null {
  if (!isRec(s)) return null;
  const out = pickStrings(s, ['id', 'institution', 'title', 'url', 'date', 'publishedAt', 'retrievedAt', 'description', 'recordType']);
  out.isSimulated = bool(s.isSimulated) ?? false;
  if (out.isSimulated) out.label = 'Ejemplo';
  return out;
}

/** Observación ciudadana pública: sin autor, sin GPS, sin foto ni metadatos. */
function publicObservation(o: unknown): Rec | null {
  if (!isRec(o)) return null;
  const out = pickStrings(o, ['id', 'date', 'text']);
  const simulated = bool(o.isSimulated) ?? false;
  out.isSimulated = simulated;
  out.label = simulated ? 'Ejemplo' : 'Aporte ciudadano';
  return out;
}

function publicHistory(h: unknown): Rec | null {
  return isRec(h) ? pickStrings(h, ['date', 'event']) : null;
}

const arr = (v: unknown, f: (x: unknown) => Rec | null): Rec[] =>
  Array.isArray(v) ? v.map(f).filter((x): x is Rec => x !== null) : [];

export function toPublicDetail(item: Rec): Rec {
  return {
    ...toPublicSummary(item),
    ...pickStrings(item, ['whatIsHappening', 'illustrationLabel', 'coenRef', 'coenUrl']),
    sources: arr(item.sources, publicSource),
    citizenObservations: arr(item.citizenObservations, publicObservation),
    history: arr(item.history, publicHistory),
    relatedIncidentIds: Array.isArray(item.relatedIncidentIds)
      ? item.relatedIncidentIds.filter((x): x is string => typeof x === 'string')
      : [],
  };
}

/** Cuerpo del HTTP 410 de un incidente retirado. */
export function toRetiredNotice(item: Rec): Rec {
  return {
    ...pickStrings(item, ['incidentId', 'slug', 'title', 'retiredAt', 'retirementReason']),
    retired: true,
    history: arr(item.history, publicHistory),
  };
}
