/** Sondeo: una consulta a /public/alerts de la API del mapa de alertas de SUTRAN. */
import { capture } from './lib';

async function main() {
  const url = 'https://api.sigea.sutran.gob.pe/public/alerts';
  const { cap, body } = await capture(url, 'sutran/public-alerts-probe.json', { reuse: false, accept: 'application/json' });
  console.log(`HTTP ${cap.httpStatus} ${cap.bytes}b ${cap.contentType} ${cap.error ?? ''}`);
  if (!body) return;
  const txt = body.toString('utf8');
  let j: unknown;
  try { j = JSON.parse(txt); } catch { console.log(txt.slice(0, 500)); return; }
  const arr = Array.isArray(j) ? j : (j as Record<string, unknown>).data ?? (j as Record<string, unknown>).items ?? (j as Record<string, unknown>).features;
  console.log(`tipo: ${Array.isArray(j) ? 'arreglo' : Object.keys(j as object).join(',')} · elementos: ${Array.isArray(arr) ? arr.length : '?'}`);
  if (Array.isArray(arr)) {
    console.log(JSON.stringify(arr[0], null, 1).slice(0, 2500));
    const lam = arr.filter((x) => /LAMBAYEQUE/i.test(JSON.stringify(x)));
    console.log(`con «Lambayeque»: ${lam.length}`);
    for (const x of lam.slice(0, 3)) console.log(JSON.stringify(x).slice(0, 900));
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
