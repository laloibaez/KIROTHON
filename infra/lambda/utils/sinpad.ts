/**
 * Consulta acotada a la capa EMERGENCIAS_SINPAD (INDECI) y validación de su respuesta.
 * Compartido por scripts/testSinpad.ts (consulta local) y handlers/probeSinpad.ts
 * (misma consulta desde Lambda, para comprobar acceso desde AWS).
 */

export const SINPAD_LAYER =
  'https://geosinpad.indeci.gob.pe/indeci/rest/services/Emergencias/EMERGENCIAS_SINPAD/MapServer/0';

/** Una sola consulta pequeña: Lambayeque, pocos registros, sin geometría. */
export function sinpadQueryUrl(maxRecords = 3, orderByRecent = false): string {
  const p = new URLSearchParams({
    where: "DEPARTAMENTO='LAMBAYEQUE'",
    outFields: '*',
    returnGeometry: 'false',
    resultRecordCount: String(maxRecords),
    f: 'json',
  });
  if (orderByRecent) p.set('orderByFields', 'FECHA DESC');
  return `${SINPAD_LAYER}/query?${p.toString()}`;
}

export type SinpadAttrValue = string | number | boolean | null;

export interface SinpadParsed {
  kind: 'features';
  features: Record<string, SinpadAttrValue>[];
  fieldNames: string[];
  exceededTransferLimit: boolean;
}

export interface SinpadError {
  kind: 'error';
  code: number | null;
  message: string;
  details: string[];
}

export interface SinpadInvalid {
  kind: 'invalid';
  reason: string;
}

export type SinpadResult = SinpadParsed | SinpadError | SinpadInvalid;

const isRec = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isAttrValue = (v: unknown): v is SinpadAttrValue =>
  v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';

/** Valida la forma de la respuesta ArcGIS REST sin asumir tipos. */
export function parseSinpadResponse(body: unknown): SinpadResult {
  if (!isRec(body)) return { kind: 'invalid', reason: 'La respuesta no es un objeto JSON.' };

  if (body.error !== undefined) {
    const e = body.error;
    if (!isRec(e)) return { kind: 'invalid', reason: 'El campo "error" no tiene la forma esperada.' };
    return {
      kind: 'error',
      code: typeof e.code === 'number' ? e.code : null,
      message: typeof e.message === 'string' ? e.message : 'Error sin mensaje',
      details: Array.isArray(e.details) ? e.details.filter((d): d is string => typeof d === 'string') : [],
    };
  }

  if (!Array.isArray(body.features)) return { kind: 'invalid', reason: 'Falta el arreglo "features".' };

  const features: Record<string, SinpadAttrValue>[] = [];
  for (const [i, f] of body.features.entries()) {
    if (!isRec(f) || !isRec(f.attributes)) {
      return { kind: 'invalid', reason: `features[${i}] no tiene "attributes".` };
    }
    const attrs: Record<string, SinpadAttrValue> = {};
    for (const [k, v] of Object.entries(f.attributes)) {
      if (!isAttrValue(v)) return { kind: 'invalid', reason: `features[${i}].attributes.${k} tiene un tipo no esperado.` };
      attrs[k] = v;
    }
    features.push(attrs);
  }

  const fieldNames = Array.isArray(body.fields)
    ? body.fields.map(f => (isRec(f) && typeof f.name === 'string' ? f.name : null)).filter((n): n is string => n !== null)
    : Object.keys(features[0] ?? {});

  return {
    kind: 'features',
    features,
    fieldNames,
    exceededTransferLimit: body.exceededTransferLimit === true,
  };
}

export interface SinpadProbe {
  url: string;
  startedAt: string;
  elapsedMs: number;
  httpStatus: number | null;
  contentType: string | null;
  outcome: 'ok' | 'sinpad_error' | 'invalid_response' | 'http_error' | 'network_error' | 'timeout';
  message: string;
  recordCount: number | null;
  fieldNames: string[];
  sample: Record<string, SinpadAttrValue>[];
}

/** Ejecuta UNA consulta y devuelve un registro del resultado. No reintenta. */
export async function probeSinpad(timeoutMs = 15_000, maxRecords = 3, orderByRecent = false): Promise<SinpadProbe> {
  const url = sinpadQueryUrl(maxRecords, orderByRecent);
  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  const base = { url, startedAt, fieldNames: [] as string[], sample: [] as Record<string, SinpadAttrValue>[], recordCount: null };

  let res: Response;
  try {
    res = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    const timeout = e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError');
    const cause = e instanceof Error && isRec((e as { cause?: unknown }).cause)
      ? String(((e as { cause?: Record<string, unknown> }).cause ?? {}).code ?? '')
      : '';
    return {
      ...base, elapsedMs: Date.now() - t0, httpStatus: null, contentType: null,
      outcome: timeout ? 'timeout' : 'network_error',
      message: timeout ? `Sin respuesta en ${timeoutMs} ms` : `Error de red${cause ? ` (${cause})` : ''}: ${e instanceof Error ? e.message : 'desconocido'}`,
    };
  }

  const elapsedMs = Date.now() - t0;
  const contentType = res.headers.get('content-type');
  const text = await res.text();

  if (!res.ok) {
    return { ...base, elapsedMs, httpStatus: res.status, contentType, outcome: 'http_error', message: `HTTP ${res.status} ${res.statusText}`.trim() };
  }

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return { ...base, elapsedMs, httpStatus: res.status, contentType, outcome: 'invalid_response', message: `La respuesta no es JSON (primeros 120 caracteres: ${JSON.stringify(text.slice(0, 120))})` };
  }

  const parsed = parseSinpadResponse(body);
  if (parsed.kind === 'error') {
    return { ...base, elapsedMs, httpStatus: res.status, contentType, outcome: 'sinpad_error', message: `SINPAD error ${parsed.code ?? ''}: ${parsed.message} ${parsed.details.join(' ')}`.trim() };
  }
  if (parsed.kind === 'invalid') {
    return { ...base, elapsedMs, httpStatus: res.status, contentType, outcome: 'invalid_response', message: parsed.reason };
  }
  return {
    ...base, elapsedMs, httpStatus: res.status, contentType, outcome: 'ok',
    message: parsed.exceededTransferLimit ? 'OK (hay más registros que el límite pedido)' : 'OK',
    recordCount: parsed.features.length,
    fieldNames: parsed.fieldNames,
    sample: parsed.features,
  };
}
