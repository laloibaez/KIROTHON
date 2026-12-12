/**
 * contributions.ts — escrituras de alta, retiro y administración.
 *
 * WRITES_MODE:
 *   'server' → API + Cognito configurados. Contrato de infra/examples:
 *              POST /api/uploads → PUT foto → POST /api/incident-requests → GET hasta resultado.
 *   'demo'   → demo de desarrollo (devDemo.ts), «Verificación simulada».
 *   'unavailable' → sin servicio de escritura.
 *
 * Reintentos: el llamador conserva el mismo clientRequestId mientras reintenta el
 * mismo envío (fallo de red o del servidor). Tras un veredicto del servidor
 * (insuficiente, rechazado, error) un nuevo envío usa un clientRequestId nuevo.
 */
import type { Incident, IncidentStatus } from './demoData';
import { ALL_INCIDENTS } from './demoData';
import {
  DEV_DEMO, SIMULATED_LABEL, addIncident, retireIncident, adminChange, listForAdmin, myDemoRequests,
  upsertRequest, DemoRequest, DemoVersionConflict, applyToIncident,
} from './devDemo';
import { AUTH_MODE, getSession } from './session';
import {
  ApiError, ServerRequest, RequestStatus, AuditEntry, adminListIncidents, adminPatchIncident,
  createIncidentRequest, createUpload, dataUrlToBlob, getIncidentRequest, listIncidentRequests, uploadPhoto,
} from './writesApi';
import { bumpData } from './dataEvents';

export type WritesMode = 'server' | 'demo' | 'unavailable';
export const WRITES_MODE: WritesMode = AUTH_MODE === 'cognito' ? 'server' : DEV_DEMO ? 'demo' : 'unavailable';
export const WRITES_AVAILABLE = WRITES_MODE !== 'unavailable';

export const UNAVAILABLE_MESSAGE =
  'Esta acción todavía no está conectada a un servicio. ' +
  'Configura VITE_API_URL y Cognito (VITE_USER_POOL_ID, VITE_USER_POOL_CLIENT_ID).';

export const MIN_TEXT = 20;
export const SIMULATED_RULE =
  `${SIMULATED_LABEL}: se aprueba si hay foto y el texto tiene al menos ${MIN_TEXT} caracteres.`;

export { ApiError };
export type { RequestStatus };

export const STATUS_TEXT: Record<RequestStatus, string> = {
  pending: 'Pendiente',
  verifying: 'En verificación',
  approved: 'Aprobado',
  insufficient: 'Evidencia insuficiente',
  rejected: 'Rechazado',
  error: 'Error',
};

/** Vista común de una solicitud (servidor o demo). */
export interface RequestView extends Omit<ServerRequest, 'result'> {
  result?: { incidentId: string; action: 'created' | 'linked' | 'retired' };
  simulated: boolean;
  /** El sondeo terminó sin veredicto: la solicitud sigue en proceso en el servidor. */
  stillProcessing?: boolean;
}

export type Phase = 'uploading' | 'sending' | 'pending' | 'verifying';

export interface SubmitInput {
  clientRequestId: string;
  photo: string; // data URL tomada con la cámara de Trama
  type: 'alta' | 'retiro';
  alta?: { eventType: string; description: string; departamento: string; district: string; lat: number; lng: number };
  retiro?: { incidentId: string; reason: string };
}

/** Estado del intento en curso, para no volver a subir la foto en un reintento. */
export interface AttemptState { clientRequestId: string; uploaded: boolean; photoKey?: string; requestId?: string }

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const FINAL: RequestStatus[] = ['approved', 'insufficient', 'rejected', 'error'];
const POLL_MS = 2000;
const POLL_LIMIT_MS = 90_000;

// ─── Envío ────────────────────────────────────────────────────────────────────
/**
 * Envía una solicitud y espera el veredicto. Lanza ApiError ante fallos de
 * transporte o validación (reintentables con el mismo AttemptState).
 */
export async function submitRequest(input: SubmitInput, attempt: AttemptState, onPhase: (p: Phase) => void): Promise<RequestView> {
  if (WRITES_MODE === 'server') return submitToServer(input, attempt, onPhase);
  if (WRITES_MODE === 'demo') return submitToDemo(input, onPhase);
  throw new ApiError(0, 'NOT_CONFIGURED', UNAVAILABLE_MESSAGE);
}

async function submitToServer(input: SubmitInput, attempt: AttemptState, onPhase: (p: Phase) => void): Promise<RequestView> {
  // 1-2. URL prefirmada y foto (se omite si ya se subió en un intento anterior)
  if (!attempt.uploaded) {
    onPhase('uploading');
    const blob = dataUrlToBlob(input.photo);
    const ticket = await createUpload(input.clientRequestId, blob.type || 'image/jpeg');
    await uploadPhoto(ticket, blob);
    attempt.uploaded = true;
    attempt.photoKey = ticket.photoKey;
    attempt.requestId = ticket.requestId;
  }

  // 3. Solicitud (un reintento con el mismo clientRequestId devuelve la misma)
  onPhase('sending');
  const { request } = await createIncidentRequest({
    clientRequestId: input.clientRequestId,
    type: input.type,
    photoKey: attempt.photoKey,
    ...(input.alta ? { alta: input.alta } : {}),
    ...(input.retiro ? { retiro: input.retiro } : {}),
  });
  return pollUntilFinal(request, onPhase);
}

/** Consulta el resultado hasta que haya veredicto o venza el límite. */
export async function pollUntilFinal(first: ServerRequest, onPhase: (p: Phase) => void): Promise<RequestView> {
  let current = first;
  const started = Date.now();
  while (!FINAL.includes(current.status)) {
    onPhase(current.status === 'verifying' ? 'verifying' : 'pending');
    if (Date.now() - started > POLL_LIMIT_MS) return { ...current, simulated: false, stillProcessing: true };
    await wait(POLL_MS);
    try {
      current = await getIncidentRequest(current.requestId);
    } catch (e) {
      if (e instanceof ApiError && e.retryable) continue; // corte de red: seguir consultando
      throw e;
    }
  }
  if (current.status === 'approved') bumpData();
  return { ...current, simulated: false };
}

// ─── Demo de desarrollo ───────────────────────────────────────────────────────
function slugify(s: string) {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function demoView(r: DemoRequest): RequestView {
  const { ownerUser: _o, ...rest } = r;
  return { ...rest, simulated: true };
}

async function submitToDemo(input: SubmitInput, onPhase: (p: Phase) => void): Promise<RequestView> {
  const s = getSession();
  if (!s) throw new ApiError(401, 'UNAUTHENTICATED', 'Necesitas iniciar sesión.');
  onPhase('uploading');
  await wait(400);
  onPhase('sending');
  const created = new Date().toISOString();
  const req: DemoRequest = {
    requestId: `demo-${input.clientRequestId}`, clientRequestId: input.clientRequestId, ownerUser: s.user,
    type: input.type, status: 'pending', resultMessage: 'Solicitud recibida. Está en verificación.',
    alta: input.alta, retiro: input.retiro, createdAt: created, updatedAt: created,
  };
  upsertRequest(req);
  await wait(300);
  onPhase('verifying');
  upsertRequest({ ...req, status: 'verifying', updatedAt: new Date().toISOString() });
  await wait(1800);

  const text = input.type === 'alta' ? input.alta?.description ?? '' : input.retiro?.reason ?? '';
  const finish = (patch: Partial<DemoRequest>) => {
    const done = { ...req, ...patch, updatedAt: new Date().toISOString() } as DemoRequest;
    try { upsertRequest(done); } catch {
      done.status = 'error';
      done.resultMessage = 'No se pudo guardar en este navegador (espacio insuficiente).';
    }
    return demoView(done);
  };

  if (!input.photo || text.trim().length < MIN_TEXT) {
    return finish({
      status: 'insufficient',
      resultMessage: input.type === 'alta'
        ? `La descripción no alcanza para verificar el hecho (mínimo ${MIN_TEXT} caracteres). No se publicó nada.`
        : `La evidencia no alcanza para retirar el incidente (motivo de al menos ${MIN_TEXT} caracteres). El incidente sigue visible.`,
    });
  }

  if (input.type === 'retiro') {
    const id = input.retiro!.incidentId;
    const cur = applyToIncident(id, ALL_INCIDENTS.find((i) => i.id === id));
    if (!cur) return finish({ status: 'rejected', resultMessage: 'El incidente indicado no existe. No se aplicó ningún cambio.' });
    if (cur.kind === 'retired') return finish({ status: 'rejected', resultMessage: 'El incidente ya estaba retirado. No se aplicó ningún cambio.' });
    try { retireIncident(id, input.retiro!.reason.trim(), input.photo, s.user); } catch {
      return finish({ status: 'error', resultMessage: 'No se pudo guardar el retiro en este navegador.' });
    }
    return finish({ status: 'approved', result: { incidentId: id, action: 'retired' }, resultMessage: 'El incidente fue retirado del mapa y del monitor. Su historial se conserva.' });
  }

  const a = input.alta!;
  const nowIso = new Date().toISOString();
  const id = `aporte-${slugify(a.district)}-${nowIso.slice(0, 10)}-${input.clientRequestId.slice(0, 4)}`;
  const incident: Incident = {
    id, slug: id, category: 'pendiente',
    title: `${a.eventType} — ${a.district}`,
    district: a.district, province: a.departamento, departamento: a.departamento,
    lat: a.lat, lng: a.lng,
    locationLabel: `${a.district}, ${a.departamento} · punto indicado por un vecino`,
    status: 'activo', backing: 'sin_corroboracion',
    summary: a.description.trim(),
    whatIsHappening: `Aporte ciudadano con foto tomada en Trama. ${SIMULATED_LABEL}: no hubo análisis real de la imagen.`,
    illustrationLabel: `Foto del aporte · ${SIMULATED_LABEL}`,
    eventDate: nowIso, publishedAt: nowIso, retrievedAt: nowIso,
    sources: [],
    citizenObservations: [{ id: `obs-${id}`, author: `${s.user} (cuenta de prueba)`, date: nowIso, text: a.description.trim(), isSimulated: true, photo: input.photo }],
    relatedIncidentIds: [],
    history: [
      { date: nowIso, event: `Alta ciudadana recibida de ${s.user} con foto tomada en Trama.` },
      { date: nowIso, event: `Aprobada por ${SIMULATED_LABEL.toLowerCase()} y publicada en el mapa.` },
    ],
    simulatedVerification: true,
  };
  try { addIncident(incident); } catch {
    return finish({ status: 'error', resultMessage: 'No se pudo guardar el aporte en este navegador (espacio insuficiente).' });
  }
  return finish({ status: 'approved', result: { incidentId: id, action: 'created' }, resultMessage: 'Tu aporte fue verificado y se publicó en el mapa.' });
}

// ─── Mis solicitudes ──────────────────────────────────────────────────────────
export async function loadMyRequests(): Promise<RequestView[]> {
  if (WRITES_MODE === 'server') {
    const r = await listIncidentRequests(50);
    return r.items.map((x) => ({ ...x, simulated: false }));
  }
  if (WRITES_MODE === 'demo') {
    const s = getSession();
    return s ? myDemoRequests(s.user).map(demoView) : [];
  }
  return [];
}

export async function refreshRequest(requestId: string): Promise<RequestView> {
  const r = await getIncidentRequest(requestId);
  if (r.status === 'approved') bumpData();
  return { ...r, simulated: false };
}

// ─── Administración ───────────────────────────────────────────────────────────
export interface AdminItem {
  id: string;
  title: string;
  status: IncidentStatus;
  category: string;
  district: string;
  eventDate: string;
  retired: boolean;
  retiredAt?: string;
  retirementReason?: string;
  version: number;
  history: { date: string; event: string }[];
  audit: AuditEntry[];
  simulatedVerification?: boolean;
}

export async function loadAdminIncidents(): Promise<AdminItem[]> {
  if (WRITES_MODE === 'server') {
    const r = await adminListIncidents();
    return r.items.map((d) => ({
      id: d.incidentId, title: d.title, status: d.status as IncidentStatus, category: d.category,
      district: d.district, eventDate: d.eventDate, retired: d.retired, retiredAt: d.retiredAt,
      retirementReason: d.retirementReason, version: d.version, history: d.history ?? [], audit: d.audit ?? [],
    }));
  }
  if (WRITES_MODE === 'demo') {
    return listForAdmin().map((x) => ({
      id: x.incident.id, title: x.incident.title, status: x.incident.status, category: x.incident.category,
      district: x.incident.district, eventDate: x.incident.eventDate, retired: Boolean(x.retirement),
      retiredAt: x.retirement?.at, retirementReason: x.retirement?.reason, version: x.version,
      history: x.incident.history, audit: x.audit, simulatedVerification: x.incident.simulatedVerification,
    }));
  }
  return [];
}

export interface AdminChange {
  expectedVersion: number;
  title?: string;
  status?: IncidentStatus;
  action?: 'retire' | 'restore';
  reason?: string;
}

/** Cambio directo: sin foto ni verificación por IA. Lanza ApiError con mensaje mostrable. */
export async function saveAdminChange(id: string, change: AdminChange): Promise<void> {
  if (WRITES_MODE === 'server') {
    await adminPatchIncident(id, { ...change });
    bumpData();
    return;
  }
  if (WRITES_MODE === 'demo') {
    const s = getSession();
    if (!s || s.role !== 'admin') throw new ApiError(403, 'FORBIDDEN', 'Tu cuenta no tiene permisos de administración.');
    try {
      adminChange(id, change.expectedVersion, change, s.user);
    } catch (e) {
      if (e instanceof DemoVersionConflict) {
        throw new ApiError(409, 'VERSION_CONFLICT', 'El incidente cambió mientras lo editabas. Recarga y vuelve a intentarlo.');
      }
      throw new ApiError(500, 'DEMO', 'No se pudo guardar el cambio en este navegador.');
    }
    return;
  }
  throw new ApiError(0, 'NOT_CONFIGURED', UNAVAILABLE_MESSAGE);
}
