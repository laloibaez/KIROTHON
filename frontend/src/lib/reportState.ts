import type { PublicReport } from '../types';

/**
 * Estado público de un reporte vecinal:
 *  · pendiente de confirmar: recién enviado o evaluado por reglas; ninguna autoridad lo marcó como atendido.
 *  · confirmado: una autoridad lo marcó «Atendido». Cambia solo en el mapa en cuanto se guarda.
 * Los «Resueltos» salen del mapa y los «Descartados» nunca llegan al público.
 */
export type ReportState = 'pending' | 'confirmed';

export const reportState = (r: Pick<PublicReport, 'status'>): ReportState => (r.status === 'attended' ? 'confirmed' : 'pending');
export const isOnMap = (r: Pick<PublicReport, 'status'>) => r.status !== 'resolved' && r.status !== 'discarded';

export const STATE_LABEL: Record<ReportState, string> = { pending: 'Pendiente de confirmar', confirmed: 'Confirmado por las autoridades' };
export const STATE_SHORT: Record<ReportState, string> = { pending: 'Pendiente de confirmar', confirmed: 'Confirmado' };
