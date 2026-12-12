/**
 * Recorrido de procedencias (Oficial, Prensa, Aviso preventivo, Contexto, Histórico, Demo) con los
 * datos reunidos por infra/collect2026. Chrome headless por DevTools Protocol.
 *
 *   node scripts/mock-official-api.mjs                        (API local, puerto 4021)
 *   VITE_API_URL=http://localhost:4021 npx vite --port 3000   (con el parche aplicado)
 *   E2E_ORIGIN=http://localhost:3000 node scripts/e2e-oficial.mjs [--shots carpeta]
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const ORIGIN = process.env.E2E_ORIGIN ?? 'http://localhost:3000';
const API = process.env.E2E_API ?? 'http://localhost:4021';
const shotsDir = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
if (shotsDir) mkdirSync(shotsDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = mkdtempSync(path.join(tmpdir(), 'trama-of-'));
const port = 9335;
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--window-size=1440,900', 'about:blank'], { stdio: 'ignore' });

async function connect() {
  for (let i = 0; i < 50; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(200);
  }
  throw new Error('Chrome no respondió');
}
const ws = new WebSocket(await connect());
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let seq = 0; const pending = new Map();
ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++seq;
  const t = setTimeout(() => { pending.delete(id); reject(new Error(`CDP sin respuesta: ${method} ${JSON.stringify(params).slice(0, 160)}`)); }, 30000);
  pending.set(id, (m) => { clearTimeout(t); resolve(m); });
  ws.send(JSON.stringify({ id, method, params }));
});
const evalJs = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error('JS: ' + JSON.stringify(r.result.exceptionDetails.exception?.description));
  return r.result?.result?.value;
};
const waitFor = async (expr, label, ms = 15000) => {
  for (let t = 0; t < ms; t += 150) { if (await evalJs(expr)) return; await sleep(150); }
  throw new Error(`Timeout esperando: ${label}`);
};
const has = (txt) => `document.body.innerText.includes(${JSON.stringify(txt)})`;
const goto = async (hash) => { await send('Page.navigate', { url: ORIGIN + '/' + hash }); await sleep(900); };
const markers = () => evalJs(`document.querySelectorAll('.leaflet-container')[0]?.querySelectorAll('path.leaflet-interactive').length ?? 0`);
const badges = (p) => evalJs(`document.querySelectorAll('[data-provenance="${p}"]').length`);
const setBox = (label, on) => evalJs(`(() => { const el = document.querySelector('input[aria-label=${JSON.stringify(label)}]'); if (!el) return false; if (el.checked !== ${on}) el.click(); return true; })()`);
const shot = async (name) => { if (!shotsDir) return; const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(path.join(shotsDir, `${name}.png`), Buffer.from(r.result.data, 'base64')); };
let n = 0; const ok = (m) => console.log(`  ✔ ${++n}. ${m}`);

try {
  const api = await (await fetch(`${API}/api/incidents`)).json();
  const by = (p) => api.items.filter((i) => i.procedencia === p);
  const withPoint = (arr) => arr.filter((i) => Number.isFinite(i.lat) && Number.isFinite(i.lng)).length;
  const oficial = by('oficial'), prensa = by('prensa'), aviso = by('aviso'), hist = by('historico');
  // Los oficiales con más de 90 días se muestran como «Histórico» en el cliente.
  const recent = (i) => Date.now() - Date.parse(i.eventDate) <= 90 * 86_400_000;
  const visibleDefault = withPoint([...oficial.filter(recent), ...prensa]);
  assert.ok(oficial.length >= 10 && prensa.length >= 1 && aviso.length === 1 && hist.length >= 1);

  await send('Page.enable'); await send('Runtime.enable');
  await goto('#/mapa');
  await evalJs(`localStorage.clear(); true`);
  await goto('#/mapa');
  await waitFor(`document.querySelectorAll('.leaflet-container path.leaflet-interactive').length === ${visibleDefault}`, `${visibleDefault} marcadores por defecto`);
  assert.ok(await badges('oficial') >= 10);
  assert.ok(await badges('prensa') >= 1);
  assert.equal(await evalJs(has('Aviso meteorológico N.° 506')), true); // la categoría «Aviso preventivo» ya lo rotula
  assert.equal(await badges('historico'), 0);
  assert.equal(await badges('demo'), 0);
  assert.equal(await evalJs(has('Pimentel (demo)')), false);
  ok(`por defecto: ${visibleDefault} marcadores (oficial 2026 y prensa con punto estimado), aviso en la lista sin marcador; histórico y demo ocultos`);
  await shot('01-mapa-por-defecto');

  await setBox('Mostrar registros históricos', true);
  await waitFor(`document.querySelectorAll('[data-provenance="historico"]').length >= ${hist.length + 1}`, 'históricos visibles');
  ok(`«Históricos» muestra ${await badges('historico')} registros rotulados «Histórico» (SINPAD 2023–2024 y COEN de enero)`);
  await setBox('Mostrar datos de demostración', true);
  await waitFor(has('Pimentel (demo)'), 'demo visible');
  assert.ok(await badges('demo') >= 1);
  ok('«Demostración» muestra el registro rotulado «Demo»');
  await shot('02-todo-visible');
  await setBox('Mostrar datos de demostración', false);
  await setBox('Mostrar registros históricos', false);
  await waitFor(`document.querySelectorAll('[data-provenance="historico"]').length === 0 && !${has('Pimentel (demo)')}`, 'ocultos de nuevo');
  ok('los interruptores vuelven a ocultarlos');

  await evalJs(`[...document.querySelectorAll('button')].find(b => b.innerText.trim() === 'Contexto').click()`);
  await waitFor(`document.querySelectorAll('[data-context-kind]').length >= 5`, 'panel de contexto');
  assert.equal(await evalJs(has('Riesgo, no evento ocurrido')), true);
  ok('panel «Contexto»: SENAMHI, estaciones, ENFEN, SIGRID («Riesgo, no evento ocurrido») y SUTRAN, con el resultado de cada comprobación');
  await shot('03-contexto');

  await goto('#/incidentes/coen-pacora-2026-12-06/ficha');
  await waitFor(has('Trazabilidad del registro'), 'ficha Pacora');
  let t = await evalJs('document.body.innerText');
  for (const s of ['Alcance de distrito', 'Punto estimado', 'RC-17172', 'RC-17109', 'RC-17063', 'Prensa · no es una fuente oficial', 'Agencia Andina', 'La República', 'Prensa vinculada', 'Por qué se asociaron']) assert.ok(t.includes(s), `Pacora: falta «${s}»`);
  assert.ok(await evalJs(`document.querySelectorAll('[data-record-type="prensa"]').length`) >= 2);
  ok('Pacora: 3 reportes COEN + 2 notas de prensa vinculadas, con razones, cada fuente con su etiqueta');
  await shot('04-ficha-pacora');

  await goto('#/incidentes/coen-olmos-2026-01-12/ficha');
  await waitFor(has('Trazabilidad del registro'), 'ficha Olmos 1012');
  t = await evalJs('document.body.innerText');
  for (const s of ['IE-1012', 'Discrepancias registradas, sin resolver', '12/1/2026', '15 ENE 2026', 'Histórico']) assert.ok(t.includes(s), `Olmos: falta «${s}»`);
  ok('Olmos N.º 1012: rotulado «Histórico» y con la discrepancia 12/1/2026 vs. «15 ENE 2026» sin resolver');

  await goto('#/incidentes/coen-sana-2026-12-07/ficha');
  await waitFor(has('Trazabilidad del registro'), 'ficha Saña');
  t = await evalJs('document.body.innerText');
  for (const s of ['RP-1222', 'RC-17204', 'Vía vecinal afectada (m): 50', 'Emergencia sin registro SINPAD', 'COEN-INDECI: Lambayeque', 'COEN-INDECI: Chiclayo', 'SINPAD: Chiclayo']) assert.ok(t.includes(s), `Saña: falta «${s}»`);
  ok('Saña: preliminar N.º 1222 y complementario N.º 17204 como dos originales del mismo incidente; provincia por fuente');

  await goto('#/incidentes/senamhi-aviso-506-2026/ficha');
  await waitFor(has('Aviso meteorológico N.° 506'), 'ficha aviso');
  t = await evalJs('document.body.innerText');
  for (const s of ['Aviso preventivo', 'vigencia', '09 de diciembre de 2026', '11 de diciembre de 2026']) assert.ok(t.includes(s), `aviso: falta «${s}»`);
  ok('Aviso N.º 506: «Aviso preventivo», con vigencia 9–11 de diciembre y sin punto en el mapa');

  await goto('#/incidentes/prensa-caserios-la-leche-motupe-2026-12-07/ficha');
  await waitFor(has('Solo nombre de lugar'), 'ficha caseríos');
  assert.equal(await evalJs(has('Félix Gil Mayanga')), true);
  ok('caseríos incomunicados (prensa): solo nombre de lugar, sin coordenadas');

  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await goto('#/mapa');
  await waitFor(`document.querySelectorAll('.leaflet-container path.leaflet-interactive').length === ${visibleDefault}`, 'móvil');
  await shot('05-mapa-390');
  ok('390 px: mismos marcadores e interruptores');
  console.log(`\n${n} comprobaciones correctas`);
} finally {
  ws.close(); chrome.kill();
  await sleep(500);
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
}
