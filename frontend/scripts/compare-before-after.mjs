/**
 * Compara una versión anterior (rama/commit) con el árbol actual y avisa si falta algo:
 *  - textos visibles, aria-label, placeholder y title de las vistas con mapa;
 *  - props que cada vista le pasaba a <MapView> (capas, selección, edición);
 *  - claves de datos (campos de incidente, alerta y reporte) que la vista leía.
 * Uso: node scripts/compare-before-after.mjs [referencia=main]
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const ref = process.argv[2] ?? 'main';
const VIEWS = ['src/pages/MapPage.tsx', 'src/pages/Monitor.tsx', 'src/authority/AuthorityApp.tsx', 'src/pages/AdminLive.tsx', 'src/pages/Admin.tsx', 'src/components/MapView.tsx'];

const walk = (d) => readdirSync(d).flatMap((f) => { const p = path.join(d, f); return statSync(p).isDirectory() ? walk(p) : /\.(tsx?|css)$/.test(f) ? [p] : []; });
const NEW_ALL = walk('src').map((f) => readFileSync(f, 'utf8')).join('\n');
const old = (f) => execFileSync('git', ['show', `${ref}:frontend/${f}`], { encoding: 'utf8', maxBuffer: 1 << 26 });

const texts = (src) => {
  const out = new Set();
  for (const m of src.matchAll(/>\s*([^<>{}=;()]{4,}?)\s*</g)) { const t = m[1].replace(/\s+/g, ' ').trim(); if (/[A-Za-zÁÉÍÓÚáéíóúñ]{3}/.test(t) && !/^[\s\W\d]+$/.test(t)) out.add(t); }
  for (const m of src.matchAll(/(?:aria-label|placeholder|title|label|alt)="([^"{}]{4,})"/g)) out.add(m[1]);
  for (const m of src.matchAll(/'([A-ZÁÉÍÓÚ][^'\n]{6,60})'/g)) out.add(m[1]);
  return out;
};
const mapViewProps = (src) => [...src.matchAll(/<MapView\b([\s\S]*?)\/>/g)].flatMap((m) => [...m[1].matchAll(/\b([a-zA-Z]+)=\{/g)].map((x) => x[1]));
const fields = (src) => new Set([...src.matchAll(/\b(?:i|a|r|inc|sel|selected|selAlert|selectedReport|item)\.([a-zA-Z]{3,})\b/g)].map((m) => m[1]));

let missing = 0;
for (const f of VIEWS) {
  let before; try { before = old(f); } catch { console.log(`(nuevo) ${f}`); continue; }
  const now = readFileSync(f, 'utf8');
  const lost = [...texts(before)].filter((t) => !NEW_ALL.includes(t));
  const lostProps = [...new Set(mapViewProps(before))].filter((p) => !mapViewProps(now).includes(p) && now.includes('<MapView'));
  const lostFields = [...fields(before)].filter((k) => !NEW_ALL.includes(`.${k}`));
  console.log(`\n${f}\n  textos antes: ${texts(before).size} · faltan: ${lost.length}\n  props de MapView que ya no pasa: ${lostProps.join(', ') || 'ninguna'}\n  campos de datos sin uso: ${lostFields.join(', ') || 'ninguno'}`);
  for (const t of lost) console.log(`    - "${t}"`);
  missing += lost.length + lostProps.length + lostFields.length;
}
console.log(`\nTotal de faltantes: ${missing}`);
process.exit(missing ? 1 : 0);
