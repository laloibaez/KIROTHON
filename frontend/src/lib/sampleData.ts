/**
 * Puntos de ayuda de EJEMPLO. No hay todavía una fuente oficial de albergues
 * conectada; la interfaz los marca siempre con la etiqueta "Ejemplo".
 */
export interface HelpPoint {
  id: string;
  name: string;
  kind: 'shelter' | 'health';
  latitude: number;
  longitude: number;
  note: string;
  sample: true;
}

export const SAMPLE_HELP_POINTS: HelpPoint[] = [
  { id: 'hp-1', name: 'Albergue de ejemplo A', kind: 'shelter', latitude: -6.7731, longitude: -79.8402, note: 'Dato de ejemplo. Confirma antes de ir.', sample: true },
  { id: 'hp-2', name: 'Centro de salud de ejemplo B', kind: 'health', latitude: -6.7790, longitude: -79.8350, note: 'Dato de ejemplo. Confirma antes de ir.', sample: true },
  { id: 'hp-3', name: 'Albergue de ejemplo C', kind: 'shelter', latitude: -6.7680, longitude: -79.8480, note: 'Dato de ejemplo. Confirma antes de ir.', sample: true },
];
