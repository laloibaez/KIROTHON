/**
 * Recorrido de clics contra vite preview (puerto 4173) + mock-api (4010).
 * Controla Chrome por DevTools Protocol (sin dependencias nuevas; Node >= 22).
 * Uso: node scripts/e2e-clicks.mjs
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const APP = 'http://localhost:4173/';
const TEST_ID = 'pucusana-test-2026-12-10';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = mkdtempSync(path.join(tmpdir(), 'trama-e2e-'));
const port = 9333;
const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', `--remote-debugging-port=${port}`,
  `--user-data-dir=${profile}`, '--window-size=1440,900', 'about:blank',
], { stdio: 'ignore' });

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
let seq = 0;
const pending = new Map();
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
});
const send = (method, params = {}) => new Promise((resolve) => {
  const id = ++seq; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params }));
});
const evalJs = async (expr) => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;
const waitFor = async (expr, label, ms = 8000) => {
  for (let t = 0; t < ms; t += 200) { if (await evalJs(expr)) return; await sleep(200); }
  throw new Error(`Timeout esperando: ${label}`);
};
const goto = async (hash) => { await send('Page.navigate', { url: APP + hash }); await sleep(600); };
const text = () => evalJs('document.body.innerText');
let n = 0; const ok = (m) => console.log(`  ✔ ${++n}. ${m}`);

try {
  await send('Page.enable'); await send('Runtime.enable');

  // 1. Mapa → seleccionar el incidente de la lista lateral → Ver detalle
  await goto('#/mapa');
  await waitFor(`document.body.innerText.includes('Aviso de prueba')`, 'incidente de prueba en el mapa');
  const markers = await evalJs(`document.querySelectorAll('path.leaflet-interactive').length`);
  assert.equal(markers, 3); ok(`mapa: 3 marcadores desde la API (incluye ID ausente de demoData)`);
  await evalJs(`[...document.querySelectorAll('button')].find(b => b.innerText.includes('Aviso de prueba')).click()`);
  await waitFor(`[...document.querySelectorAll('button')].some(b => b.innerText.trim() === 'Ver detalle')`, 'tarjeta');
  await evalJs(`[...document.querySelectorAll('button')].find(b => b.innerText.trim() === 'Ver detalle').click()`);
  await waitFor(`document.body.innerText.includes('solo existe en la API simulada')`, 'detalle desde API');
  assert.equal(await evalJs('location.hash'), `#/incidentes/${TEST_ID}`);
  ok(`mapa → detalle: ${await evalJs('location.hash')}`);

  // 2. Detalle → ficha y enlace compartido con el mismo id
  await evalJs(`[...document.querySelectorAll('button')].find(b => b.innerText.includes('Ver evidencia y fuentes')).click()`);
  await waitFor(`document.body.innerText.includes('Fuente simulada')`, 'ficha completa');
  await evalJs(`[...document.querySelectorAll('button')].find(b => b.innerText.includes('Compartir ficha')).click()`);
  await waitFor(`!!document.querySelector('input[aria-label="URL de la ficha"]')`, 'modal compartir');
  const shared = await evalJs(`document.querySelector('input[aria-label="URL de la ficha"]').value`);
  assert.ok(shared.endsWith(`#/incidentes/${TEST_ID}`), shared);
  ok(`detalle → ficha → compartir: ${shared}`);

  // 3. Monitor → Ver evidencia del incidente de prueba
  await goto('#/monitor');
  await waitFor(`document.body.innerText.includes('Aviso de prueba')`, 'monitor');
  await evalJs(`(() => { const card = [...document.querySelectorAll('div.rounded-2xl')].find(d => d.innerText.startsWith('▲') && d.innerText.includes('Aviso de prueba') && d.querySelector('button')); [...card.querySelectorAll('button')].find(b => b.innerText.includes('Ver evidencia')).click(); })()`);
  await waitFor(`document.body.innerText.includes('Fuente simulada')`, 'ficha desde monitor');
  assert.equal(await evalJs('location.hash'), `#/incidentes/${TEST_ID}/ficha`);
  ok(`monitor → ficha: ${await evalJs('location.hash')}`);

  // 4. Saña: mismo ID desde monitor
  await goto('#/monitor');
  await waitFor(`document.body.innerText.includes('Lluvias intensas')`, 'Saña en monitor');
  await evalJs(`(() => { const card = [...document.querySelectorAll('div.rounded-2xl')].find(d => d.innerText.includes('Lluvias intensas') && d.innerText.includes('Ver evidencia')); [...card.querySelectorAll('button')].find(b => b.innerText.includes('Ver evidencia')).click(); })()`);
  await waitFor(`location.hash === '#/incidentes/sana-2026-12-07/ficha'`, 'ficha Saña');
  ok('monitor → Saña abre #/incidentes/sana-2026-12-07/ficha');

  // 5. Zona sin cobertura vs búsqueda sin coincidencias (mapa)
  await goto('#/mapa');
  await waitFor(`document.body.innerText.includes('Aviso de prueba')`, 'mapa');
  await evalJs(`(() => { const s = document.querySelector('select[aria-label="Filtrar por departamento"]'); s.value = 'Piura'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await waitFor(`document.body.innerText.includes('Sin datos disponibles para esta zona')`, 'sin cobertura');
  ok('departamento sin registros → «Sin datos disponibles para esta zona»');
  await evalJs(`(() => { const s = document.querySelector('select[aria-label="Filtrar por departamento"]'); s.value = ''; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await waitFor(`document.body.innerText.includes('Aviso de prueba')`, 'vuelta a todo el Perú');
  await evalJs(`(() => { const i = document.querySelector('input[type=search]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, 'zzzz'); i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await waitFor(`document.body.innerText.includes('Sin incidentes que coincidan con la búsqueda')`, 'sin coincidencias');
  assert.equal(await evalJs(`document.body.innerText.includes('Sin datos disponibles para esta zona')`), false);
  ok('búsqueda sin coincidencias → mensaje distinto de «sin cobertura»');

  console.log(`\n${n} comprobaciones correctas`);
} finally {
  ws.close(); chrome.kill();
  await sleep(500);
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
}
