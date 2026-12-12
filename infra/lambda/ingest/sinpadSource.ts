/**
 * SINPAD (INDECI) · capa EMERGENCIAS_SINPAD: consulta acotada, lectura y normalización.
 * Reconstruido a partir del uso en ingest.ts, localArchive.ts y scripts/captureSinpad.ts.
 */
import { SINPAD_FENOMENOS, SINPAD_LAYER, TERRITORY, sinpadRecordUrl } from './config';
import type { Procedencia, SourceRecord } from './types';

export interface SinpadFeature {
  attributes: Record<string, string | number | null>;
  geometry?: { x?: number; y?: number } | null;
}

const pad = (n: number) => String(n).padStart(2, '0');
/** «YYYY-MM-DD HH:MM:SS» en UTC, formato de TIMESTAMP de ArcGIS. */
const ts = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;

/** Lambayeque, últimos `days` días, tipos acordados. Una sola página pequeña. */
export function ingestQueryUrl(days: number, now: Date, limit = 200): string {
  const since = new Date(now.getTime() - days * 86_400_000);
  const fen = Object.keys(SINPAD_FENOMENOS).map((f) => `'${f}'`).join(',');
  const p = new URLSearchParams({
    where: `DEPARTAMENTO='${TERRITORY.sinpadValue}' AND FECHA >= TIMESTAMP '${ts(since)}' AND FENOMENO IN (${fen})`,
    outFields: '*',
    returnGeometry: 'true',
    outSR: '4326',
    orderByFields: 'FECHA DESC',
    resultRecordCount: String(limit),
    f: 'json',
  });
  return `${SINPAD_LAYER}/query?${p.toString()}`;
}

/** Valida la forma ArcGIS REST. null si la respuesta no es una lista de features. */
export function parseFeatures(body: unknown): SinpadFeature[] | null {
  const b = body as { features?: unknown; error?: unknown } | null;
  if (!b || typeof b !== 'object' || b.error !== undefined || !Array.isArray(b.features)) return null;
  return b.features.filter((f): f is SinpadFeature =>
    !!f && typeof f === 'object' && typeof (f as SinpadFeature).attributes === 'object' && (f as SinpadFeature).attributes !== null);
}

export type FetchResult =
  | { kind: 'ok'; features: SinpadFeature[]; retrievedAt: string }
  | { kind: 'error'; message: string; retrievedAt: string };

/** UNA consulta, sin reintentos. Falla de forma aislada: devuelve el motivo. */
export async function fetchSinpad(url: string, timeoutMs = 20_000, fetchImpl: typeof fetch = fetch): Promise<FetchResult> {
  const retrievedAt = new Date().toISOString();
  try {
    const res = await fetchImpl(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return { kind: 'error', message: `HTTP ${res.status}`, retrievedAt };
    const features = parseFeatures(await res.json());
    return features ? { kind: 'ok', features, retrievedAt } : { kind: 'error', message: 'Respuesta SINPAD sin «features» o con error.', retrievedAt };
  } catch (e) {
    return { kind: 'error', message: e instanceof Error ? e.message : 'error de red', retrievedAt };
  }
}

const title = (s: string) => s.toLowerCase().replace(/(^|[\s(-])(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase());
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
/** Epoch ms → ISO en hora de Lima (UTC-5, sin horario de verano). */
const limaIso = (ms: number) => new Date(ms - 5 * 3600_000).toISOString().replace(/\.\d{3}Z$/, '-05:00');

/** Feature SINPAD → SourceRecord. null si no es de los tipos acordados o le falta fecha. */
export function normalizeSinpad(f: SinpadFeature, retrievedAt: string, procedencia: Procedencia = 'oficial', archivedAt?: string): SourceRecord | null {
  const a = f.attributes;
  const fenomeno = typeof a.FENOMENO === 'string' ? a.FENOMENO.trim() : '';
  const hazard = SINPAD_FENOMENOS[fenomeno];
  const fecha = num(a.FECHA);
  const ide = num(a.IDE_SINPAD) ?? (typeof a.IDE_SINPAD === 'string' ? a.IDE_SINPAD : undefined);
  if (!hazard || fecha === undefined || ide === undefined) return null;
  const originalId = String(ide);
  const x = num(f.geometry?.x) ?? num(a.NUM_POSX);
  const y = num(f.geometry?.y) ?? num(a.NUM_POSY);
  const point = x !== undefined && y !== undefined ? { type: 'Point' as const, coordinates: [x, y] as [number, number] } : null;
  const distrito = typeof a.DISTRITO === 'string' ? title(a.DISTRITO) : null;
  const provincia = typeof a.PROVINCIA === 'string' ? title(a.PROVINCIA) : null;
  const figures = ([['afectados', a.SAFECTA], ['damnificados', a.SDAMNI], ['fallecidos', a.SFALLE], ['lesionados', a.SLESI], ['desaparecidos', a.SDESA]] as const)
    .filter(([, v]) => (num(v) ?? 0) > 0).map(([k, v]) => `${k}: ${v}`);
  return {
    sourceKey: `sinpad#${originalId}`,
    source: 'sinpad',
    institution: 'INDECI (SINPAD)',
    originalId,
    originalUrl: sinpadRecordUrl(originalId),
    procedencia,
    ...(archivedAt ? { archivedAt } : {}),
    original: { attributes: a, geometry: f.geometry ?? null },
    normalized: {
      recordClass: 'emergencia_registrada',
      hazard,
      hazardOriginal: fenomeno,
      eventDate: limaIso(fecha),
      dateNote: 'Campo FECHA de SINPAD, convertido a hora de Lima.',
      location: {
        departamento: TERRITORY.departamento,
        provincia,
        distrito,
        ubigeo: typeof a.COD_UBIGEO === 'string' ? a.COD_UBIGEO : null,
        originalGeometry: point,
        displayPoint: point,
        scope: point ? 'punto' : 'distrito',
        precision: point
          ? 'Punto del registro SINPAD (NUM_POSX/NUM_POSY). La fuente no documenta el método de captura.'
          : 'Solo distrito: el registro no trae coordenadas.',
      },
      statusOriginal: typeof a.FLG_SITUACION === 'string' ? a.FLG_SITUACION : null,
      statements: [
        `Registro SINPAD n.º ${originalId}: ${fenomeno} en ${distrito ?? 'distrito no indicado'}${provincia ? `, provincia de ${provincia}` : ''}.`,
        ...(figures.length ? [`Cifras del registro: ${figures.join(', ')}.`] : []),
      ],
    },
    retrievedAt,
  };
}
