/**
 * devDemo.ts — demo explícita, exclusiva de desarrollo.
 *
 * Se activa solo si se cumplen las tres condiciones:
 *   1. `npm run dev` (import.meta.env.DEV)
 *   2. VITE_DEV_DEMO=true (frontend/.env.development)
 *   3. Sin VITE_API_URL (con API configurada se usan los servicios reales)
 *
 * En `npm run build` DEV es false y la demo queda fuera del paquete.
 *
 * Los cambios (altas, retiros, ediciones, solicitudes) se guardan en localStorage
 * bajo STORAGE_KEY, separados de los datos de origen, y se aplican como una capa
 * sobre la lectura de incidentsApi.ts. Todo se rotula como demo de desarrollo.
 */
import { useSyncExternalStore } from 'react';
import type { Incident, HistoryEntry, IncidentStatus } from './demoData';
import { ALL_INCIDENTS } from './demoData';

const API_BASE = import.meta.env.VITE_API_URL as string | undefined;

export const DEV_DEMO: boolean =
  import.meta.env.DEV === true &&
  import.meta.env.VITE_DEV_DEMO === 'true' &&
  !API_BASE;

export const SIMULATED_LABEL = 'Verificación simulada';

const STORAGE_KEY = 'trama.devDemo.v2';
const SESSION_KEY = 'trama.devDemo.session';

// ─── Tipos ────────────────────────────────────────────────────────────────────
/** Retiro de un incidente (demo o servidor). */
export interface Retirement {
  at: string;          // ISO
  reason: string;
  photo?: string;      // solo demo: data URL comprimida
  simulated: boolean;  // true si lo aprobó la verificación simulada
}

export interface AdminEdit { title?: string; status?: IncidentStatus }

export interface DemoAudit {
  at: string;
  actorName: string;
  via: 'admin' | 'citizen_request';
  action: 'edit' | 'retire' | 'restore' | 'create';
  changes: Record<string, { from: unknown; to: unknown }>;
  reason?: string;
}

/** Solicitud ciudadana de la demo; misma forma que ServerRequest del backend. */
export interface DemoRequest {
  requestId: string;
  clientRequestId: string;
  ownerUser: string;
  type: 'alta' | 'retiro';
  status: 'pending' | 'verifying' | 'approved' | 'insufficient' | 'rejected' | 'error';
  resultMessage?: string;
  result?: { incidentId: string; action: 'created' | 'retired' };
  alta?: { eventType: string; description: string; departamento: string; district: string; lat: number; lng: number };
  retiro?: { incidentId: string; reason: string };
  createdAt: string;
  updatedAt: string;
}

interface DemoState {
  version: 2;
  added: Incident[];
  retired: Record<string, Retirement>;
  edits: Record<string, AdminEdit>;
  history: Record<string, HistoryEntry[]>;
  audit: Record<string, DemoAudit[]>;
  versions: Record<string, number>;
  requests: DemoRequest[];
}

const EMPTY: DemoState = { version: 2, added: [], retired: {}, edits: {}, history: {}, audit: {}, versions: {}, requests: [] };

function read(): DemoState {
  if (!DEV_DEMO) return EMPTY;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY;
    const parsed = JSON.parse(raw) as DemoState;
    return parsed.version === 2 ? { ...EMPTY, ...parsed } : EMPTY;
  } catch {
    return EMPTY;
  }
}

let state: DemoState = read();
let revision = 0;
const listeners = new Set<() => void>();

function emit() {
  revision++;
  listeners.forEach((l) => l());
}

function write(next: DemoState) {
  // Lanza si se excede la cuota; los llamadores lo muestran como error.
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  state = next;
  emit();
}

if (DEV_DEMO && typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY) { state = read(); emit(); }
    if (e.key === SESSION_KEY) { session = readSession(); emit(); }
  });
}

export function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}

export function useDemoRevision(): number {
  return useSyncExternalStore(subscribe, () => revision, () => 0);
}

// ─── Capa de lectura ──────────────────────────────────────────────────────────
function withEdits(inc: Incident): Incident {
  const e = state.edits[inc.id];
  const extra = state.history[inc.id] ?? [];
  const history = extra.length
    ? [...inc.history, ...extra].sort((a, b) => a.date.localeCompare(b.date))
    : inc.history;
  return e || extra.length
    ? { ...inc, title: e?.title ?? inc.title, status: e?.status ?? inc.status, history }
    : inc;
}

/** Lista activa: quita retirados, aplica ediciones y suma altas aprobadas. */
export function applyToList(base: Incident[]): Incident[] {
  if (!DEV_DEMO) return base;
  const ids = new Set(base.map((i) => i.id));
  const merged = [...base, ...state.added.filter((a) => !ids.has(a.id))];
  return merged.filter((i) => !state.retired[i.id]).map(withEdits);
}

export type OverlayResult =
  | { kind: 'active'; incident: Incident }
  | { kind: 'retired'; incident: Incident; retirement: Retirement };

export function applyToIncident(id: string, base: Incident | undefined): OverlayResult | undefined {
  if (!DEV_DEMO) return base ? { kind: 'active', incident: base } : undefined;
  const source = base ?? state.added.find((a) => a.id === id || a.slug === id);
  if (!source) return undefined;
  const incident = withEdits(source);
  const retirement = state.retired[source.id];
  return retirement ? { kind: 'retired', incident, retirement } : { kind: 'active', incident };
}

export function demoCoveredDepartments(): Set<string> {
  const s = new Set(['Lambayeque']);
  state.added.forEach((a) => { if (a.departamento && !state.retired[a.id]) s.add(a.departamento); });
  return s;
}

export interface DemoAdminItem {
  incident: Incident;
  retirement?: Retirement;
  version: number;
  audit: DemoAudit[];
}

/** Todos los incidentes, incluidos los retirados (panel de administración). */
export function listForAdmin(): DemoAdminItem[] {
  const ids = new Set(ALL_INCIDENTS.map((i) => i.id));
  return [...ALL_INCIDENTS, ...state.added.filter((a) => !ids.has(a.id))].map((i) => ({
    incident: withEdits(i),
    retirement: state.retired[i.id],
    version: state.versions[i.id] ?? 0,
    audit: state.audit[i.id] ?? [],
  }));
}

export function myDemoRequests(user: string): DemoRequest[] {
  return state.requests.filter((r) => r.ownerUser === user).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function getDemoRequest(requestId: string): DemoRequest | undefined {
  return state.requests.find((r) => r.requestId === requestId);
}

// ─── Escrituras ───────────────────────────────────────────────────────────────
const now = () => new Date().toISOString();

function patchFor(id: string, event: string, audit: DemoAudit) {
  return {
    history: { ...state.history, [id]: [...(state.history[id] ?? []), { date: audit.at, event }] },
    audit: { ...state.audit, [id]: [...(state.audit[id] ?? []), audit] },
    versions: { ...state.versions, [id]: (state.versions[id] ?? 0) + 1 },
  };
}

export function upsertRequest(r: DemoRequest) {
  const others = state.requests.filter((x) => x.requestId !== r.requestId);
  write({ ...state, requests: [...others, r] });
}

export function addIncident(incident: Incident) {
  write({ ...state, added: [...state.added, incident] });
}

/** Retiro aprobado por la verificación simulada. */
export function retireIncident(id: string, reason: string, photo: string | undefined, by: string) {
  if (state.retired[id]) return; // idempotente ante reintentos
  const at = now();
  write({
    ...state,
    retired: { ...state.retired, [id]: { at, reason, photo, simulated: true } },
    ...patchFor(id, `Retiro aprobado por ${SIMULATED_LABEL.toLowerCase()}. Motivo: ${reason}`,
      { at, actorName: by, via: 'citizen_request', action: 'retire', changes: { retired: { from: false, to: true } }, reason }),
  });
}

export class DemoVersionConflict extends Error {}

/** Cambio directo de administración (sin foto ni IA), con control de versión. */
export function adminChange(
  id: string,
  expectedVersion: number,
  change: { title?: string; status?: IncidentStatus; action?: 'retire' | 'restore'; reason?: string },
  by: string,
) {
  if ((state.versions[id] ?? 0) !== expectedVersion) throw new DemoVersionConflict();
  const current = listForAdmin().find((x) => x.incident.id === id);
  if (!current) throw new Error('Incidente no encontrado');
  const at = now();
  const changes: DemoAudit['changes'] = {};
  const notes: string[] = [];
  const edit: AdminEdit = { ...state.edits[id] };
  if (change.title !== undefined && change.title !== current.incident.title) {
    changes.title = { from: current.incident.title, to: change.title }; edit.title = change.title; notes.push(`título «${change.title}»`);
  }
  if (change.status !== undefined && change.status !== current.incident.status) {
    changes.status = { from: current.incident.status, to: change.status }; edit.status = change.status; notes.push(`estado «${change.status}»`);
  }
  const retired = { ...state.retired };
  let event = `Corrección de administración (demo): ${notes.join('; ')}.`;
  let action: DemoAudit['action'] = 'edit';
  if (change.action === 'retire') {
    retired[id] = { at, reason: change.reason ?? '', simulated: false };
    changes.retired = { from: false, to: true };
    event = `Retirado por administración (demo). Motivo: ${change.reason}`;
    action = 'retire';
  } else if (change.action === 'restore') {
    delete retired[id];
    changes.retired = { from: true, to: false };
    event = `Restaurado por administración (demo). Motivo: ${change.reason}`;
    action = 'restore';
  }
  write({
    ...state,
    edits: { ...state.edits, [id]: edit },
    retired,
    ...patchFor(id, event, { at, actorName: by, via: 'admin', action, changes, reason: change.reason }),
  });
}

export function resetDemo() {
  localStorage.removeItem(STORAGE_KEY);
  state = EMPTY;
  emit();
}

// ─── Sesión de prueba ─────────────────────────────────────────────────────────
// Cuentas de prueba visibles en pantalla. No son credenciales reales.
export const DEMO_ACCOUNTS = {
  citizen: { user: 'vecino.demo', password: 'trama-demo' },
  admin:   { user: 'admin.demo',  password: 'trama-admin' },
} as const;

export type Role = 'citizen' | 'admin';
export interface DemoSession { user: string; role: Role }

function readSession(): DemoSession | null {
  if (!DEV_DEMO) return null;
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as DemoSession) : null;
  } catch {
    return null;
  }
}

let session: DemoSession | null = readSession();

export function getSession(): DemoSession | null {
  return session;
}

export function signIn(user: string, password: string): DemoSession | null {
  if (!DEV_DEMO) return null;
  const u = user.trim().toLowerCase();
  let role: Role | null = null;
  if (u === DEMO_ACCOUNTS.citizen.user && password === DEMO_ACCOUNTS.citizen.password) role = 'citizen';
  if (u === DEMO_ACCOUNTS.admin.user && password === DEMO_ACCOUNTS.admin.password) role = 'admin';
  if (!role) return null;
  session = { user: u, role };
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  emit();
  return session;
}

export function signOut() {
  session = null;
  sessionStorage.removeItem(SESSION_KEY);
  emit();
}
