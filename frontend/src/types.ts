export type ReportStatus = 'new' | 'classified' | 'attended' | 'resolved';
export type ReportType = 'inundacion' | 'puente_dañado' | 'persona_en_riesgo' | 'corte_vial' | 'otro';

export interface Report {
  reportId: string;
  createdAt: string;
  updatedAt: string;
  description: string;
  latitude: number;
  longitude: number;
  photoKey?: string;
  status: ReportStatus;
  type?: ReportType;
  urgency?: number;
  summary?: string;
}

export const URGENCY_COLORS: Record<number, string> = {
  1: '#22c55e',
  2: '#86efac',
  3: '#facc15',
  4: '#f97316',
  5: '#ef4444',
};

export const URGENCY_LABELS: Record<number, string> = {
  1: 'Informativo',
  2: 'Leve',
  3: 'Moderado',
  4: 'Crítico',
  5: 'Emergencia',
};

export const TYPE_LABELS: Record<ReportType, string> = {
  inundacion: '🌊 Inundación',
  puente_dañado: '🌉 Puente dañado',
  persona_en_riesgo: '🆘 Persona en riesgo',
  corte_vial: '🚧 Corte vial',
  otro: '📍 Otro',
};
