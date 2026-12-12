/**
 * Casos de uso por ruta. Cada función recibe el evento del API Gateway y sus
 * dependencias, y devuelve { status, body }. Los handlers solo conectan esto
 * con los servicios reales; las pruebas lo usan con implementaciones en memoria.
 */
import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import type { Clock, Dispatcher, IncidentsRepo, PhotoStore, RequestsRepo } from './ports';
import type { AuditEntry, IncidentRecord, IncidentRequest, IncidentStatus } from './types';
import { requireAdmin, requireCaller } from './auth';
import { ConflictError, HttpError, isConditionalFailure } from './errors';
import {
  altaOf, clientRequestIdOf, contentTypeOf, hashPayload, limitOf, parseJsonBody, photoPrefix,
  PHOTO_TYPES, requestIdFor, requestTypeOf, retiroOf, statusOf,
} from './validation';
import { adminIncident, ownRequest, publicIncident, retiredIncident } from './views';

export interface Result { status: number; body: unknown }

export interface AppDeps {
  requests: RequestsRepo;
  incidents: IncidentsRepo;
  photos: PhotoStore;
  dispatcher: Dispatcher;
  clock: Clock;
}

const body = (e: APIGatewayProxyEventV2) => parseJsonBody(e.body, e.isBase64Encoded);

// ─── POST /api/uploads ────────────────────────────────────────────────────────
export async function createUpload(deps: Pick<AppDeps, 'photos'>, event: APIGatewayProxyEventV2): Promise<Result> {
  const caller = requireCaller(event);
  const b = body(event);
  const clientRequestId = clientRequestIdOf(b.clientRequestId);
  const contentType = contentTypeOf(b.contentType);
  const requestId = requestIdFor(caller.sub, clientRequestId);
  const photoKey = `${photoPrefix(caller.sub, requestId)}photo.${PHOTO_TYPES[contentType]}`;
  const uploadUrl = await deps.photos.presignPut(photoKey, contentType);
  return {
    status: 200,
    body: { requestId, photoKey, uploadUrl, method: 'PUT', headers: { 'Content-Type': contentType }, expiresIn: 300, maxBytes: 5 * 1024 * 1024 },
  };
}

// ─── POST /api/incident-requests ──────────────────────────────────────────────
export async function createRequest(deps: AppDeps, event: APIGatewayProxyEventV2): Promise<Result> {
  const caller = requireCaller(event);
  const b = body(event);
  const clientRequestId = clientRequestIdOf(b.clientRequestId);
  const type = requestTypeOf(b.type);
  const requestId = requestIdFor(caller.sub, clientRequestId);

  const photoKey = typeof b.photoKey === 'string' ? b.photoKey : '';
  if (!photoKey.startsWith(photoPrefix(caller.sub, requestId)) || !/\/photo\.(jpg|png|webp)$/.test(photoKey)) {
    throw new HttpError(400, 'La foto no corresponde a esta solicitud. Pide una URL de carga con el mismo clientRequestId.', 'PHOTO_MISMATCH');
  }

  const alta = type === 'alta' ? altaOf(b.alta) : undefined;
  const retiro = type === 'retiro' ? retiroOf(b.retiro) : undefined;
  const payloadHash = hashPayload({ type, photoKey, alta, retiro });

  // Reintento con el mismo clientRequestId: devolver la solicitud existente
  const existing = await deps.requests.get(requestId);
  if (existing) return replay(existing, caller.sub, payloadHash);

  if (retiro) {
    const inc = await deps.incidents.get(retiro.incidentId);
    if (!inc) throw new HttpError(404, 'El incidente indicado no existe.', 'INCIDENT_NOT_FOUND');
    if (inc.retiredAt) throw new HttpError(409, 'El incidente ya está retirado.', 'ALREADY_RETIRED');
  }

  const now = deps.clock.now().toISOString();
  const req: IncidentRequest = {
    requestId, ownerSub: caller.sub, ownerName: caller.username, clientRequestId, payloadHash,
    type, photoKey, alta, retiro, status: 'pending',
    resultMessage: 'Solicitud recibida. Está en verificación.',
    createdAt: now, updatedAt: now,
  };

  // Se guarda antes de analizar
  try {
    await deps.requests.create(req);
  } catch (e) {
    if (!isConditionalFailure(e)) throw e;
    const again = await deps.requests.get(requestId); // carrera entre dos envíos simultáneos
    if (again) return replay(again, caller.sub, payloadHash);
    throw e;
  }

  try {
    await deps.dispatcher.dispatch(requestId);
  } catch (e) {
    console.error(JSON.stringify({ msg: 'no se pudo iniciar la verificación', requestId, error: e instanceof Error ? e.name : 'Error' }));
    const failed = { status: 'error' as const, errorCode: 'DISPATCH_FAILED' as const, resultMessage: 'No se pudo iniciar la verificación. No se aplicó ningún cambio; inténtalo de nuevo.', updatedAt: deps.clock.now().toISOString() };
    try { await deps.requests.transition(requestId, 'pending', failed); } catch { /* ya avanzó */ }
    return { status: 202, body: { request: ownRequest({ ...req, ...failed }), replayed: false } };
  }

  return { status: 202, body: { request: ownRequest(req), replayed: false } };
}

function replay(existing: IncidentRequest, sub: string, payloadHash: string): Result {
  if (existing.ownerSub !== sub) throw new HttpError(409, 'Ese clientRequestId ya está en uso.', 'DUPLICATE');
  if (existing.payloadHash !== payloadHash) {
    throw new HttpError(409, 'Ya existe una solicitud con ese clientRequestId y datos distintos. Usa un clientRequestId nuevo.', 'DUPLICATE_DIFFERENT_PAYLOAD');
  }
  return { status: 200, body: { request: ownRequest(existing), replayed: true } };
}

// ─── GET /api/incident-requests ───────────────────────────────────────────────
export async function listRequests(deps: Pick<AppDeps, 'requests'>, event: APIGatewayProxyEventV2): Promise<Result> {
  const caller = requireCaller(event);
  const qs = event.queryStringParameters ?? {};
  const page = await deps.requests.listByOwner(caller.sub, limitOf(qs.limit, 20, 50), qs.nextToken);
  return { status: 200, body: { items: page.items.map(ownRequest), count: page.items.length, nextToken: page.nextToken } };
}

// ─── GET /api/incident-requests/{id} ──────────────────────────────────────────
export async function getRequest(deps: Pick<AppDeps, 'requests'>, event: APIGatewayProxyEventV2): Promise<Result> {
  const caller = requireCaller(event);
  const id = event.pathParameters?.id ?? '';
  const r = id ? await deps.requests.get(id) : undefined;
  // 404 también para solicitudes ajenas: no revela que existen
  if (!r || (r.ownerSub !== caller.sub && !caller.isAdmin)) throw new HttpError(404, 'Solicitud no encontrada.', 'NOT_FOUND');
  return { status: 200, body: ownRequest(r) };
}

// ─── GET /api/incidents/{id} (público) ────────────────────────────────────────
export async function publicGet(deps: Pick<AppDeps, 'incidents'>, id: string, findBySlug: (slug: string) => Promise<IncidentRecord | undefined>): Promise<Result> {
  const rec = (await deps.incidents.get(id)) ?? (await findBySlug(id));
  if (!rec) return { status: 404, body: { error: 'Incidente no encontrado', code: 'NOT_FOUND' } };
  if (rec.retiredAt) return { status: 410, body: retiredIncident(rec) };
  return { status: 200, body: publicIncident(rec) };
}

// ─── GET /api/admin/incidents ─────────────────────────────────────────────────
export async function adminList(deps: Pick<AppDeps, 'incidents'>, event: APIGatewayProxyEventV2): Promise<Result> {
  requireAdmin(event);
  const qs = event.queryStringParameters ?? {};
  const page = await deps.incidents.listAll(limitOf(qs.limit, 50, 100), qs.nextToken);
  const includeRetired = qs.includeRetired !== 'false';
  const items = page.items.filter((i) => includeRetired || !i.retiredAt).map(adminIncident);
  return { status: 200, body: { items, count: items.length, nextToken: page.nextToken } };
}

// ─── PATCH /api/admin/incidents/{id} ──────────────────────────────────────────
// No usa foto ni modelo: funciona aunque Bedrock no esté disponible.
export async function adminPatch(deps: Pick<AppDeps, 'incidents' | 'clock'>, event: APIGatewayProxyEventV2): Promise<Result> {
  const caller = requireAdmin(event);
  const id = event.pathParameters?.id ?? '';
  const b = body(event);

  if (typeof b.expectedVersion !== 'number' || !Number.isInteger(b.expectedVersion) || b.expectedVersion < 0) {
    throw new HttpError(400, '«expectedVersion» es obligatorio (usa el «version» que devolvió GET /api/admin/incidents).', 'VALIDATION');
  }
  const action = b.action;
  if (action !== undefined && action !== 'retire' && action !== 'restore') {
    throw new HttpError(400, '«action» debe ser «retire» o «restore».', 'VALIDATION');
  }
  const reason = typeof b.reason === 'string' ? b.reason.trim() : '';
  if (action && (reason.length < 5 || reason.length > 500)) {
    throw new HttpError(400, 'Retirar o restaurar exige un «reason» de 5 a 500 caracteres.', 'VALIDATION');
  }

  const current = await deps.incidents.get(id);
  if (!current) throw new HttpError(404, 'Incidente no encontrado.', 'NOT_FOUND');

  const set: Partial<IncidentRecord> = {};
  const remove: Array<keyof IncidentRecord> = [];
  const changes: AuditEntry['changes'] = {};
  const notes: string[] = [];

  if (b.title !== undefined) {
    if (typeof b.title !== 'string') throw new HttpError(400, '«title» debe ser texto.', 'VALIDATION');
    const title = b.title.trim();
    if (title.length < 3 || title.length > 140) throw new HttpError(400, '«title» debe tener entre 3 y 140 caracteres.', 'VALIDATION');
    if (title !== current.title) { set.title = title; changes.title = { from: current.title, to: title }; notes.push(`título «${title}»`); }
  }
  if (b.status !== undefined) {
    const status: IncidentStatus = statusOf(b.status);
    if (status !== current.status) { set.status = status; changes.status = { from: current.status, to: status }; notes.push(`estado «${status}»`); }
  }

  const now = deps.clock.now().toISOString();
  let event_ = notes.length ? `Corrección de administración: ${notes.join('; ')}.` : '';
  let auditAction: AuditEntry['action'] = 'edit';

  if (action === 'retire') {
    if (current.retiredAt) throw new HttpError(409, 'El incidente ya está retirado.', 'ALREADY_RETIRED');
    set.retiredAt = now; set.retirementReason = reason;
    changes.retired = { from: false, to: true };
    event_ = `Retirado por administración. Motivo: ${reason}${notes.length ? `. Además: ${notes.join('; ')}` : ''}.`;
    auditAction = 'retire';
  } else if (action === 'restore') {
    if (!current.retiredAt) throw new HttpError(409, 'El incidente no está retirado.', 'NOT_RETIRED');
    remove.push('retiredAt', 'retirementReason');
    changes.retired = { from: true, to: false };
    event_ = `Restaurado por administración. Motivo: ${reason}${notes.length ? `. Además: ${notes.join('; ')}` : ''}.`;
    auditAction = 'restore';
  }

  if (!Object.keys(changes).length) throw new HttpError(400, 'No hay cambios que guardar.', 'NO_CHANGES');

  try {
    const updated = await deps.incidents.adminUpdate(
      id, b.expectedVersion, set, remove,
      { date: now, event: event_ },
      { at: now, actorSub: caller.sub, actorName: caller.username, via: 'admin', action: auditAction, changes, reason: reason || undefined },
    );
    return { status: 200, body: adminIncident(updated) };
  } catch (e) {
    if (e instanceof ConflictError || isConditionalFailure(e)) {
      throw new HttpError(409, 'El incidente cambió mientras lo editabas. Recarga y vuelve a intentarlo.', 'VERSION_CONFLICT');
    }
    throw e;
  }
}
