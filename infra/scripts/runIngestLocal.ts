/**
 * runIngestLocal.ts — ingesta manual con almacén JSON local (sin AWS).
 *
 * Uso:
 *   npx tsx scripts/runIngestLocal.ts               # consulta SINPAD y COEN en vivo
 *   npx tsx scripts/runIngestLocal.ts --with-demo   # además carga 2 incidentes «demo»
 *   TRAMA_SINPAD_DAYS=1200 npx tsx scripts/runIngestLocal.ts   # ventana ampliada (prueba)
 *
 * Almacén: infra/.local-data/trama-store.json (TRAMA_LOCAL_STORE para otra ruta).
 * Respaldo: si una fuente falla se usan las copias con fecha de examples/.
 */
import * as path from 'path';
import { JsonFileStore } from '../lambda/ingest/store';
import { runIngest } from '../lambda/ingest/ingest';
import { fileArchive } from '../lambda/ingest/localArchive';

export const LOCAL_STORE = process.env.TRAMA_LOCAL_STORE ?? path.join(__dirname, '..', '.local-data', 'trama-store.json');

/** Incidentes de demostración: procedencia «demo», ocultos salvo TRAMA_SHOW_DEMO=true. */
const DEMO = [
  {
    incidentId: 'demo-pimentel-aviso', slug: 'demo-pimentel-aviso', category: 'aviso', procedencia: 'demo',
    title: 'Aviso preventivo de oleaje — Pimentel (demo)', district: 'Pimentel', province: 'Chiclayo', departamento: 'Lambayeque',
    lat: -6.8367, lng: -79.9344, scope: 'distrito', precision: 'Ejemplo sin fuente', locationLabel: 'Pimentel, Chiclayo, Lambayeque',
    status: 'activo', backing: 'sin_corroboracion', summary: 'Registro de demostración. No corresponde a un aviso real.',
    whatIsHappening: 'Registro de demostración.', eventDate: '2026-12-10T09:00:00-05:00', publishedAt: '2026-12-10T10:00:00-05:00',
    retrievedAt: '2026-12-10T10:00:00-05:00', sources: [], history: [{ date: '2026-12-10T10:00:00-05:00', event: 'Registro de demostración.' }],
  },
  {
    incidentId: 'demo-jayanca-aporte', slug: 'demo-jayanca-aporte', category: 'pendiente', procedencia: 'demo',
    title: 'Aporte ciudadano pendiente — Jayanca (demo)', district: 'Jayanca', province: 'Lambayeque', departamento: 'Lambayeque',
    lat: -6.4047, lng: -79.8033, scope: 'distrito', precision: 'Ejemplo sin fuente', locationLabel: 'Jayanca, Lambayeque',
    status: 'sin_datos', backing: 'sin_corroboracion', summary: 'Registro de demostración. No corresponde a un aporte real.',
    whatIsHappening: 'Registro de demostración.', eventDate: '2026-12-09T16:00:00-05:00', publishedAt: '2026-12-09T18:00:00-05:00',
    retrievedAt: '2026-12-09T18:00:00-05:00', sources: [], history: [{ date: '2026-12-09T18:00:00-05:00', event: 'Registro de demostración.' }],
  },
];

async function main() {
  const store = new JsonFileStore(LOCAL_STORE);
  const report = await runIngest({ store, archive: fileArchive(path.join(__dirname, '..', 'examples')) });
  if (process.argv.includes('--with-demo')) for (const d of DEMO) await store.upsert('incidents', d);
  console.log(JSON.stringify({ store: LOCAL_STORE, ...report }, null, 2));
}

if (require.main === module) {
  main().catch((e) => { console.error('runIngestLocal falló:', e instanceof Error ? e.message : e); process.exit(1); });
}
