import { IncidentCategory, PublicReport } from '../types';

export const CLOSED_STATUSES = ['cerrado_en_fuente', 'resuelto'];
export const isClosed = (status?: string) => CLOSED_STATUSES.includes(status ?? '');

export type Priority = 'high' | 'amber' | 'neutral';

export const PRIORITY_LABEL: Record<Priority, string> = {
  high: 'Prioritario',
  amber: 'Por corroborar',
  neutral: 'Sin novedad',
};

export const PRIORITY_SYMBOL: Record<Priority, string> = { high: '!', amber: '…', neutral: '?' };

/** Incidentes: emergencia abierta → alta; aviso preventivo → por corroborar; pendiente o expediente cerrado → sin novedad. */
export function incidentPriority(i: { category?: IncidentCategory; status?: string }): Priority {
  if (isClosed(i.status)) return 'neutral';
  const c = i.category;
  if (c === 'emergencia') return 'high';
  if (c === 'aviso') return 'amber';
  return 'neutral';
}

/** Reportes ciudadanos: urgencia 4-5 → alta; 3 → por corroborar; 1-2 o sin evaluar → sin novedad. */
export function reportPriority(r: Pick<PublicReport, 'urgency'>): Priority {
  if (!r.urgency || r.urgency <= 2) return 'neutral';
  if (r.urgency === 3) return 'amber';
  return 'high';
}

export function timeAgo(iso?: string | null): string {
  if (!iso) return 'sin fecha';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return 'sin fecha';
  const mins = Math.floor((Date.now() - t) / 60000);
  if (mins < 1) return 'hace un momento';
  if (mins < 60) return `hace ${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `hace ${hrs} h`;
  const days = Math.floor(hrs / 24);
  if (days <= 30) return `hace ${days} d`;
  return new Date(t).toLocaleDateString('es-PE', { timeZone: 'America/Lima', day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return 'sin fecha';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'sin fecha';
  return d.toLocaleString('es-PE', { timeZone: 'America/Lima', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function distanceMeters(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(bLat - aLat);
  const dLng = rad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
