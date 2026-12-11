/**
 * testSinpad.ts
 * Hace UNA consulta pequeña a SINPAD (Lambayeque, máx. 3 registros) y registra
 * el resultado: código HTTP, tiempo, campos y registros. La respuesta se valida
 * tipo por tipo (lambda/utils/sinpad.ts); no hay casts a ciegas.
 *
 * Uso:   npx tsx scripts/testSinpad.ts
 * Salida: imprime el resultado y lo guarda en examples/sinpad-probe-local.json
 *
 * Esta prueba corre desde el equipo local. Para comprobar acceso DESDE AWS se
 * usa la Lambda trama-probeSinpad (ver lib/alertanino-stack.ts); el Scheduler
 * que la invoca queda creado pero DESACTIVADO.
 */
import { writeFileSync, mkdirSync } from 'fs';
import * as path from 'path';
import { probeSinpad } from '../lambda/utils/sinpad';

async function main() {
  const r = await probeSinpad();
  console.log(`URL        : ${r.url}`);
  console.log(`Inicio     : ${r.startedAt}`);
  console.log(`HTTP       : ${r.httpStatus ?? 'sin respuesta'}`);
  console.log(`Tiempo     : ${r.elapsedMs} ms`);
  console.log(`Resultado  : ${r.outcome} · ${r.message}`);
  if (r.recordCount !== null) console.log(`Registros  : ${r.recordCount}`);
  if (r.fieldNames.length) console.log(`Campos     : ${r.fieldNames.join(', ')}`);

  if (r.outcome !== 'ok') {
    console.log('\nLa fuente no respondió como se esperaba.');
    console.log('→ Se mantiene la copia archivada (scripts/loadSanaIncident.ts, reporte COEN n.º 1222).');
  }

  const out = path.join(__dirname, '..', 'examples');
  mkdirSync(out, { recursive: true });
  writeFileSync(path.join(out, 'sinpad-probe-local.json'), JSON.stringify({ origin: 'equipo local (no AWS)', ...r }, null, 2) + '\n');
}

main().catch(e => {
  console.error('testSinpad falló:', e instanceof Error ? e.message : e);
  process.exit(1);
});
