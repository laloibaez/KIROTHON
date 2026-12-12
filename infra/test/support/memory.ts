/**
 * Implementaciones en memoria de los puertos, con la misma semántica condicional
 * que las de DynamoDB (ConflictError cuando una condición no se cumple).
 * No prueban las expresiones de DynamoDB en sí; eso requiere un entorno real.
 */
import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import type {
  Clock, Dispatcher, IncidentsRepo, Page, PhotoInfo, PhotoStore, RequestsRepo, VisionInput, VisionModel,
} from '../../lambda/trama/ports';
import type {
  AuditEntry, BackingLevel, CitizenObservation, HistoryEntry, IncidentRecord, IncidentRequest, ModelAssessment, RequestStatus,
} from '../../lambda/trama/types';
import { ConflictError } from '../../lambda/trama/errors';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

export class MemoryRequests implements RequestsRepo {
  items = new Map<string, IncidentRequest>();
  async create(r: IncidentRequest) {
    if (this.items.has(r.requestId)) throw new ConflictError();
    this.items.set(r.requestId, clone(r));
  }
  async get(id: string) { const r = this.items.get(id); return r && clone(r); }
  async listByOwner(sub: string, limit: number): Promise<Page<IncidentRequest>> {
    const all = [...this.items.values()].filter((r) => r.ownerSub === sub).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { items: all.slice(0, limit).map(clone), nextToken: null };
  }
  async transition(id: string, from: RequestStatus, patch: Partial<IncidentRequest> & { status: RequestStatus }) {
    const r = this.items.get(id);
    if (!r || r.status !== from) throw new ConflictError();
    this.items.set(id, { ...r, ...clone(patch) });
  }
}

export class MemoryIncidents implements IncidentsRepo {
  items = new Map<string, IncidentRecord>();
  constructor(seed: IncidentRecord[] = []) { seed.forEach((s) => this.items.set(s.incidentId, clone(s))); }
  async get(id: string) { const r = this.items.get(id); return r && clone(r); }
  async getBySlug(slug: string) { const r = [...this.items.values()].find((i) => i.slug === slug); return r && clone(r); }
  async create(rec: IncidentRecord) {
    if (this.items.has(rec.incidentId)) throw new ConflictError();
    this.items.set(rec.incidentId, clone(rec));
  }
  async findActiveInDepartment(d: string, since: string) {
    return [...this.items.values()].filter((i) => i.departamento === d && i.eventDate >= since && !i.retiredAt).map(clone);
  }
  async linkObservation(id: string, obs: CitizenObservation, h: HistoryEntry, a: AuditEntry, backing: BackingLevel) {
    const r = this.items.get(id);
    if (!r || r.retiredAt || (r.linkedRequestIds ?? []).includes(obs.requestId!)) throw new ConflictError();
    r.citizenObservations = [...(r.citizenObservations ?? []), clone(obs)];
    r.history = [...(r.history ?? []), h];
    r.audit = [...(r.audit ?? []), a];
    r.linkedRequestIds = [...(r.linkedRequestIds ?? []), obs.requestId!];
    r.backing = backing;
    r.version = (r.version ?? 0) + 1;
  }
  async retire(id: string, reason: string, at: string, h: HistoryEntry, a: AuditEntry) {
    const r = this.items.get(id);
    if (!r || r.retiredAt) throw new ConflictError();
    Object.assign(r, { retiredAt: at, retirementReason: reason, history: [...(r.history ?? []), h], audit: [...(r.audit ?? []), a], version: (r.version ?? 0) + 1 });
  }
  async adminUpdate(id: string, ev: number, set: Partial<IncidentRecord>, remove: Array<keyof IncidentRecord>, h: HistoryEntry, a: AuditEntry) {
    const r = this.items.get(id);
    if (!r || (r.version ?? 0) !== ev) throw new ConflictError();
    Object.assign(r, clone(set));
    remove.forEach((k) => { delete r[k]; });
    r.history = [...(r.history ?? []), h];
    r.audit = [...(r.audit ?? []), a];
    r.version = (r.version ?? 0) + 1;
    r.updatedAt = h.date;
    return clone(r);
  }
  async listAll(limit: number) { return { items: [...this.items.values()].slice(0, limit).map(clone), nextToken: null }; }
}

export class MemoryPhotos implements PhotoStore {
  objects = new Map<string, { info: PhotoInfo; data: Uint8Array }>();
  put(key: string, contentType = 'image/jpeg', size = 50_000) {
    this.objects.set(key, { info: { contentType, size }, data: new Uint8Array(Math.min(size, 16)) });
  }
  async head(key: string) { return this.objects.get(key)?.info; }
  async read(key: string) {
    const o = this.objects.get(key);
    if (!o) throw new Error('NoSuchKey');
    return o.data;
  }
  async presignPut(key: string) { return `https://example-bucket.s3.amazonaws.com/${key}?X-Amz-Signature=test`; }
}

/** Modelo simulado: devuelve el veredicto configurado o lanza. Registra las llamadas. */
export class FakeModel implements VisionModel {
  readonly modelId = 'fake.vision-model';
  calls: VisionInput[] = [];
  next: (() => ModelAssessment) | Error = () => this.verdict('approve', 0.9);
  verdict(v: ModelAssessment['verdict'], confidence: number, matchesDescription = true, reasons = ['La foto muestra agua acumulada en la calle.']): ModelAssessment {
    return { modelId: this.modelId, at: '2026-12-11T12:00:00.000Z', verdict: v, confidence, matchesDescription, reasons };
  }
  async assess(input: VisionInput) {
    this.calls.push(input);
    if (this.next instanceof Error) throw this.next;
    return this.next();
  }
}

export class FakeDispatcher implements Dispatcher {
  sent: string[] = [];
  fail = false;
  async dispatch(id: string) {
    if (this.fail) throw new Error('Lambda no disponible');
    this.sent.push(id);
  }
}

export const fixedClock = (iso = '2026-12-11T12:00:00.000Z'): Clock => ({ now: () => new Date(iso) });

export interface Who { sub: string; username: string; groups?: string }

/** Evento HTTP API con claims como los entrega el autorizador JWT tras verificar el token. */
export function event(opts: { who?: Who; body?: unknown; id?: string; qs?: Record<string, string>; routeKey?: string }): APIGatewayProxyEventV2 {
  const claims = opts.who
    ? { sub: opts.who.sub, 'cognito:username': opts.who.username, ...(opts.who.groups !== undefined ? { 'cognito:groups': opts.who.groups } : {}) }
    : undefined;
  return {
    version: '2.0',
    routeKey: opts.routeKey ?? 'TEST',
    rawPath: '/', rawQueryString: '',
    headers: {},
    queryStringParameters: opts.qs,
    pathParameters: opts.id ? { id: opts.id } : undefined,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    isBase64Encoded: false,
    requestContext: { authorizer: claims ? { jwt: { claims, scopes: [] } } : undefined } as never,
  } as APIGatewayProxyEventV2;
}

export const CITIZEN: Who = { sub: 'sub-ciudadana-1', username: 'ana@example.com' };
export const OTHER_CITIZEN: Who = { sub: 'sub-ciudadano-2', username: 'luis@example.com' };
export const ADMIN: Who = { sub: 'sub-admin-1', username: 'admin@example.com', groups: '[trama-admin]' };

export const SANA: IncidentRecord = {
  incidentId: 'sana-2026-12-07', slug: 'sana-2026-12-07', category: 'emergencia', title: 'Lluvias intensas — Saña',
  district: 'Saña', province: 'Chiclayo', departamento: 'Lambayeque', lat: -6.8977, lng: -79.5945,
  locationLabel: 'Distrito de Saña, provincia de Chiclayo, Lambayeque', status: 'sin_datos', backing: 'registro_oficial',
  summary: 'Lluvias intensas registradas en Saña.', eventDate: '2026-12-07T11:30:00-05:00',
  publishedAt: '2026-12-07T14:00:00-05:00', retrievedAt: '2026-12-11T08:00:00-05:00',
  sources: [{ id: 'src-coen-1222' }], history: [{ date: '2026-12-07T11:30:00-05:00', event: 'COEN-INDECI emite reporte preliminar n.º 1222.' }],
};
