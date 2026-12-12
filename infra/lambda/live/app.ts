/** Alertas en vivo: lectura pública (fuentes del servidor + correcciones) y correcciones del administrador. */
import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import { requireAdmin } from '../trama/auth';
import { HttpError } from '../trama/errors';
import { parseJsonBody } from '../trama/validation';
import type { Clock } from '../trama/ports';
import type { LiveAlert, Severity, SourceState } from './sources';

export interface LiveOverride extends Partial<Omit<LiveAlert, 'id'>> {
  id: string; retired?: boolean; reason?: string; snapshot?: LiveAlert; updatedAt: string; updatedBy: string;
}
export interface OverridesRepo {
  list(): Promise<LiveOverride[]>; get(id: string): Promise<LiveOverride | undefined>;
  put(o: LiveOverride): Promise<void>; delete(id: string): Promise<void>;
}
export interface LiveDeps { repo: OverridesRepo; clock: Clock; fetchAll: () => Promise<{ items: LiveAlert[]; sources: SourceState[] }> }
export interface Result { status: number; body: unknown }

const bad = (m: string) => new HttpError(400, m, 'VALIDATION');
const SEVERITIES: Severity[] = ['high', 'amber', 'neutral'];
const PRECISIONS = ['exacta', 'aproximada', 'sin_ubicacion'] as const;
const ID_RE = /^[a-z0-9][a-z0-9:_.\-]{2,119}$/i;

/** Caché de contenedor: las fuentes externas no se consultan más de una vez cada 5 minutos. */
let cache: { at: number; data: { items: LiveAlert[]; sources: SourceState[] } } | undefined;
export const resetLiveCache = () => { cache = undefined; };
const TTL_MS = 5 * 60_000;

// GET /api/live-alerts (público)
export async function listLive(deps: LiveDeps): Promise<Result> {
  const now = deps.clock.now().getTime();
  if (!cache || now - cache.at > TTL_MS) cache = { at: now, data: await deps.fetchAll() };
  const overrides = (await deps.repo.list()).map((o) => ({ ...o, reason: undefined }));
  return { status: 200, body: { items: cache.data.items, sources: cache.data.sources, overrides, fetchedAt: new Date(cache.at).toISOString() } };
}

function snapshotOf(v: unknown): LiveAlert | undefined {
  if (v === undefined) return undefined;
  if (!v || typeof v !== 'object') throw bad('«snapshot» debe ser un objeto.');
  const s = v as Record<string, unknown>;
  const kinds = ['sismo', 'lluvia', 'evento', 'prensa', 'emergencia'];
  if (typeof s.title !== 'string' || typeof s.source !== 'string' || !kinds.includes(String(s.kind)) || !SEVERITIES.includes(s.severity as Severity)) throw bad('«snapshot» no tiene la forma de una alerta.');
  const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
  return {
    id: '', kind: s.kind as LiveAlert['kind'], severity: s.severity as Severity, title: s.title.slice(0, 140),
    summary: typeof s.summary === 'string' ? s.summary.slice(0, 600) : undefined, lat: num(s.lat), lng: num(s.lng),
    place: typeof s.place === 'string' ? s.place.slice(0, 80) : undefined,
    precision: PRECISIONS.includes(s.precision as never) ? (s.precision as LiveAlert['precision']) : 'sin_ubicacion',
    time: typeof s.time === 'string' ? s.time.slice(0, 40) : undefined, source: s.source.slice(0, 60),
    url: typeof s.url === 'string' && /^https?:\/\//.test(s.url) ? s.url.slice(0, 500) : undefined,
    metric: typeof s.metric === 'string' ? s.metric.slice(0, 40) : undefined,
  };
}
const idOf = (event: APIGatewayProxyEventV2) => {
  let id = event.pathParameters?.id ?? '';
  try { id = decodeURIComponent(id); } catch { /* se valida abajo */ }
  if (!ID_RE.test(id)) throw bad('El id de la alerta no es válido.');
  return id;
};

// PUT /api/admin/live-alerts/{id}
export async function putOverride(deps: Pick<LiveDeps, 'repo' | 'clock'>, event: APIGatewayProxyEventV2): Promise<Result> {
  const caller = requireAdmin(event);
  const id = idOf(event);
  const b = parseJsonBody(event.body, event.isBase64Encoded);
  const prev = await deps.repo.get(id);
  const next: LiveOverride = { ...(prev ?? { id }), id, updatedAt: deps.clock.now().toISOString(), updatedBy: caller.username };

  if (b.title !== undefined) {
    if (typeof b.title !== 'string' || b.title.trim().length < 3 || b.title.trim().length > 140) throw bad('«title» debe tener entre 3 y 140 caracteres.');
    next.title = b.title.trim();
  }
  if (b.summary !== undefined) {
    if (typeof b.summary !== 'string' || b.summary.length > 600) throw bad('«summary» debe ser texto de hasta 600 caracteres.');
    next.summary = b.summary.trim();
  }
  if (b.severity !== undefined) {
    if (!SEVERITIES.includes(b.severity as Severity)) throw bad('«severity» debe ser high, amber o neutral.');
    next.severity = b.severity as Severity;
  }
  if (b.place !== undefined) {
    if (typeof b.place !== 'string' || b.place.length > 80) throw bad('«place» debe ser texto de hasta 80 caracteres.');
    next.place = b.place.trim();
  }
  if (b.lat !== undefined || b.lng !== undefined) {
    const la = b.lat, lo = b.lng;
    const both = la === null && lo === null;
    const ok = typeof la === 'number' && typeof lo === 'number' && Number.isFinite(la) && Number.isFinite(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180;
    if (!both && !ok) throw bad('«lat» y «lng» deben ser números válidos, o los dos null.');
    next.lat = both ? null : (la as number); next.lng = both ? null : (lo as number);
  }
  if (b.precision !== undefined) {
    if (!PRECISIONS.includes(b.precision as never)) throw bad('«precision» no es válida.');
    next.precision = b.precision as LiveAlert['precision'];
  }
  if (b.retired !== undefined) {
    if (typeof b.retired !== 'boolean') throw bad('«retired» debe ser verdadero o falso.');
    next.retired = b.retired;
    if (b.retired) {
      const reason = typeof b.reason === 'string' ? b.reason.trim() : '';
      if (reason.length < 5 || reason.length > 300) throw bad('Ocultar una alerta exige un «reason» de 5 a 300 caracteres.');
      next.reason = reason;
    } else delete next.reason;
  }
  const snap = snapshotOf(b.snapshot);
  if (snap) next.snapshot = { ...snap, id };
  if (!next.snapshot && !prev) throw bad('Falta «snapshot»: la alerta original que se está corrigiendo.');
  await deps.repo.put(next);
  return { status: 200, body: { ok: true } };
}

// DELETE /api/admin/live-alerts/{id}
export async function deleteOverride(deps: Pick<LiveDeps, 'repo'>, event: APIGatewayProxyEventV2): Promise<Result> {
  requireAdmin(event);
  await deps.repo.delete(idOf(event));
  return { status: 200, body: { ok: true } };
}
