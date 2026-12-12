/** Sondeo SENAMHI 2: detalle del aviso 506 y lista de estaciones de Lambayeque. */
import { capture, htmlText } from './lib';

async function main() {
  const tries = [
    'https://www.senamhi.gob.pe/?&p=avisos-detalle-historico&a=2026&b=506&c=022&d=SENA',
    'https://www.senamhi.gob.pe/main.php?p=aviso-meteorologico-detalle&a=2026&b=506&c=022&d=SENA',
    'https://www.senamhi.gob.pe/main.php?dp=lambayeque&p=aviso-meteorologico-detalle&a=2026&b=506&c=022&d=SENA',
  ];
  for (const [k, url] of tries.entries()) {
    const { cap, body } = await capture(url, `senamhi/aviso506-try${k}.html`, { reuse: false });
    const t = body ? htmlText(body.toString('utf8')) : '';
    const i = t.search(/AVISO|Aviso N|N[°º]\s*506|506/);
    console.log(`== try${k} HTTP ${cap.httpStatus} ${cap.bytes}b · ${i >= 0 ? t.slice(i, i + 900).replace(/\s+/g, ' ') : '(sin texto de aviso)'}`);
  }
  const { cap, body } = await capture('https://www.senamhi.gob.pe/mapas/mapa-estaciones/mapadepesta1.php?dp=lambayeque', 'senamhi/estaciones-lambayeque.html', { reuse: false });
  console.log(`== estaciones HTTP ${cap.httpStatus} ${cap.bytes}b`);
  if (body) {
    const h = body.toString('utf8');
    const m = [...h.matchAll(/\{[^{}]*"?(?:nom|cod|estado|ico)"?\s*:[^{}]*\}/g)].slice(0, 6).map((x) => x[0].slice(0, 300));
    for (const x of m) console.log('  ' + x);
    const urls = [...new Set([...h.matchAll(/["']([^"']*(?:dato|tabla|grafico|data)[^"']*\.php[^"']*)["']/gi)].map((x) => x[1]))];
    for (const u of urls.slice(0, 12)) console.log('  url ' + u);
    const names = [...new Set([...h.matchAll(/(LA LECHE|MOTUPE|CHANCAY|ZA[ÑN]A|RACARUMI|PUCHACA|TINAJONES|PUENTE [A-Z ]+)/g)].map((x) => x[1]))];
    console.log('  nombres: ' + names.join(', '));
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
