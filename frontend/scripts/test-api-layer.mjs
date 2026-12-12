/**
 * Prueba de la capa de lectura (incidentsApi.ts) contra scripts/mock-api.mjs.
 * Uso: node scripts/test-api-layer.mjs   (con mock-api en el puerto 4010)
 */
import { build } from 'esbuild';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';

const out = path.resolve('node_modules/.cache/incidentsApi.test.mjs');
await build({
  entryPoints: ['src/data/incidentsApi.ts'],
  bundle: true, format: 'esm', platform: 'node', outfile: out,
  define: { 'import.meta.env.VITE_API_URL': '"http://localhost:4010"' },
  external: ['react'],
  logLevel: 'error',
});
const api = await import(pathToFileURL(out).href);
const BASE = 'http://localhost:4010';
let n = 0;
const ok = (name) => console.log(`  ✔ ${++n}. ${name}`);

// 1. Lista: sigue nextToken (mock pagina de a 2) y devuelve los 3
const list = await api.loadIncidentList({}, BASE);
assert.equal(list.ok, true);
assert.equal(list.items.length, 3);
ok('lista paginada (nextToken) devuelve 3 resúmenes');

// 2. Conversión incidentId → id
const ids = list.items.map((i) => i.id);
assert.ok(ids.includes('pucusana-test-2026-12-10'));
assert.ok(list.items.every((i) => typeof i.id === 'string' && i.id.length > 0));
ok('incidentId de la API se convierte en id (incluye ID ausente de demoData)');

// 3. Resumen ≠ ficha
const summary = list.items.find((i) => i.id === 'sana-2026-12-07');
assert.deepEqual(summary.sources, []);
const det = await api.loadIncident('sana-2026-12-07', BASE);
assert.equal(det.status, 'found');
assert.equal(det.incident.id, summary.id);
assert.equal(det.incident.sources.length, 1);
assert.equal(det.incident.citizenObservations[0].isSimulated, true);
ok('el resumen no trae fuentes; la ficha sí, con el mismo id y respaldo');
assert.equal(det.incident.backing, summary.backing);

// 4. ID ausente de demoData abre la ficha por API
const t = await api.loadIncident('pucusana-test-2026-12-10', BASE);
assert.equal(t.status, 'found');
assert.equal(t.source, 'api');
assert.equal(t.incident.title, 'Aviso de prueba — Monsefú');
ok('la ficha del ID ausente de demoData carga desde la API');

// 5. 404
const nf = await api.loadIncident('no-existe', BASE);
assert.deepEqual(nf, { status: 'notFound', source: 'api' });
ok('404 se distingue como notFound');

// 6. Filtros dept / category
const piura = await api.loadIncidentList({ dept: 'Piura' }, BASE);
assert.equal(piura.ok, true);
assert.equal(piura.items.length, 0);
const av = await api.loadIncidentList({ category: 'aviso' }, BASE);
assert.equal(av.items.length, 1);
ok('dept sin registros → lista vacía (zona sin cobertura); category filtra');

// 7. Error de red: no se sustituye por demo
const net = await api.loadIncidentList({}, 'http://localhost:1');
assert.equal(net.ok, false);
assert.equal(net.error, 'NETWORK');
const netD = await api.loadIncident('sana-2026-12-07', 'http://localhost:1');
assert.equal(netD.status, 'error');
ok('red caída → error NETWORK (sin datos demo de reemplazo)');

console.log(`\n${n} comprobaciones correctas`);
