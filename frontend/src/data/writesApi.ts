/**
 * writesApi.ts — cliente de las rutas autenticadas del backend (infra/examples).
 *
 *   POST  /api/uploads                  → URL prefirmada para la foto
 *   PUT   uploadUrl                     → foto (método y headers que indica el servidor)
 *   POST  /api/incident-requests        → alta o retiro (202, o 200 si es un reintento)
 *   GET   /api/incident-requests[/{id}] → solicitudes propias
 *   GET   /api/admin/incidents          → administración
 *   PATCH /api/admin/incidents/{id}     → edición, retiro o restauración
 */
import { getAccessToken, AuthError } from './session';
import type { HistoryEntry } from './demoData';

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '');

export class ApiError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string) {
    super(message);
    this.name = 'ApiError';
  }
  /** Fallo de transporte o del servidor: se puede reintentar con el mismo clientRequestId. */
  get retryable() { return this.status === 0 || this.status >= 500; }
}

export type RequestStatus = 'pending' | 'verifying' | 'approved' | 'insufficient' | 'rejected' | 'error';

export interface ServerRequest {
  requestId: string;
  clientRequestId: string;
  type: 'alta' | 'retiro';
  status: RequestStatus;
  resultMessage?: string;
  errorCode?: string;
  result?: { incidentId: string; action: 'created' | 'linked' | 'retired' };
  assessment?: { modelId: string; at: string; verdict: string; confidence: number; reasons: string[] };
  alta?: { eventType: string; description: string; departamento: string; district: string; lat: number; lng: number };
  retiro?: { incidentId: string; reason: string };
  createdAt: string;
  updatedAt: string;
}

export interface UploadTicket {
  requestId: string;
  photoKey: string;
  uploadUrl: string;
  method: string;
  headers: Record<string, string>;
  maxBytes: number;
}

export interface AuditEntry {
  at: string;
  actorName: string;
  via: 'admin' | 'citizen_request';
  action: 'edit' | 'retire' | 'restore' | 'create' | 'link';
  changes: Record<string, { from: unknown; to: unknown }>;
  reason?: string;
}

export interface AdminIncidentDto {
  incidentId: string;
  slug?: string;
  title: string;
  status: string;
  category: string;
  district: string;
  departamento?: string;
  eventDate: string;
  retired: boolean;
  retiredAt?: string;
  retirementReason?: string;
  version: number;
  history?: HistoryEntry[];
  audit?: AuditEntry[];
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!API_BASE) throw new ApiError(0, 'NOT_CONFIGURED', 'El servicio no está configurado.');
  let token: string;
  try { token = await getAccessToken(); } catch (e) {
    throw new ApiError(401, 'UNAUTHENTICATED', e instanceof AuthError ? e.message : 'Necesitas iniciar sesión.');
  }
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
    });
  } catch {
    throw new ApiError(0, 'NETWORK', 'No se pudo conectar con el servicio. Revisa tu conexión e inténtalo de nuevo.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, String(data.code ?? 'HTTP_' + res.status),
      String(data.error ?? (res.status >= 500 ? 'El servicio respondió con un error. Inténtalo de nuevo.' : 'La solicitud no es válida.')));
  }
  return data as T;
}

export function createUpload(clientRequestId: string, contentType: string) {
  return call<UploadTicket>('/api/uploads', { method: 'POST', body: JSON.stringify({ clientRequestId, contentType }) });
}

/** Sube la foto con el método y los headers que indicó el servidor (sin token: la URL ya está firmada). */
export async function uploadPhoto(ticket: UploadTicket, blob: Blob): Promise<void> {
  if (blob.size > ticket.maxBytes) throw new ApiError(400, 'PHOTO_TOO_LARGE', 'La foto supera el tamaño máximo permitido.');
  let res: Response;
  try {
    res = await fetch(ticket.uploadUrl, { method: ticket.method || 'PUT', headers: ticket.headers, body: blob });
  } catch {
    throw new ApiError(0, 'NETWORK', 'No se pudo subir la foto. Revisa tu conexión e inténtalo de nuevo.');
  }
  if (!res.ok) {
    throw new ApiError(res.status, 'UPLOAD_FAILED',
      res.status === 403 ? 'El permiso de carga venció. Vuelve a intentarlo.' : 'No se pudo subir la foto. Inténtalo de nuevo.');
  }
}

export function createIncidentRequest(body: Record<string, unknown>) {
  return call<{ request: ServerRequest; replayed: boolean }>('/api/incident-requests', { method: 'POST', body: JSON.stringify(body) });
}

export function getIncidentRequest(requestId: string) {
  return call<ServerRequest>(`/api/incident-requests/${encodeURIComponent(requestId)}`);
}

export function listIncidentRequests(limit = 20) {
  return call<{ items: ServerRequest[]; count: number; nextToken: string | null }>(`/api/incident-requests?limit=${limit}`);
}

export function adminListIncidents() {
  return call<{ items: AdminIncidentDto[]; nextToken: string | null }>('/api/admin/incidents?limit=100&includeRetired=true');
}

export function adminPatchIncident(id: string, body: Record<string, unknown>) {
  return call<AdminIncidentDto>(`/api/admin/incidents/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) });
}

export function dataUrlToBlob(dataUrl: string): Blob {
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
