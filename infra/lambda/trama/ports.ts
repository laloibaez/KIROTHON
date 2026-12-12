/**
 * Puertos de persistencia, fotos y modelo visual.
 * Las implementaciones reales están en dynamoRepos.ts, s3Photos.ts y vision.ts;
 * las pruebas usan versiones en memoria con la misma semántica condicional.
 */
import type {
  IncidentRecord, IncidentRequest, RequestStatus, CitizenObservation, HistoryEntry, AuditEntry,
  ModelAssessment, BackingLevel,
} from './types';

export interface Page<T> { items: T[]; nextToken: string | null }

export interface RequestsRepo {
  /** Inserta si no existe; lanza ConflictError si el requestId ya existe. */
  create(req: IncidentRequest): Promise<void>;
  get(requestId: string): Promise<IncidentRequest | undefined>;
  listByOwner(ownerSub: string, limit: number, nextToken?: string): Promise<Page<IncidentRequest>>;
  /** Cambia de estado solo si el estado actual es `from`; si no, ConflictError. */
  transition(requestId: string, from: RequestStatus, patch: Partial<IncidentRequest> & { status: RequestStatus }): Promise<void>;
}

export interface IncidentsRepo {
  get(incidentId: string): Promise<IncidentRecord | undefined>;
  /** Inserta si no existe; ConflictError si ya existe. */
  create(rec: IncidentRecord): Promise<void>;
  /** Candidatos activos del departamento con eventDate >= since. */
  findActiveInDepartment(departamento: string, sinceIso: string): Promise<IncidentRecord[]>;
  /** Agrega evidencia si requestId no estaba vinculado; ConflictError si ya lo estaba o está retirado. */
  linkObservation(incidentId: string, obs: CitizenObservation, history: HistoryEntry, audit: AuditEntry, backing: BackingLevel): Promise<void>;
  /** Retira si existe y no está retirado; ConflictError si no. */
  retire(incidentId: string, reason: string, at: string, history: HistoryEntry, audit: AuditEntry): Promise<void>;
  /**
   * Cambio de administración con control de versión optimista.
   * ConflictError si la versión no coincide o si el incidente no existe.
   */
  adminUpdate(incidentId: string, expectedVersion: number, set: Partial<IncidentRecord>, remove: Array<keyof IncidentRecord>, history: HistoryEntry, audit: AuditEntry): Promise<IncidentRecord>;
  listAll(limit: number, nextToken?: string): Promise<Page<IncidentRecord>>;
}

export interface PhotoInfo { contentType: string; size: number }

export interface PhotoStore {
  head(key: string): Promise<PhotoInfo | undefined>;
  read(key: string): Promise<Uint8Array>;
  presignPut(key: string, contentType: string): Promise<string>;
}

export interface VisionInput {
  image: Uint8Array;
  format: 'jpeg' | 'png' | 'webp';
  task: 'alta' | 'retiro';
  context: string;
}

/** Lanza si el modelo no está disponible o responde algo no interpretable. */
export interface VisionModel {
  readonly modelId: string;
  assess(input: VisionInput): Promise<ModelAssessment>;
}

export interface Clock { now(): Date }

/** Lanza la verificación asíncrona de una solicitud. */
export interface Dispatcher { dispatch(requestId: string): Promise<void> }
