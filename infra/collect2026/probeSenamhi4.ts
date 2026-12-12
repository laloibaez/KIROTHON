/** Sondeo: ¿de dónde lee datos el mapa de estaciones de SENAMHI? */
import { capture } from './lib';

async function main() {
  const js = await capture('https://www.senamhi.gob.pe/mapas/mapa-estaciones-ms/js/mapa-estaciones-ms.js', 'senamhi/mapa-estaciones-ms.js', { reuse: false });
  console.log(`js HTTP ${js.cap.httpStatus} ${js.cap.bytes}b`);
  const src = js.body?.toString('utf8') ?? '';
  for (const u of new Set([...src.matchAll(/["'`]([^"'`\s]*(?:\.php|\.json|api\/|geoserver)[^"'`\s]*)["'`]/g)].map((m) => m[1]))) console.log('  ' + u);
  const page = await capture('https://www.senamhi.gob.pe/main.php?dp=lambayeque&p=estaciones', 'senamhi/estaciones-page.html', { reuse: true });
  const h = page.body?.toString('utf8') ?? '';
  for (const u of new Set([...h.matchAll(/["']([^"'\s]*(?:\.php\?|\.json|PaginaEstaciones|estaciones)[^"'\s]*)["']/gi)].map((m) => m[1]))) console.log('  page ' + u);
}
main().catch((e) => { console.error(e); process.exit(1); });
