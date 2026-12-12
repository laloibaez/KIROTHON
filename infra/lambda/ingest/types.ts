/**
 * Tipos de la ingesta de fuentes oficiales (plan §8 y §10).
 *
 * SourceRecord = un registro de una fuente, con el ORIGINAL tal como llegó (`original`) y la
 * versión NORMALIZADA aparte (`normalized`). Clave estable: `sourceKey` = fuente + ID original.
 * Reconstruido a partir del uso en ingest.ts, buildIncidents.ts, correlate.ts y coenSana.ts.
 */
import type { HazardType } from './config';

export type SourceId = 'sinpad' | 'coen';

/** oficial = consulta a la fuente; archivado = copia fechada usada porque la fuente no respondió;
 *  historico = oficial fuera de la ventana; demo = demostración. */
export type Procedencia = 'oficial' | 'archivado' | 'historico' | 'demo';

/** Plan §8.3: solo «emergencia_registrada» cuenta como emergencia ocurrida. */
export type RecordClass = 'emergencia_registrada' | 'aviso_preventivo' | 'peligro';

export interface PointGeometry { type: 'Point'; coordinates: [number, number] }

export interface NormalizedLocation {
  departamento: string;
  provincia: string | null;
  distrito: string | null;
  ubigeo: string | null;
  /** Geometría de la fuente; null si la fuente no da coordenadas. */
  originalGeometry: PointGeometry | null;
  /** Punto para dibujar. Si no es la geometría original, `precision` explica su método. */
  displayPoint: PointGeometry | null;
  scope: 'punto' | 'distrito';
  precision: string;
}

export interface NormalizedRecord {
  recordClass: RecordClass;
  hazard: HazardType;
  hazardOriginal: string;
  title?: string;
  /** ISO con offset de Lima (-05:00). */
  eventDate: string;
  dateNote?: string;
  location: NormalizedLocation;
  statusOriginal: string | null;
  /** Afirmaciones literales de la fuente, en orden. */
  statements: string[];
}

export interface SourceRecord {
  sourceKey: string;
  source: SourceId;
  institution: string;
  originalId: string;
  originalUrl: string;
  procedencia: Procedencia;
  archivedAt?: string;
  original: unknown;
  normalized: NormalizedRecord;
  retrievedAt: string;
  firstSeenAt?: string;
}

/** Registro de cada ejecución por fuente (`sourceKey` = run#<fuente>). */
export interface SourceRun {
  sourceKey: string;
  source: SourceId;
  lastAttemptAt: string;
  lastAttemptOutcome: 'ok' | 'empty' | 'error';
  lastAttemptMessage: string;
  lastSuccessAt: string | null;
  recordsSeen: number;
}

/** Fuente pública de un incidente consolidado. */
export interface IncidentSource {
  id: string;
  institution: string;
  title: string;
  url: string;
  originalId: string;
  date: string;
  publishedAt?: string;
  retrievedAt: string;
  lastSuccessAt: string | null;
  description: string;
  recordType: Procedencia;
  isSimulated: boolean;
}
