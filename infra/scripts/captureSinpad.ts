/**
 * captureSinpad.ts — guarda respuestas reales de SINPAD sin modificar.
 *
 * Uso: npx tsx scripts/captureSinpad.ts
 * Salida: examples/sinpad-real/
 *   <nombre>.raw.json      cuerpo de la respuesta, byte a byte
 *   <nombre>.capture.json  fecha de captura, URL y nota
 *
 * Consultas (todas pequeñas):
 *   1. metadatos de la capa
 *   2. ventana acordada: Lambayeque, 90 días, tipos acordados (límite 5)
 *   3. los 5 registros más recientes de esos tipos en Lambayeque, sin ventana
 *      (muestra de formato real si la ventana viene vacía)
 *   4. registros de Saña/Zaña (para el UBIGEO y la provincia según SINPAD)
 */
import { mkdirSync, writeFileSync } from 'fs';
import * as path from 'path';
import { SINPAD_LAYER, SINPAD_FENOMENOS, TERRITORY, windowDays } from '../lambda/ingest/config';
import { ingestQueryUrl } from '../lambda/ingest/sinpadSource';

const OUT = path.join(__dirname, '..', 'examples', 'sinpad-real');

async function capture(name: string, url: string, note: string) {
  const capturedAt = new Date().toISOString();
  const t0 = Date.now();
  const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(30_000) });
  const body = await res.text();
  writeFileSync(path.join(OUT, `${name}.raw.json`), body);
  let count: number | null = null;
  try { const j = JSON.parse(body); count = Array.isArray(j.features) ? j.features.length : null; } catch { /* se guarda igual */ }
  writeFileSync(path.join(OUT, `${name}.capture.json`), JSON.stringify({
    capturedAt, url, httpStatus: res.status, elapsedMs: Date.now() - t0, bytes: body.length, features: count,
    origin: 'equipo local (no AWS)', note,
  }, null, 2) + '\n');
  console.log(`${name}: HTTP ${res.status} · ${body.length} bytes · features=${count ?? '—'}`);
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const days = windowDays();
  const fen = Object.keys(SINPAD_FENOMENOS).map((f) => `'${f}'`).join(',');
  const q = (where: string, extra: Record<string, string>) =>
    `${SINPAD_LAYER}/query?${new URLSearchParams({ where, f: 'json', ...extra }).toString()}`;

  await capture('01-metadatos-capa', `${SINPAD_LAYER}?f=json`,
    'Metadatos de la capa EMERGENCIAS_SINPAD: campos, tipos y valores de FENOMENO.');
  await capture(`02-ventana-${days}-dias`, ingestQueryUrl(days, new Date(), 5),
    `Consulta acordada: ${TERRITORY.sinpadValue}, últimos ${days} días, tipos acordados, máximo 5.`);
  await capture('03-recientes-fuera-de-ventana',
    q(`DEPARTAMENTO='${TERRITORY.sinpadValue}' AND FENOMENO IN (${fen})`,
      { outFields: '*', returnGeometry: 'true', outSR: '4326', orderByFields: 'FECHA DESC', resultRecordCount: '5' }),
    'Los 5 registros más recientes de los tipos acordados en Lambayeque, sin ventana de fechas. ' +
    'Son anteriores a la ventana de 90 días: muestra real del formato, no se publican como actuales.');
  await capture('04-sana-referencia',
    q(`DEPARTAMENTO='${TERRITORY.sinpadValue}' AND DISTRITO IN ('SAÑA','ZAÑA')`,
      { outFields: 'IDE_SINPAD,FECHA,COD_UBIGEO,PROVINCIA,DISTRITO,FENOMENO,NUM_POSX,NUM_POSY', returnGeometry: 'false', orderByFields: 'FECHA DESC', resultRecordCount: '5' }),
    'Registros del distrito de Saña/Zaña para obtener UBIGEO y provincia según SINPAD.');
}

main().catch((e) => {
  console.error('captureSinpad falló:', e instanceof Error ? e.message : e);
  process.exit(1);
});
