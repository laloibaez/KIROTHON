/**
 * Todas las capturas de revisión (390 px y 1440 px) contra `vite preview` (4173) + mock-trama (4011).
 * Uso: node scripts/shots-all.mjs <carpeta> [prefijo]
 * Revisa también desbordes horizontales y errores de consola; sale con código 1 si encuentra alguno.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const dir = process.argv[2] ?? '../docs/capturas';
const prefix = process.argv[3] ?? 'despues';
const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4173';
const token = (() => { try { return readFileSync(path.join(tmpdir(), 'trama-test-token.txt'), 'utf8').trim(); } catch { return ''; } })();
const adminSession = { 'trama.session.v1': JSON.stringify({ access: 'x', id: 'x', exp: 99999999999999, user: 'admin@prueba', role: 'admin' }) };
const click = (txt, sel = 'button,[role=tab]') => `[...document.querySelectorAll('${sel}')].find(b=>b.textContent.trim().startsWith('${txt}'))?.click()`;
const firstCard = `setTimeout(()=>document.querySelector('ul.stagger button')?.click(),400)`;

const PC = [1440, 900], MOV = [390, 844];
const scenes = [
  ['publico-pc-oscuro', '/mapa', PC, {}],
  ['publico-pc-claro', '/mapa', PC, { storage: { 'trama-theme': 'light' } }],
  ['publico-movil-oscuro', '/mapa', MOV, {}],
  ['publico-movil-claro', '/mapa', MOV, { storage: { 'trama-theme': 'light' } }],
  ['publico-movil-lista', '/mapa', MOV, { eval: click('Lista') }],
  ['publico-movil-leyenda', '/mapa', MOV, { eval: click('LEYENDA') }],
  ['monitor-pc-incidente', '/mapa', PC, { eval: `${click('Incidentes')}; ${firstCard}` }],
  ['monitor-pc-reportes', '/mapa', PC, { eval: `${click('Reportes')}; ${firstCard}` }],
  ['monitor-pc-claro-incidente', '/mapa', PC, { storage: { 'trama-theme': 'light' }, eval: `${click('Incidentes')}; ${firstCard}` }],
  ['autoridad-pc', '/autoridades', PC, { token }],
  ['autoridad-pc-detalle', '/autoridades', PC, { token, eval: `document.querySelector('ul[aria-label=Reportes] button')?.click()` }],
  ['autoridad-pc-claro', '/autoridades', PC, { token, storage: { 'trama-theme': 'light' } }],
  ['autoridad-movil', '/autoridades', MOV, { token }],
  ['autoridad-movil-claro', '/autoridades', MOV, { token, storage: { 'trama-theme': 'light' } }],
  ['autoridad-pc-estadisticas', '/autoridades/estadisticas', PC, { token }],
  ['admin-pc', '/admin', PC, { ss: adminSession, eval: click('Alertas en vivo') }],
  ['admin-movil', '/admin', MOV, { ss: adminSession, eval: click('Alertas en vivo') }],
];

let bad = 0;
for (const [name, route, [w, h], o] of scenes) {
  const args = ['scripts/shots.mjs', `${dir}/${prefix}-${name}.png`, BASE + route, String(w), String(h), '7000'];
  if (o.token) args.push('--token', o.token);
  if (o.ss) args.push('--ss', JSON.stringify(o.ss));
  if (o.storage) args.push('--storage', JSON.stringify(o.storage));
  if (o.eval) args.push('--eval', o.eval);
  try {
    const r = JSON.parse(execFileSync('node', args, { encoding: 'utf8', timeout: 90000 }));
    // Los botones con scroll horizontal propio (filtros, pestañas) quedan fuera de pantalla a propósito.
    const overflow = r.scrollW > r.vw;
    const errs = r.consoleErrors.filter((e) => !/Failed to load resource|net::ERR/.test(e));
    if (overflow || errs.length) bad++;
    console.log(`${overflow || errs.length ? 'REVISAR' : 'ok     '} ${name.padEnd(30)} scrollW=${r.scrollW}/${r.vw} errores=${errs.length}${errs.length ? ' ' + errs[0] : ''}`);
  } catch (e) { bad++; console.log(`FALLA   ${name}: ${String(e.message).slice(0, 150)}`); }
}
process.exit(bad ? 1 : 0);
