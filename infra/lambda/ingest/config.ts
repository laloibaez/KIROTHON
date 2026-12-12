/**
 * Configuración de la ingesta de fuentes oficiales (territorio, tipos y ventana).
 * Decisiones del equipo: Lambayeque · inundación, lluvias, huaico, derrumbe, desborde ·
 * antigüedad 90 días · ejecución manual (sin Scheduler).
 */

export const TERRITORY = { departamento: 'Lambayeque', sinpadValue: 'LAMBAYEQUE' } as const;

/** Ventana de antigüedad. TRAMA_SINPAD_DAYS permite ampliarla para pruebas locales. */
export function windowDays(): number {
  const n = Number(process.env.TRAMA_SINPAD_DAYS ?? 90);
  return Number.isFinite(n) && n > 0 && n <= 20_000 ? Math.floor(n) : 90;
}

export type HazardType = 'inundacion' | 'lluvias' | 'huaico' | 'derrumbe' | 'desborde';

export const HAZARD_LABEL: Record<HazardType, string> = {
  inundacion: 'Inundación',
  lluvias: 'Lluvias intensas',
  huaico: 'Huaico',
  derrumbe: 'Derrumbe',
  desborde: 'Desborde',
};

/**
 * Valores reales de FENOMENO en la capa EMERGENCIAS_SINPAD (leídos del renderer de la
 * capa el 2026-12-11) agrupados en los cinco tipos acordados. Lo que no está aquí no se
 * ingesta (por ejemplo EROSION FLUVIAL, VIENTOS FUERTES, INCENDIOS).
 */
export const SINPAD_FENOMENOS: Record<string, HazardType> = {
  'INUNDACION': 'inundacion',
  'ANIEGO': 'inundacion',
  'INUNDACIÓN POR DESBORDE DE CANALES': 'desborde',
  'INUNDACIÓN POR DESBORDE DE RIO': 'desborde',
  'INUNDACIÓN POR DESBORDE EN LA RUPTURA DE DIQUES': 'desborde',
  'INUNDACIÓN POR DESBORDE LAGO O LAGUNA': 'desborde',
  'RIADA (CRECIDA DE RIO) (AVENID': 'desborde',
  'LLUVIAS INTENSAS': 'lluvias',
  'PRECIPITACIONES - LLUVIA': 'lluvias',
  'PRECIPITACIONES PLUVIALES (MED': 'lluvias',
  'TEMPORALES (VIENTOS CON LLUVIAS)': 'lluvias',
  'HUAICOS': 'huaico',
  'ALUVIONES': 'huaico',
  'DERRUMBE': 'derrumbe',
  'DERRUMBE CERROS': 'derrumbe',
  'DESLIZAMIENTO': 'derrumbe',
};

export const SINPAD_LAYER =
  'https://geosinpad.indeci.gob.pe/indeci/rest/services/Emergencias/EMERGENCIAS_SINPAD/MapServer/0';

/** Ficha pública de una emergencia en SINPAD (enlace al original por su código). */
export const sinpadRecordUrl = (ideSinpad: string) =>
  `${SINPAD_LAYER}/query?where=${encodeURIComponent(`IDE_SINPAD=${ideSinpad}`)}&outFields=*&f=html`;

/** Enlaces de contexto: no se ingestan ni se cuentan como emergencias. */
export const CONTEXT_LINKS = [
  {
    institution: 'SENAMHI',
    title: 'Avisos meteorológicos vigentes — Lambayeque',
    url: 'https://www.senamhi.gob.pe/main.php?dp=lambayeque&p=aviso-meteorologico-vigente',
    kind: 'aviso_preventivo' as const,
  },
  {
    institution: 'ENFEN',
    title: 'Comunicados oficiales del ENFEN (El Niño costero)',
    url: 'https://www.gob.pe/enfen',
    kind: 'aviso_preventivo' as const,
  },
];

/** Umbrales de correlación del prototipo (ver correlate.ts). */
export const CORRELATION = {
  maxDays: 3,
  maxKm: 10,
} as const;
