/** Sondeo de solo lectura: otras formas de listar PDF de INDECI 2026. Imprime y guarda resultados. */
import { capture, writeOut } from './lib';

const MEDIA = 'https://portal.indeci.gob.pe/wp-json/wp/v2/media';
const probes: Array<[string, string]> = [
  ['olmos', `${MEDIA}?search=olmos&per_page=30&after=2026-01-01T00:00:00&_fields=id,date,source_url`],
  ['pimentel', `${MEDIA}?search=pimentel&per_page=30&after=2026-01-01T00:00:00&_fields=id,date,source_url`],
  ['informe-emergencia', `${MEDIA}?search=informe%20de%20emergencia&per_page=30&after=2026-01-01T00:00:00&_fields=id,date,source_url`],
  ['uploads-2026-03', 'https://portal.indeci.gob.pe/wp-content/uploads/2026/03/'],
  ['buscador-informe-lambayeque', 'https://portal.indeci.gob.pe/?s=informe+de+emergencia+lambayeque'],
];

async function main() {
  const out: Record<string, unknown> = {};
  for (const [name, url] of probes) {
    const { cap, body } = await capture(url, `indeci/probe-${name}`, { reuse: false });
    let summary: unknown = null;
    if (body && /json/.test(cap.contentType ?? '')) {
      const arr = JSON.parse(body.toString('utf8')) as Array<{ date: string; source_url: string }>;
      summary = arr.map((a) => `${a.date} ${a.source_url}`);
    } else if (body) {
      const html = body.toString('utf8');
      summary = [...new Set([...html.matchAll(/href="([^"]+\.pdf)"/gi)].map((m) => m[1]))].slice(0, 40);
    }
    out[name] = { httpStatus: cap.httpStatus, error: cap.error, contentType: cap.contentType, capturedAt: cap.capturedAt, found: summary };
    console.log(`== ${name}: HTTP ${cap.httpStatus} ${cap.error ?? ''}`);
    if (Array.isArray(summary)) for (const s of summary) console.log('  ' + s);
  }
  writeOut('indeci-probes.json', out);
}
main().catch((e) => { console.error(e); process.exit(1); });
