/**
 * Módulo de datos demo tipado para Trama.
 * Punto de conexión: reemplazar las funciones de este módulo por
 * llamadas a GET /api/incidents, GET /api/incidents/:id y GET /api/alerts
 * cuando API Gateway esté disponible.
 */

export type IncidentCategory = 'emergencia' | 'aviso' | 'pendiente';
export type IncidentStatus =
  | 'activo'
  | 'en_descenso'
  | 'probablemente_resuelto'
  | 'resuelto'
  | 'sin_datos';

export type BackingLevel =
  | 'registro_oficial'
  | 'multiples_fuentes'
  | 'corroboracion_ciudadana'
  | 'sin_corroboracion';

import type { ProvenanceFields } from './provenance';

export interface SourceRecord {
  originalId?: string;            // ID original en la institución (p. ej. IDE_SINPAD, n.º de reporte COEN)
  lastSuccessAt?: string | null;  // última consulta exitosa a esa fuente
  recordType?: string;
  id: string;
  institution: string;
  title: string;
  url: string;
  date: string; // fecha del evento ISO
  publishedAt: string; // fecha de publicación ISO
  retrievedAt: string; // fecha de consulta ISO
  description: string;
  isSimulated: boolean;
}

export interface CitizenObservation {
  id: string;
  author: string; // anonimizado
  date: string; // ISO
  text: string;
  isSimulated: boolean;
  photo?: string;   // data URL de la foto tomada en Trama (solo demo de desarrollo)
}

export interface Incident extends ProvenanceFields {
  id: string;             // ID estable para URL compartible
  slug: string;           // para rutas, ej. sana-2026-12-07
  category: IncidentCategory;
  title: string;
  district: string;
  province: string;
  departamento?: string;  // departamento (ej. Lambayeque)
  lat: number;
  lng: number;
  locationLabel: string;  // descripción de ubicación
  status: IncidentStatus;
  backing: BackingLevel;
  summary: string;
  whatIsHappening: string;
  eventDate: string;      // ISO — fecha del evento
  publishedAt: string;    // ISO — publicación en Trama
  retrievedAt: string;    // ISO — última consulta
  sources: SourceRecord[];
  citizenObservations: CitizenObservation[];
  relatedIncidentIds: string[];
  history: HistoryEntry[];
  coenUrl?: string;
  coenRef?: string;       // ej. "Reporte COEN-INDECI n.º 1222"
  simulatedVerification?: boolean; // alta aprobada por la verificación simulada de la demo
  illustrationLabel?: string;
}

export interface HistoryEntry {
  date: string; // ISO
  event: string;
}

export interface Alert {
  id: string;
  title: string;
  district: string;
  lat: number;
  lng: number;
  category: IncidentCategory;
  backing: BackingLevel;
  status: IncidentStatus;
  summary: string;
  eventDate: string;
  publishedAt: string;
  retrievedAt: string;
}

// ─── Incidente 1: Saña — caso histórico con registro COEN/INDECI n.º 1222 ───
const SANA: Incident = {
  id: 'sana-2026-12-07',
  slug: 'sana-2026-12-07',
  category: 'emergencia',
  title: 'Lluvias intensas — Saña',
  district: 'Saña',
  province: 'Chiclayo',
  departamento: 'Lambayeque',
  lat: -6.8977,
  lng: -79.5945,
  locationLabel: 'Distrito de Saña, provincia de Chiclayo, Lambayeque',
  status: 'sin_datos',
  backing: 'registro_oficial',
  coenRef: 'Reporte COEN-INDECI n.º 1222',
  coenUrl:
    'https://portal.indeci.gob.pe/emergencias/reporte-preliminar-n-1222-7-12-2026-coen-indeci-1130-horas-lluvias-intensas-en-el-distrito-de-sana-lambayeque/',
  summary:
    'Lluvias intensas registradas en el distrito de Saña el 7 de diciembre de 2026. El reporte COEN-INDECI n.º 1222 documenta el evento con afectaciones en viviendas y vías.',
  whatIsHappening:
    'Se registraron lluvias de alta intensidad en Saña. El COEN-INDECI emitió el reporte preliminar n.º 1222 a las 11:30 horas del 7 de diciembre. No hay actualización de estado posterior en la fuente oficial consultada.',
  illustrationLabel: 'Ilustración simulada — sin foto de campo disponible',
  eventDate: '2026-12-07T11:30:00-05:00',
  publishedAt: '2026-12-07T14:00:00-05:00',
  retrievedAt: '2026-12-11T08:00:00-05:00',
  sources: [
    {
      id: 'src-coen-1222',
      institution: 'COEN-INDECI',
      title: 'Reporte Preliminar n.º 1222 — Lluvias intensas en el distrito de Saña, Lambayeque',
      url: 'https://portal.indeci.gob.pe/emergencias/reporte-preliminar-n-1222-7-12-2026-coen-indeci-1130-horas-lluvias-intensas-en-el-distrito-de-sana-lambayeque/',
      date: '2026-12-07T11:30:00-05:00',
      publishedAt: '2026-12-07T12:00:00-05:00',
      retrievedAt: '2026-12-11T08:00:00-05:00',
      description:
        'Reporte preliminar del COEN-INDECI que documenta lluvias intensas en el distrito de Saña, provincia de Chiclayo, departamento de Lambayeque. Registra el n.º de reporte 1222 y la hora de emisión.',
      isSimulated: false,
    },
  ],
  citizenObservations: [
    {
      id: 'obs-sana-01',
      author: 'Vecino A (simulado)',
      date: '2026-12-07T13:15:00-05:00',
      text: 'La calle principal estuvo anegada durante la tarde. El agua bajó hacia el mediodía siguiente.',
      isSimulated: true,
    },
    {
      id: 'obs-sana-02',
      author: 'Vecino B (simulado)',
      date: '2026-12-08T09:00:00-05:00',
      text: 'Algunos caminos de acceso a la zona agrícola quedaron intransitables por acumulación de barro.',
      isSimulated: true,
    },
  ],
  relatedIncidentIds: [],
  history: [
    {
      date: '2026-12-07T11:30:00-05:00',
      event: 'COEN-INDECI emite reporte preliminar n.º 1222.',
    },
    {
      date: '2026-12-07T14:00:00-05:00',
      event: 'Incidente publicado en Trama a partir del reporte oficial.',
    },
    {
      date: '2026-12-08T09:00:00-05:00',
      event: 'Se añaden dos observaciones ciudadanas simuladas.',
    },
    {
      date: '2026-12-11T08:00:00-05:00',
      event: 'Última consulta a la fuente oficial. Sin actualización de estado.',
    },
  ],
};

// ─── Incidente 2: Pimentel — aviso preventivo simulado ───────────────────────
const PIMENTEL: Incident = {
  id: 'pimentel-2026-12-10',
  slug: 'pimentel-2026-12-10',
  category: 'aviso',
  title: 'Aviso preventivo de oleaje — Pimentel',
  district: 'Pimentel',
  province: 'Chiclayo',
  departamento: 'Lambayeque',
  lat: -6.8367,
  lng: -79.9344,
  locationLabel: 'Distrito de Pimentel, provincia de Chiclayo, Lambayeque',
  status: 'activo',
  backing: 'sin_corroboracion',
  summary:
    'Aviso preventivo simulado de oleaje anómalo en la costa de Pimentel. Generado como ejemplo de aviso para la demo de Trama.',
  whatIsHappening:
    'Este es un aviso preventivo de ejemplo. No corresponde a un evento registrado por una fuente oficial. Se incluye para demostrar la separación entre emergencias ocurridas y avisos preventivos.',
  eventDate: '2026-12-10T09:00:00-05:00',
  publishedAt: '2026-12-10T10:00:00-05:00',
  retrievedAt: '2026-12-11T08:00:00-05:00',
  sources: [],
  citizenObservations: [],
  relatedIncidentIds: [],
  history: [
    {
      date: '2026-12-10T10:00:00-05:00',
      event: 'Aviso preventivo simulado añadido a Trama como ejemplo.',
    },
  ],
};

// ─── Incidente 3: Jayanca — aporte pendiente simulado ────────────────────────
const JAYANCA: Incident = {
  id: 'jayanca-2026-12-09',
  slug: 'jayanca-2026-12-09',
  category: 'pendiente',
  title: 'Aporte ciudadano pendiente — Jayanca',
  district: 'Jayanca',
  province: 'Lambayeque',
  departamento: 'Lambayeque',
  lat: -6.4047,
  lng: -79.8033,
  locationLabel: 'Distrito de Jayanca, provincia de Lambayeque, Lambayeque',
  status: 'sin_datos',
  backing: 'sin_corroboracion',
  summary:
    'Aporte ciudadano simulado pendiente de análisis. Un vecino reportó acumulación de agua en la carretera de acceso a Jayanca. Sin corroboración oficial.',
  whatIsHappening:
    'Aporte simulado. No hay fuente oficial que corrobore este reporte. Se mantiene como pendiente hasta que se reciba evidencia adicional o respaldo oficial.',
  eventDate: '2026-12-09T16:00:00-05:00',
  publishedAt: '2026-12-09T18:00:00-05:00',
  retrievedAt: '2026-12-11T08:00:00-05:00',
  sources: [],
  citizenObservations: [
    {
      id: 'obs-jayanca-01',
      author: 'Vecino C (simulado)',
      date: '2026-12-09T16:00:00-05:00',
      text: 'Agua acumulada en la carretera de acceso norte. Vehículos pequeños no podían pasar.',
      isSimulated: true,
    },
  ],
  relatedIncidentIds: [],
  history: [
    {
      date: '2026-12-09T18:00:00-05:00',
      event: 'Aporte ciudadano simulado recibido. Estado: pendiente de análisis.',
    },
  ],
};

// ─── Exportaciones ────────────────────────────────────────────────────────────

export const ALL_INCIDENTS: Incident[] = [SANA, PIMENTEL, JAYANCA];

export function getIncidentById(id: string): Incident | undefined {
  return ALL_INCIDENTS.find((i) => i.id === id || i.slug === id);
}

export function getIncidentsByCategory(category: IncidentCategory): Incident[] {
  return ALL_INCIDENTS.filter((i) => i.category === category);
}

/** Punto de extensión: en producción reemplazar por fetch a /api/incidents */
export async function fetchIncidents(): Promise<Incident[]> {
  return Promise.resolve(ALL_INCIDENTS);
}

/** Punto de extensión: en producción reemplazar por fetch a /api/incidents/:id */
export async function fetchIncidentById(id: string): Promise<Incident | undefined> {
  return Promise.resolve(getIncidentById(id));
}

export function formatDate(iso?: string | null): string {
  if (!iso || Number.isNaN(Date.parse(iso))) return 'No informada';
  return new Date(iso).toLocaleDateString('es-PE', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'America/Lima',
  });
}

export function formatDateTime(iso?: string | null): string {
  if (!iso || Number.isNaN(Date.parse(iso))) return 'No informada';
  return new Date(iso).toLocaleString('es-PE', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Lima',
  });
}

export const CATEGORY_LABEL: Record<IncidentCategory, string> = {
  emergencia: 'Emergencia',
  aviso: 'Aviso preventivo',
  pendiente: 'Aporte pendiente',
};

export const STATUS_LABEL: Record<IncidentStatus, string> = {
  activo: 'Activo',
  en_descenso: 'En descenso',
  probablemente_resuelto: 'Probablemente resuelto',
  resuelto: 'Resuelto',
  sin_datos: 'Estado actual sin datos',
};

export const BACKING_LABEL: Record<BackingLevel, string> = {
  registro_oficial: 'Registro oficial',
  multiples_fuentes: 'Múltiples fuentes',
  corroboracion_ciudadana: 'Corroboración ciudadana',
  sin_corroboracion: 'Sin corroboración suficiente',
};

export const CATEGORY_COLOR: Record<IncidentCategory, string> = {
  emergencia: '#dc2626',   // rojo
  aviso: '#d97706',        // ámbar
  pendiente: '#6b7280',    // gris
};

export const CATEGORY_BG: Record<IncidentCategory, string> = {
  emergencia: 'bg-red-100 text-red-800 border-red-200',
  aviso: 'bg-amber-100 text-amber-800 border-amber-200',
  pendiente: 'bg-gray-100 text-gray-700 border-gray-200',
};

export const STATUS_COLOR: Record<IncidentStatus, string> = {
  activo: 'bg-red-100 text-red-700',
  en_descenso: 'bg-yellow-100 text-yellow-700',
  probablemente_resuelto: 'bg-green-100 text-green-700',
  resuelto: 'bg-emerald-100 text-emerald-700',
  sin_datos: 'bg-gray-100 text-gray-500',
};
