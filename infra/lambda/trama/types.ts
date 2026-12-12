/**
 * Tipos del dominio de escrituras de Trama (Paso 9).
 * Comparten nombres con el frontend (frontend/src/data/demoData.ts).
 */

export type IncidentCategory = 'emergencia' | 'aviso' | 'pendiente';
export type IncidentStatus = 'activo' | 'en_descenso' | 'probablemente_resuelto' | 'resuelto' | 'sin_datos';
export type BackingLevel = 'registro_oficial' | 'multiples_fuentes' | 'corroboracion_ciudadana' | 'sin_corroboracion';

export const INCIDENT_STATUSES: readonly IncidentStatus[] =
  ['activo', 'en_descenso', 'probablemente_resuelto', 'resuelto', 'sin_datos'];

export interface HistoryEntry { date: string; event: string }

/** Evidencia ciudadana. photoKey es privado: nunca se devuelve en la lectura pública. */
export interface CitizenObservation {
  id: string;
  author: string;
  date: string;
  text: string;
  isSimulated: boolean;
  photoKey?: string;
  requestId?: string;
}

/** Registro de auditoría privado (no se publica). */
export interface AuditEntry {
  at: string;
  actorSub: string;
  actorName: string;
  via: 'admin' | 'citizen_request';
  action: 'edit' | 'retire' | 'restore' | 'create' | 'link';
  changes: Record<string, { from: unknown; to: unknown }>;
  reason?: string;
  requestId?: string;
}

export interface IncidentRecord {
  incidentId: string;
  slug: string;
  category: IncidentCategory;
  title: string;
  district: string;
  province: string;
  departamento: string;
  lat: number;
  lng: number;
  locationLabel: string;
  status: IncidentStatus;
  backing: BackingLevel;
  summary: string;
  whatIsHappening?: string;
  eventDate: string;
  publishedAt: string;
  retrievedAt: string;
  sources?: unknown[];
  citizenObservations?: CitizenObservation[];
  relatedIncidentIds?: string[];
  history?: HistoryEntry[];
  coenRef?: string;
  coenUrl?: string;
  illustrationLabel?: string;
  // Escrituras
  origin?: 'oficial' | 'ciudadano';
  eventType?: string;
  linkedRequestIds?: string[];
  retiredAt?: string;
  retirementReason?: string;
  audit?: AuditEntry[];
  version?: number;
  updatedAt?: string;
}

// ─── Solicitudes ciudadanas ───────────────────────────────────────────────────
export type RequestType = 'alta' | 'retiro';
export type RequestStatus = 'pending' | 'verifying' | 'approved' | 'insufficient' | 'rejected' | 'error';

export interface AltaPayload {
  eventType: string;
  description: string;
  departamento: string;
  district: string;
  lat: number;
  lng: number;
}

export interface RetiroPayload {
  incidentId: string;
  reason: string;
}

export interface ModelAssessment {
  modelId: string;
  at: string;
  verdict: 'approve' | 'insufficient' | 'reject';
  confidence: number;
  matchesDescription: boolean;
  reasons: string[];
}

export interface IncidentRequest {
  requestId: string;
  ownerSub: string;
  ownerName: string;
  clientRequestId: string;
  payloadHash: string;
  type: RequestType;
  photoKey: string;
  alta?: AltaPayload;
  retiro?: RetiroPayload;
  status: RequestStatus;
  /** Mensaje en español que la interfaz puede mostrar tal cual. */
  resultMessage?: string;
  errorCode?: 'MODEL_UNAVAILABLE' | 'MODEL_INVALID_OUTPUT' | 'PHOTO_INVALID' | 'INCIDENT_NOT_FOUND' | 'ALREADY_RETIRED' | 'DISPATCH_FAILED' | 'INTERNAL';
  result?: { incidentId: string; action: 'created' | 'linked' | 'retired' };
  assessment?: ModelAssessment;
  createdAt: string;
  updatedAt: string;
}

export interface Caller {
  sub: string;
  username: string;
  groups: string[];
  isAdmin: boolean;
}
