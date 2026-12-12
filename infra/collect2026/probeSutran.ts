/** Sondeo SUTRAN: ¿el mapa de alertas viales expone datos consultables? */
import { capture } from './lib';

async function main() {
  const base = 'https://alertasviales.sutran.gob.pe/';
  const { cap, body } = await capture(base, 'sutran/alertasviales.html', { reuse: false });
  console.log(`portal HTTP ${cap.httpStatus} ${cap.bytes}b ${cap.contentType} ${cap.error ?? ''}`);
  const html = body?.toString('utf8') ?? '';
  const refs = [...new Set([...html.matchAll(/(?:src|href)="([^"]+\.js[^"]*)"/gi)].map((m) => m[1]))];
  console.log('scripts: ' + refs.join(' '));
  const urls = new Set<string>();
  for (const r of refs.slice(0, 6)) {
    const u = r.startsWith('http') ? r : new URL(r, base).toString();
    const js = await capture(u, `sutran/${encodeURIComponent(r).slice(0, 60)}.js`, { reuse: false });
    const src = js.body?.toString('utf8') ?? '';
    for (const m of src.matchAll(/["'`](https?:\/\/[^"'`\s]+|\/api\/[^"'`\s]+|[^"'`\s]*(?:FeatureServer|MapServer|\.json|\/api\/)[^"'`\s]*)["'`]/g)) urls.add(m[1]);
  }
  for (const m of html.matchAll(/["'](https?:\/\/[^"'\s]*(?:api|FeatureServer|MapServer|json)[^"'\s]*)["']/gi)) urls.add(m[1]);
  for (const u of [...urls].filter((x) => /api|Feature|MapServer|json|incid|alert/i.test(x)).slice(0, 30)) console.log('  ' + u);
}
main().catch((e) => { console.error(e); process.exit(1); });
