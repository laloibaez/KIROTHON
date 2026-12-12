/** Sondeo: ¿la API de medios devuelve PDF anteriores a noviembre? Y descarga directa del informe 1012. */
import { capture } from './lib';

const MEDIA = 'https://portal.indeci.gob.pe/wp-json/wp/v2/media';
const probes: Array<[string, string]> = [
  ['lambayeque-ene-jun', `${MEDIA}?search=lambayeque&per_page=30&after=2026-01-01T00:00:00&before=2026-07-01T00:00:00&_fields=id,date,source_url`],
  ['olmos-ene-jun', `${MEDIA}?search=olmos&per_page=30&before=2026-07-01T00:00:00&after=2026-01-01T00:00:00&_fields=id,date,source_url`],
  ['informe-1012', `${MEDIA}?search=1012&per_page=30&_fields=id,date,source_url`],
  ['slug-1012', `${MEDIA}?slug=informe-de-emergencia-n-o-1012-19abr2026-lluvias-intensas-en-el-distrito-de-olmos-lambayeque-2&_fields=id,date,source_url`],
];

async function main() {
  for (const [name, url] of probes) {
    const { cap, body } = await capture(url, `indeci/probe2-${name}.json`, { reuse: false });
    const arr = body ? (JSON.parse(body.toString('utf8')) as Array<{ date: string; source_url: string }>) : [];
    console.log(`== ${name}: HTTP ${cap.httpStatus} · ${Array.isArray(arr) ? arr.length : '?'} elementos`);
    if (Array.isArray(arr)) for (const a of arr.slice(0, 12)) console.log(`  ${a.date} ${a.source_url}`);
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
