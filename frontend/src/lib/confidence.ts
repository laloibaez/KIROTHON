import { AuthorityReport, IncidentDetail } from '../types';

/**
 * Confianza del sistema (0-100). Fórmulas documentadas.
 * total = round( puntos obtenidos / suma de máximos de los factores DISPONIBLES × 100 )
 * Un factor "no disponible" no suma ni resta: se excluye.
 *
 * INCIDENTE
 *   Fuente oficial        40   al menos una fuente no simulada = 40 · ninguna = 0
 *   Corroboración vecinal 30   aportes NO simulados: 0→0 · 1→10 · 2→20 · 3+→30
 *                              (las observaciones "Ejemplo" no cuentan)
 *   Actualidad            30   última consulta ≤24 h = 30 · ≤72 h = 15 · más = 0
 *                              sin fecha de consulta = no disponible
 *
 * REPORTE (panel de autoridades)
 *   Evaluación            40   IA = 40 · reglas = 20 · sin evaluar = no disponible
 *   Foto                  30   sin alertas = 30 · por verificar = 15 · sospechosa = 5
 *                              rechazada = 0 · sin foto = 10
 *   Comunidad              —   no disponible (aún no hay confirmaciones en el servidor)
 */
export interface Factor { key: string; label: string; points: number | null; max: number; note?: string }
export interface Confidence { total: number | null; factors: Factor[] }

function total(factors: Factor[]): number | null {
  const usable = factors.filter(f => f.points !== null && f.max > 0);
  const max = usable.reduce((s, f) => s + f.max, 0);
  return max === 0 ? null : Math.round((usable.reduce((s, f) => s + (f.points as number), 0) / max) * 100);
}

export function incidentConfidence(i: IncidentDetail, now = Date.now()): Confidence {
  const official = i.sources.some(s => !s.isSimulated);
  const real = i.citizenObservations.filter(o => !o.isSimulated).length;
  const simulated = i.citizenObservations.length - real;
  const t = i.retrievedAt ? new Date(i.retrievedAt).getTime() : NaN;
  const hours = Number.isNaN(t) ? null : (now - t) / 3600000;
  const factors: Factor[] = [
    { key: 'official', label: 'Fuente oficial', max: 40, points: official ? 40 : 0 },
    { key: 'citizen', label: 'Corroboración vecinal', max: 30, points: Math.min(real, 3) * 10,
      note: simulated ? `${simulated} observación(es) de ejemplo no cuentan` : undefined },
    { key: 'fresh', label: 'Actualidad de la consulta', max: 30,
      points: hours === null ? null : hours <= 24 ? 30 : hours <= 72 ? 15 : 0 },
  ];
  return { total: total(factors), factors };
}

const PHOTO_POINTS = { sin_alertas: 30, por_verificar: 15, sospechosa: 5, rechazada: 0 } as const;

export function reportConfidence(r: AuthorityReport): Confidence {
  const factors: Factor[] = [
    { key: 'eval', label: 'Evaluación automática', max: 40, points: r.classifiedBy === 'ai' ? 40 : r.classifiedBy === 'rules' ? 20 : r.type ? 20 : null },
    { key: 'photo', label: 'Foto', max: 30, points: r.photoCheck ? PHOTO_POINTS[r.photoCheck.status] : r.photoKey ? 15 : 10 },
    { key: 'community', label: 'Comunidad', max: 0, points: null },
  ];
  return { total: total(factors), factors };
}

export function evaluationLabel(by: AuthorityReport['classifiedBy'], hasType: boolean): string {
  if (by === 'manual') return 'Tipo y urgencia asignados por el personal';
  if (by === 'rules') return 'Evaluación automática por reglas';
  if (by === 'ai') return 'Evaluación automática con IA';
  return hasType ? 'Evaluación automática' : 'Aún sin evaluar';
}
