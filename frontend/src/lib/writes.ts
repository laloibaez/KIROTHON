/**
 * Cliente de las rutas autenticadas (contrato: infra/examples/README.md):
 * POST /api/uploads → PUT foto → POST /api/incident-requests → GET hasta veredicto;
 * GET /api/incident-requests; GET/PATCH /api/admin/incidents.
 * Mismo clientRequestId mientras se reintenta el mismo envío; tras un veredicto, uno nuevo y foto nueva.
 */
import { API_URL } from '../config';
import { getAccessToken, AuthError } from './session';

export class WriteError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string) { super(message); this.name = 'WriteError'; }
  /** Fallo de transporte o del servidor: se puede reintentar con el mismo clientRequestId. */
  get retryable() { return this.status === 0 || this.status >= 500; }
}

export type RequestStatus = 'pending' | 'verifying' | 'approved' | 'insufficient' | 'rejected' | 'error';
export type RequestAction = 'created' | 'linked' | 'retired';

export interface ServerRequest {
  requestId: string; clientRequestId: string; type: 'alta' | 'retiro'; status: RequestStatus;
  resultMessage?: string; errorCode?: string;
  result?: { incidentId: string; action: RequestAction };
  assessment?: { modelId: string; at: string; verdict: string; confidence: number; reasons: string[] };
  alta?: { eventType: string; description: string; departamento: string; district: string; lat: number; lng: number };
  retiro?: { incidentId: string; reason: string };
  createdAt: string; updatedAt: string;
}
export type RequestView = ServerRequest & { stillProcessing?: boolean };

interface UploadTicket { requestId: string; photoKey: string; uploadUrl: string; method: string; headers: Record<string, string>; maxBytes: number }

export interface AuditEntry {
  at: string; actorName: string; via: 'admin' | 'citizen_request';
  action: 'edit' | 'retire' | 'restore' | 'create' | 'link';
  changes: Record<string, { from: unknown; to: unknown }>; reason?: string;
}
export interface AdminIncident {
  incidentId: string; slug?: string; title: string; status: string; category: string;
  district?: string; departamento?: string; eventDate?: string; zoneUbigeo?: string | null;
  retired: boolean; retiredAt?: string; retirementReason?: string; version: number;
  history?: { date?: string; event?: string }[]; audit?: AuditEntry[];
}
export interface AdminChange { expectedVersion: number; title?: string; status?: string; action?: 'retire' | 'restore'; reason?: string }

export const STATUS_TEXT: Record<RequestStatus, string> = {
  pending: 'Pendiente', verifying: 'En verificación', approved: 'Aprobado', insufficient: 'Evidencia insuficiente', rejected: 'Rechazado', error: 'Error',
};
/** Categorías que acepta el servidor (infra/lambda/trama/validation.ts). */
export const EVENT_TYPES = ['Inundación', 'Lluvia intensa', 'Huaico', 'Derrumbe', 'Vía bloqueada', 'Otro'] as const;
/** Estados que admite la administración (infra/lambda/trama/types.ts). */
export const ADMIN_STATUSES = [
  { value: 'activo', label: 'Activo' }, { value: 'en_descenso', label: 'En descenso' },
  { value: 'probablemente_resuelto', label: 'Probablemente resuelto' }, { value: 'resuelto', label: 'Resuelto' },
  { value: 'sin_datos', label: 'Estado actual sin datos' },
];
export const DEPARTAMENTOS = ['Amazonas', 'Áncash', 'Apurímac', 'Arequipa', 'Ayacucho', 'Cajamarca', 'Callao', 'Cusco', 'Huancavelica', 'Huánuco', 'Ica', 'Junín', 'La Libertad', 'Lambayeque', 'Lima', 'Loreto', 'Madre de Dios', 'Moquegua', 'Pasco', 'Piura', 'Puno', 'San Martín', 'Tacna', 'Tumbes', 'Ucayali'] as const;
export const MIN_DESCRIPTION = 10;
export const MIN_REASON = 10;
export const MIN_ADMIN_REASON = 5;

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!API_URL) throw new WriteError(0, 'NOT_CONFIGURED', 'El servicio no está configurado.');
  let token: string;
  try { token = await getAccessToken(); } catch (e) { throw new WriteError(401, 'UNAUTHENTICATED', e instanceof AuthError ? e.message : 'Necesitas iniciar sesión.'); }
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) } });
  } catch { throw new WriteError(0, 'NETWORK', 'No se pudo conectar con el servicio. Revisa tu conexión e inténtalo de nuevo.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new WriteError(res.status, String(data.code ?? 'HTTP_' + res.status),
      String(data.error ?? (res.status === 401 ? 'Tu sesión venció. Inicia sesión otra vez.' : res.status >= 500 ? 'El servicio respondió con un error. Inténtalo de nuevo.' : 'La solicitud no es válida.')));
  }
  return data as T;
}

const createUpload = (clientRequestId: string, contentType: string) => call<UploadTicket>('/api/uploads', { method: 'POST', body: JSON.stringify({ clientRequestId, contentType }) });

/** Sube la foto con el método y headers del servidor (sin token: la URL ya está firmada). */
async function uploadPhoto(t: UploadTicket, blob: Blob): Promise<void> {
  if (blob.size > t.maxBytes) throw new WriteError(400, 'PHOTO_TOO_LARGE', 'La foto supera el tamaño máximo permitido.');
  let res: Response;
  try { res = await fetch(t.uploadUrl, { method: t.method || 'PUT', headers: t.headers, body: blob }); }
  catch { throw new WriteError(0, 'NETWORK', 'No se pudo subir la foto. Revisa tu conexión e inténtalo de nuevo.'); }
  if (!res.ok) throw new WriteError(res.status, 'UPLOAD_FAILED', res.status === 403 ? 'El permiso de carga venció. Vuelve a intentarlo.' : 'No se pudo subir la foto. Inténtalo de nuevo.');
}

const createIncidentRequest = (body: Record<string, unknown>) => call<{ request: ServerRequest; replayed: boolean }>('/api/incident-requests', { method: 'POST', body: JSON.stringify(body) });
export const getIncidentRequest = (id: string) => call<ServerRequest>(`/api/incident-requests/${encodeURIComponent(id)}`);
export const loadMyRequests = async (): Promise<RequestView[]> => (await call<{ items: ServerRequest[] }>('/api/incident-requests?limit=50')).items;
export const loadAdminIncidents = async (): Promise<AdminIncident[]> => (await call<{ items: AdminIncident[] }>('/api/admin/incidents?limit=100&includeRetired=true')).items;
/** Corrección del administrador sobre una alerta en vivo. */
export const saveLiveOverride = (id: string, body: Record<string, unknown>) =>
  call<{ ok: true }>(`/api/admin/live-alerts/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(body) });
export const clearLiveOverride = (id: string) =>
  call<{ ok: true }>(`/api/admin/live-alerts/${encodeURIComponent(id)}`, { method: 'DELETE' });

/** Cambio directo: sin foto ni verificación por IA. */
export const saveAdminChange = (id: string, change: AdminChange) => call<AdminIncident>(`/api/admin/incidents/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(change) });

function dataUrlToBlob(dataUrl: string): Blob {
  const [head, b64] = dataUrl.split(',');
  const type = /data:([^;]+)/.exec(head)?.[1] ?? 'image/jpeg';
  const bin = atob(b64 ?? '');
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}
export function newClientRequestId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return 'cr-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
}

export type Phase = 'uploading' | 'sending' | 'pending' | 'verifying';
export interface SubmitInput {
  clientRequestId: string; photo: string; type: 'alta' | 'retiro';
  alta?: NonNullable<ServerRequest['alta']>; retiro?: NonNullable<ServerRequest['retiro']>;
}
export interface AttemptState { clientRequestId: string; uploaded: boolean; photoKey?: string; requestId?: string }

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const FINAL: RequestStatus[] = ['approved', 'insufficient', 'rejected', 'error'];
const POLL_MS = 2000;
const POLL_LIMIT_MS = 90_000;

/** Avisa al resto de la app que el mapa cambió (alta aprobada, retiro, edición). */
export const DATA_CHANGED_EVENT = 'trama:data-changed';
export const notifyDataChanged = () => window.dispatchEvent(new Event(DATA_CHANGED_EVENT));

/** Envía una solicitud y espera el veredicto. Lanza WriteError ante fallos de transporte o validación. */
export async function submitRequest(input: SubmitInput, attempt: AttemptState, onPhase: (p: Phase) => void): Promise<RequestView> {
  if (!attempt.uploaded) {
    onPhase('uploading');
    const blob = dataUrlToBlob(input.photo);
    const ticket = await createUpload(input.clientRequestId, blob.type || 'image/jpeg');
    await uploadPhoto(ticket, blob);
    attempt.uploaded = true; attempt.photoKey = ticket.photoKey; attempt.requestId = ticket.requestId;
  }
  onPhase('sending');
  const { request } = await createIncidentRequest({
    clientRequestId: input.clientRequestId, type: input.type, photoKey: attempt.photoKey,
    ...(input.alta ? { alta: input.alta } : {}), ...(input.retiro ? { retiro: input.retiro } : {}),
  });
  return pollUntilFinal(request, onPhase);
}

export async function pollUntilFinal(first: ServerRequest, onPhase: (p: Phase) => void): Promise<RequestView> {
  let current = first;
  const started = Date.now();
  while (!FINAL.includes(current.status)) {
    onPhase(current.status === 'verifying' ? 'verifying' : 'pending');
    if (Date.now() - started > POLL_LIMIT_MS) return { ...current, stillProcessing: true };
    await wait(POLL_MS);
    try { current = await getIncidentRequest(current.requestId); }
    catch (e) { if (e instanceof WriteError && e.retryable) continue; throw e; }
  }
  if (current.status === 'approved') notifyDataChanged();
  return current;
}

export interface AdminUser { username: string; email: string | null; status: string; enabled: boolean; createdAt: string | null; lastModifiedAt: string | null; role: 'admin' | 'autoridad' | 'ciudadano' }
/** Usuarios registrados (solo administración). Pagina de a 60. */
export const loadAdminUsers = async (nextToken?: string) =>
  call<{ items: AdminUser[]; count: number; nextToken: string | null }>(`/api/admin/users?limit=60${nextToken ? `&nextToken=${encodeURIComponent(nextToken)}` : ''}`);
