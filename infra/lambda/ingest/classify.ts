/**
 * Clasificación de entradas (plan §8.3).
 *   emergencia_registrada → hecho ocurrido documentado (SINPAD, reportes COEN)
 *   aviso_preventivo      → pronóstico o alerta (SENAMHI, comunicados ENFEN)
 *   peligro               → susceptibilidad o peligro potencial (INGEMMET, GEOQUEBRADAS)
 * Solo las emergencias registradas cuentan como emergencias ocurridas.
 */
import type { RecordClass } from './types';

export type EntryKind =
  | 'registro_emergencia'      // SINPAD
  | 'reporte_emergencia'       // COEN: preliminar o complementario
  | 'aviso_meteorologico'      // SENAMHI
  | 'comunicado_oficial_enso'  // ENFEN
  | 'capa_susceptibilidad';    // INGEMMET, MINAM

const MAP: Record<EntryKind, RecordClass> = {
  registro_emergencia: 'emergencia_registrada',
  reporte_emergencia: 'emergencia_registrada',
  aviso_meteorologico: 'aviso_preventivo',
  comunicado_oficial_enso: 'aviso_preventivo',
  capa_susceptibilidad: 'peligro',
};

export function classify(kind: EntryKind): RecordClass {
  return MAP[kind];
}

export function countsAsEmergency(c: RecordClass): boolean {
  return c === 'emergencia_registrada';
}

/** Categoría pública del mapa. Un aviso nunca se publica como «emergencia». */
export function publicCategory(c: RecordClass): 'emergencia' | 'aviso' | 'peligro' {
  return c === 'emergencia_registrada' ? 'emergencia' : c === 'aviso_preventivo' ? 'aviso' : 'peligro';
}
