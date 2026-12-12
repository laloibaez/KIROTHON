/** Contrato de la API pública y privada (ver infra/examples/). */

export type IncidentCategory = 'emergencia' | 'aviso' | 'pendiente';

export interface IncidentSummary {
  incidentId: string;
  slug: string;
  category: IncidentCategory;
  title: string;
  district?: string;
  province?: string;
  departamento?: string;
  /** Distrito (ubigeo) por coordenadas, para filtrar por zona. */
  zoneUbigeo?: string | null;
  locationLabel?: string;
  status?: string;
  backing?: string;
  summary?: string;
  eventDate?: string;
  publishedAt?: string;
  retrievedAt?: string;
  lat: number | null;
  lng: number | null;
  coordPrecision?: string;
  isDemo?: boolean;
}

export interface IncidentSource {
  id?: string;
  institution?: string;
  title?: string;
  url?: string;
  date?: string;
  publishedAt?: string;
  retrievedAt?: string;
  description?: string;
  recordType?: string;
  isSimulated: boolean;
  label?: string;
}

export interface IncidentObservation {
  id?: string;
  date?: string;
  text?: string;
  isSimulated: boolean;
  label: string;
}

export interface IncidentDetail extends IncidentSummary {
  whatIsHappening?: string;
  illustrationLabel?: string;
  coenRef?: string;
  coenUrl?: string;
  sources: IncidentSource[];
  citizenObservations: IncidentObservation[];
  history: { date?: string; event?: string }[];
  relatedIncidentIds: string[];
}

export type ReportStatus = 'new' | 'classified' | 'attended' | 'resolved' | 'discarded';
export type ReportType = 'inundacion' | 'puente_dañado' | 'persona_en_riesgo' | 'corte_vial' | 'otro';

/** GET /reports (público): solo estos campos. */
export interface PublicReport {
  type: ReportType | null;
  urgency: number | null;
  status: ReportStatus | null;
  createdAt: string | null;
  lat: number | null;
  lng: number | null;
  zoneUbigeo?: string | null;
  /** Copia sin metadatos de la foto; solo si la revisión automática no halló alertas. */
  photoUrl?: string | null;
  /** Lo envió este dispositivo (solo en el cliente; el servidor nunca dice de quién es). */
  mine?: boolean;
}
/** GET /api/my-reports: lo que cada cuenta ve de sus propios reportes. */
export interface MyReport {
  reportId: string;
  createdAt: string;
  type: ReportType | null;
  status: ReportStatus | null;
  zone: { distrito: string | null; provincia: string | null; departamento: string | null } | null;
  lat: number | null;
  lng: number | null;
  hasPhoto: boolean;
  photoUrl: string | null;
  photoStatus: PhotoStatus | null;
  /** Primera vez que una autoridad abrió el detalle. null = aún no, o sin registro (ver seenTracking). */
  firstSeenAt: string | null;
  /** true: este reporte registra el «visto»; false: reporte anterior a esa función (sin dato). */
  seenTracking: boolean;
}

export type PhotoStatus = 'sin_alertas' | 'por_verificar' | 'sospechosa' | 'rechazada';

export interface PhotoCheck {
  status: PhotoStatus;
  reasons: string[];
  takenAt?: string | null;
}

/** GET /authority/reports (privado): detalle completo. */
export interface AuthorityReport {
  reportId: string;
  createdAt: string;
  updatedAt: string;
  description: string;
  latitude: number;
  longitude: number;
  photoKey?: string | null;
  photoCheck?: PhotoCheck | null;
  status: ReportStatus;
  type?: ReportType | null;
  urgency?: number | null;
  summary?: string | null;
  classifiedBy?: 'ai' | 'rules' | 'manual';
  /** «autoridad» si lo creó el personal desde el panel. */
  source?: 'autoridad';
  createdBy?: string;
  /** Campos editados a mano: la clasificación automática ya no los cambia. */
  manualFields?: string[];
  editedBy?: string;
  editedAt?: string;
  /** Quién cambió qué y cuándo (solo lo ve el personal). */
  history?: { at: string; by: string; action: 'create' | 'edit'; changes: Record<string, { from: unknown; to: unknown }> }[];
  /** Punto aproximado (~110 m) desde donde la persona envió el reporte. Solo lo ve la autoridad. */
  reporterLatitude?: number | null;
  reporterLongitude?: number | null;
  reporterAccuracy?: number | null;
  /** Zona (distrito) estimada por las coordenadas. `sin_zona` si no cae en ningún distrito. */
  zoneUbigeo?: string;
  zoneDepartamento?: string;
  zoneProvincia?: string;
  zoneDistrito?: string;
  zoneStatus?: 'estimada' | 'sin_zona';
  hasPhoto?: boolean;
  /** Primera vez que una autoridad abrió el detalle (la guarda el servidor). */
  firstSeenAt?: string;
  firstSeenBy?: string;
}

export const TYPE_LABELS: Record<ReportType, string> = {
  inundacion: 'Inundación',
  puente_dañado: 'Puente dañado',
  persona_en_riesgo: 'Persona en riesgo',
  corte_vial: 'Corte vial',
  otro: 'Otro',
};

export const REPORT_STATUS_LABELS: Record<ReportStatus, string> = {
  new: 'Nuevo',
  classified: 'Evaluado',
  attended: 'Atendido',
  resolved: 'Resuelto',
  discarded: 'Descartado',
};

export const CATEGORY_LABELS: Record<IncidentCategory, string> = {
  emergencia: 'Emergencia registrada',
  aviso: 'Aviso preventivo',
  pendiente: 'Pendiente de corroborar',
};

export const INCIDENT_STATUS_LABELS: Record<string, string> = {
  activo: 'Activo',
  en_descenso: 'En descenso',
  probablemente_resuelto: 'Probablemente resuelto',
  resuelto: 'Resuelto',
  reabierto: 'Reabierto',
  sin_datos: 'Estado actual sin datos',
  cerrado_en_fuente: 'Expediente cerrado en SINPAD',
};

export const BACKING_LABELS: Record<string, string> = {
  registro_oficial: 'Registro oficial',
  multiples_fuentes: 'Múltiples fuentes',
  corroboracion_ciudadana: 'Corroboración ciudadana',
  sin_corroboracion: 'Sin corroboración suficiente',
};

export const PHOTO_STATUS_LABELS: Record<PhotoStatus, string> = {
  sin_alertas: 'Foto sin alertas',
  por_verificar: 'Foto por verificar',
  sospechosa: 'Foto sospechosa',
  rechazada: 'Foto rechazada',
};

/** Cuerpo del HTTP 410 de GET /api/incidents/{id}: incidente retirado. */
export interface RetiredNotice {
  incidentId: string;
  slug?: string;
  title?: string;
  retired: true;
  retiredAt?: string;
  retirementReason?: string;
  history: { date?: string; event?: string }[];
}

// ─── Alertas en vivo (fuentes abiertas leídas en tiempo real) ───────────────
export type LiveKind = 'sismo' | 'lluvia' | 'evento' | 'prensa' | 'emergencia';
export type LiveSeverity = 'high' | 'amber' | 'neutral';

export interface LiveAlert {
  /** Estable entre consultas: <fuente>:<id original>. Las ediciones del admin se unen por este id. */
  id: string;
  kind: LiveKind;
  severity: LiveSeverity;
  title: string;
  summary?: string;
  lat: number | null;
  lng: number | null;
  place?: string;
  /** exacta = punto de la fuente; aproximada = centro del lugar nombrado. */
  precision: 'exacta' | 'aproximada' | 'sin_ubicacion';
  time?: string;
  source: string;
  url?: string;
  metric?: string;
  edited?: boolean;
  editedBy?: string;
  editedAt?: string;
  retired?: boolean;
}

/** Corrección guardada por el administrador sobre una alerta en vivo. */
export interface LiveOverride extends Partial<Omit<LiveAlert, 'id'>> {
  id: string;
  retired?: boolean;
  snapshot?: LiveAlert;
  updatedAt?: string;
  updatedBy?: string;
}

export const LIVE_KIND_LABELS: Record<LiveKind, string> = {
  sismo: 'Sismo', lluvia: 'Lluvia pronosticada', evento: 'Evento natural', prensa: 'Noticia', emergencia: 'Reporte de emergencia',
};
export const LIVE_SEVERITY_LABELS: Record<LiveSeverity, string> = { high: 'Prioritaria', amber: 'Atención', neutral: 'Informativa' };
