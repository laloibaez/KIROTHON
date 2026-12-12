/**
 * Correlación conservadora (plan §8.5-8.6): se unen solo registros reales compatibles;
 * ante la duda quedan separados.
 *
 * Dos registros son compatibles si TODO se cumple:
 *   1. Ninguno es «demo» y ambos son emergencias registradas (los avisos no se unen).
 *   2. Mismo distrito: mismo UBIGEO, o el mismo nombre si alguno no tiene UBIGEO.
 *   3. Misma familia de peligro: hídrica (lluvias, inundación, desborde) o
 *      geodinámica (huaico, derrumbe).
 *   4. Fechas de evento a ≤ CORRELATION.maxDays días.
 *   5. Si ambos tienen punto propio: distancia ≤ CORRELATION.maxKm km.
 *      Si alguno solo tiene alcance de distrito: misma fecha calendario (≤ 1 día),
 *      porque una coincidencia solo distrital es débil.
 * Un registro se agrega a un grupo solo si es compatible con TODOS sus miembros.
 */
import { CORRELATION, HazardType } from './config';
import type { SourceRecord } from './types';

const FAMILY: Record<HazardType, 'hidrica' | 'geodinamica'> = {
  lluvias: 'hidrica', inundacion: 'hidrica', desborde: 'hidrica', huaico: 'geodinamica', derrumbe: 'geodinamica',
};

const norm = (s: string | null) => (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/Z/g, 'S').trim();

function km(a: [number, number], b: [number, number]): number {
  const R = 6371, rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b[1] - a[1]), dLng = rad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export interface Compatibility { ok: boolean; reasons: string[] }

export function compatible(a: SourceRecord, b: SourceRecord): Compatibility {
  const reasons: string[] = [];
  const na = a.normalized, nb = b.normalized;
  if (a.procedencia === 'demo' || b.procedencia === 'demo') return { ok: false, reasons: ['Un registro es de demostración.'] };
  if (na.recordClass !== 'emergencia_registrada' || nb.recordClass !== 'emergencia_registrada') {
    return { ok: false, reasons: ['Los avisos y peligros no se fusionan con emergencias.'] };
  }

  const la = na.location, lb = nb.location;
  const sameDistrict = la.ubigeo && lb.ubigeo ? la.ubigeo === lb.ubigeo : norm(la.distrito) !== '' && norm(la.distrito) === norm(lb.distrito);
  if (!sameDistrict) return { ok: false, reasons: ['Distinto distrito.'] };
  reasons.push(la.ubigeo && lb.ubigeo ? `Mismo UBIGEO ${la.ubigeo}.` : `Mismo distrito (${la.distrito}).`);

  if (FAMILY[na.hazard] !== FAMILY[nb.hazard]) return { ok: false, reasons: ['Distinta familia de peligro.'] };
  reasons.push(`Peligros compatibles (${na.hazardOriginal} / ${nb.hazardOriginal}).`);

  const days = Math.abs(Date.parse(na.eventDate) - Date.parse(nb.eventDate)) / 86_400_000;
  const districtOnly = la.scope === 'distrito' || lb.scope === 'distrito';
  const maxDays = districtOnly ? 1 : CORRELATION.maxDays;
  if (days > maxDays) {
    return { ok: false, reasons: [`Fechas separadas por ${days.toFixed(1)} días (máximo ${maxDays}${districtOnly ? ', coincidencia solo distrital' : ''}).`] };
  }
  reasons.push(`Fechas a ${days.toFixed(1)} días.`);

  if (!districtOnly && la.originalGeometry && lb.originalGeometry) {
    const d = km(la.originalGeometry.coordinates, lb.originalGeometry.coordinates);
    if (d > CORRELATION.maxKm) return { ok: false, reasons: [`Puntos a ${d.toFixed(1)} km (máximo ${CORRELATION.maxKm}).`] };
    reasons.push(`Puntos a ${d.toFixed(1)} km.`);
  } else if (districtOnly) {
    reasons.push('Coincidencia de distrito y fecha (sin coordenadas propias en al menos un registro).');
  }
  return { ok: true, reasons };
}

export interface Group { members: SourceRecord[]; reasons: string[] }

/** Agrupa de forma determinista (orden por fecha y clave). */
export function correlate(records: SourceRecord[]): Group[] {
  const sorted = [...records]
    .filter((r) => r.normalized.recordClass === 'emergencia_registrada' && r.procedencia !== 'demo')
    .sort((a, b) => a.normalized.eventDate.localeCompare(b.normalized.eventDate) || a.sourceKey.localeCompare(b.sourceKey));
  const groups: Group[] = [];
  for (const r of sorted) {
    let placed = false;
    for (const g of groups) {
      const checks = g.members.map((m) => compatible(m, r));
      if (checks.every((c) => c.ok)) {
        g.members.push(r);
        g.reasons.push(`${r.sourceKey} se vinculó: ${checks[0].reasons.join(' ')}`);
        placed = true;
        break;
      }
    }
    if (!placed) groups.push({ members: [r], reasons: [] });
  }
  return groups;
}
