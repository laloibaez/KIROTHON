/** Sondeo SENAMHI: aviso N.º 506 y estaciones. Solo lectura, pocas consultas. */
import { capture, htmlText } from './lib';

async function show(name: string, url: string, grep: RegExp, max = 25) {
  const { cap, body } = await capture(url, `senamhi/probe-${name}.html`, { reuse: false });
  console.log(`== ${name}: HTTP ${cap.httpStatus} ${cap.error ?? ''} · ${cap.bytes} bytes · ${cap.contentType}`);
  if (!body) return '';
  const html = body.toString('utf8');
  const links = [...new Set([...html.matchAll(/(?:href|src|url)\s*[=:]\s*["']([^"']+)["']/gi)].map((m) => m[1]).filter((l) => grep.test(l)))];
  for (const l of links.slice(0, max)) console.log('  link ' + l);
  return html;
}

async function main() {
  const hist = await show('historico', 'https://www.senamhi.gob.pe/?&p=aviso-meteorologico-historico', /aviso|506|detalle/i, 40);
  const t = htmlText(hist);
  const i = t.indexOf('506');
  if (i >= 0) console.log('  texto: ' + t.slice(Math.max(0, i - 200), i + 400).replace(/\s+/g, ' '));
  await show('estaciones', 'https://www.senamhi.gob.pe/main.php?dp=lambayeque&p=estaciones', /estacion|mapa|json|php\?/i, 40);
}
main().catch((e) => { console.error(e); process.exit(1); });
