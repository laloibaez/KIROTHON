/**
 * Referencia por distrito para dibujar registros que solo traen el nombre del distrito.
 * UNA consulta de estadísticas a SINPAD: por cada distrito de Lambayeque, UBIGEO, provincia,
 * número de registros y promedio de NUM_POSX/NUM_POSY de sus registros históricos.
 *
 * El punto resultante es una COORDENADA ESTIMADA (método: promedio de las coordenadas de los
 * registros SINPAD del mismo UBIGEO). No es el lugar del evento.
 *   npx tsx collect2026/districtRef.ts
 */
import { capture, fold, titleCase, writeOut } from './lib';

const LAYER = 'https://geosinpad.indeci.gob.pe/indeci/rest/services/Emergencias/EMERGENCIAS_SINPAD/MapServer/0';

export interface DistrictRef {
  ubigeo: string;
  distrito: string;
  provincia: string;
  key: string;
  n: number;
  lat: number;
  lng: number;
}

async function main() {
  const stats = JSON.stringify([
    { statisticType: 'count', onStatisticField: 'OBJECTID', outStatisticFieldName: 'n' },
    { statisticType: 'avg', onStatisticField: 'NUM_POSX', outStatisticFieldName: 'x' },
    { statisticType: 'avg', onStatisticField: 'NUM_POSY', outStatisticFieldName: 'y' },
  ]);
  const url = `${LAYER}/query?${new URLSearchParams({
    where: "DEPARTAMENTO='LAMBAYEQUE' AND NUM_POSX IS NOT NULL AND NUM_POSY IS NOT NULL",
    groupByFieldsForStatistics: 'COD_UBIGEO,DISTRITO,PROVINCIA',
    outStatistics: stats,
    f: 'json',
  }).toString()}`;
  const { cap, body } = await capture(url, 'sinpad/distritos-lambayeque.json', { reuse: false, accept: 'application/json' });
  if (!body) { writeOut('district-ref.json', { capture: cap, items: [] }); console.log(`SINPAD sin respuesta: ${cap.error}`); return; }
  const j = JSON.parse(body.toString('utf8')) as { features?: Array<{ attributes: Record<string, string | number> }> };
  const items: DistrictRef[] = (j.features ?? []).map(({ attributes: a }) => ({
    ubigeo: String(a.COD_UBIGEO), distrito: titleCase(String(a.DISTRITO)), provincia: titleCase(String(a.PROVINCIA)),
    key: fold(String(a.DISTRITO)), n: Number(a.N ?? a.n), lng: Math.round(Number(a.X ?? a.x) * 1e4) / 1e4, lat: Math.round(Number(a.Y ?? a.y) * 1e4) / 1e4,
  })).filter((d) => Number.isFinite(d.lat) && Number.isFinite(d.lng) && d.n > 0);
  writeOut('district-ref.json', {
    method: 'Promedio de NUM_POSX/NUM_POSY de los registros SINPAD del mismo distrito (consulta de estadísticas, 2003-2024). Coordenada estimada, no es el lugar del evento.',
    capture: { url: cap.url, capturedAt: cap.capturedAt, httpStatus: cap.httpStatus, sha256: cap.sha256 },
    items,
  });
  console.log(`${items.length} distritos con referencia`);
}
if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
