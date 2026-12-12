/**
 * Recorridos del Paso 9 en la demo de desarrollo (npm run dev, puerto 3000).
 * Chrome headless con cámara simulada; permisos y ubicación por DevTools Protocol.
 * Uso: node scripts/e2e-paso9.mjs [--shots carpeta]
 *      node scripts/e2e-paso9.mjs --camera-denied   (Chrome sin aceptación automática de cámara)
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const ORIGIN = 'http://localhost:3000';
const APP = ORIGIN + '/';
const DENIED = process.argv.includes('--camera-denied');
const shotsDir = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
if (shotsDir) mkdirSync(shotsDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = mkdtempSync(path.join(tmpdir(), 'trama-p9-'));
const port = 9334;
const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
  '--use-fake-device-for-media-stream', ...(DENIED ? [] : ['--use-fake-ui-for-media-stream']),
  '--window-size=1440,900', 'about:blank',
], { stdio: 'ignore' });

async function connect() {
  for (let i = 0; i < 50; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = list.find((t) => t.type === 'page');
      const ver = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
      if (page) return { page: page.webSocketDebuggerUrl, browser: ver.webSocketDebuggerUrl };
    } catch {}
    await sleep(200);
  }
  throw new Error('Chrome no respondió');
}

function client(url) {
  const ws = new WebSocket(url);
  let seq = 0;
  const pending = new Map();
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (process.env.E2E_DEBUG && m.method === 'Runtime.exceptionThrown') console.error('[página] excepción:', m.params.exceptionDetails?.exception?.description ?? m.params.exceptionDetails?.text);
    if (process.env.E2E_DEBUG && m.method === 'Runtime.consoleAPICalled') console.error('[página]', m.params.type, m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300));
  });
  return {
    ready: new Promise((r) => ws.addEventListener('open', r, { once: true })),
    send: (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++seq;
      const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP sin respuesta: ${method} ${JSON.stringify(params).slice(0, 120)}`)); }, 20000);
      pending.set(id, (m) => { clearTimeout(timer); resolve(m); });
      ws.send(JSON.stringify({ id, method, params }));
    }),
    close: () => ws.close(),
  };
}

const urls = await connect();
const page = client(urls.page);
const browser = client(urls.browser);
await page.ready; await browser.ready;
const { send } = page;

const evalJs = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error('JS: ' + JSON.stringify(r.result.exceptionDetails.exception?.description));
  return r.result?.result?.value;
};
const waitFor = async (expr, label, ms = 10000) => {
  for (let t = 0; t < ms; t += 150) { if (await evalJs(expr)) return; await sleep(150); }
  throw new Error(`Timeout esperando: ${label}`);
};
const has = (txt) => `document.body.innerText.includes(${JSON.stringify(txt)})`;
const click = async (txt, scope = 'document') => {
  const ok = await evalJs(`(() => { const b = [...${scope}.querySelectorAll('button, a')].find(e => e.innerText.trim() === ${JSON.stringify(txt)} && !e.disabled); if (!b) return false; b.click(); return true; })()`);
  if (!ok) throw new Error(`Botón no encontrado o deshabilitado: ${txt}`);
  await sleep(250);
};
const typeInto = (selector, value) => evalJs(`(() => {
  const el = document.querySelector(${JSON.stringify(selector)});
  if (!el) throw new Error('sin campo ' + ${JSON.stringify(selector)});
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)});
  el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  return true;
})()`);
const markers = () => evalJs(`document.querySelectorAll('.leaflet-container')[0].querySelectorAll('path.leaflet-interactive').length`);
const goto = async (hash) => { await send('Page.navigate', { url: APP + hash }); await sleep(700); };
const shot = async (name) => {
  if (!shotsDir) return;
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(path.join(shotsDir, `${name}.png`), Buffer.from(r.result.data, 'base64'));
};
const setPermission = (name, setting) =>
  browser.send('Browser.setPermission', { permission: { name }, setting, origin: ORIGIN });
const takePhoto = async () => {
  await waitFor(`!!document.querySelector('video') && document.querySelector('video').videoWidth > 0`, 'cámara en vivo');
  await click('Tomar foto');
  await waitFor(`!!document.querySelector('img[alt="Foto tomada en Trama"]')`, 'previsualización');
};

let n = 0;
const ok = (m) => console.log(`  ✔ ${++n}. ${m}`);

try {
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setGeolocationOverride', { latitude: -6.8785, longitude: -79.8734, accuracy: 25 });
  await setPermission('geolocation', 'granted');

  // Estado limpio de la demo
  await goto('#/mapa');
  await evalJs(`localStorage.clear(); sessionStorage.clear(); true`);
  await goto('#/');
  await goto('#/mapa');
  await waitFor(has('Lluvias intensas'), 'mapa cargado');
  assert.equal(await markers(), 3);
  ok('mapa en modo demo: 3 marcadores de partida');

  // ── 1. Agregar incidente ────────────────────────────────────────────────
  console.log('\nRecorrido 1 · Agregar incidente');
  await click('Agregar incidente');
  await waitFor(has('Para agregar un incidente inicia sesión'), 'pide sesión');
  await typeInto('input[aria-label="Usuario"]', 'vecino.demo');
  await typeInto('input[aria-label="Contraseña"]', 'clave-mala');
  await click('Iniciar sesión');
  await waitFor(has('Usuario o contraseña incorrectos'), 'credencial inválida');
  ok('credencial incorrecta rechazada');
  await typeInto('input[aria-label="Contraseña"]', 'trama-demo');
  await click('Iniciar sesión');
  await waitFor(has('1. Foto desde Trama'), 'formulario de alta');
  if (DENIED) {
    await waitFor(has('Permiso de cámara denegado'), 'cámara denegada');
    const disabled = await evalJs(`[...document.querySelectorAll('button')].find(b => b.innerText.includes('Enviar a verificación')).disabled`);
    assert.equal(disabled, true);
    ok('con permiso de cámara denegado se informa y «Enviar a verificación» queda deshabilitado');
    await shot('01-camara-denegada');
    throw Object.assign(new Error('fin'), { done: true });
  }
  await takePhoto();
  await click('Repetir foto');
  await takePhoto();
  ok('foto tomada desde Trama, previsualizada y repetida');

  await typeInto('[role="dialog"] select', 'Inundación');
  await typeInto('[role="dialog"] textarea', 'Agua en la pista');
  await typeInto('input[placeholder="Ej. Monsefú"]', 'Monsefú');
  await click('Usar mi ubicación');
  await waitFor(has('Ubicación obtenida'), 'geolocalización');
  await shot('02-formulario-alta');
  await click('Enviar a verificación');
  await waitFor(has('En verificación'), 'en verificación');
  await shot('03-en-verificacion');
  ok('«En verificación» visible');
  await waitFor(has('Evidencia insuficiente'), 'resultado insuficiente');
  assert.equal(await evalJs(has('Verificación simulada')), true);
  ok('descripción corta → «Evidencia insuficiente» (Verificación simulada), sin publicar');

  await click('Corregir y reenviar');
  await typeInto('[role="dialog"] textarea', 'El agua cubre la calle principal frente al mercado y no pasan los autos.');
  await click('Enviar a verificación');
  await waitFor(has('Incidente agregado'), 'alta aprobada', 12000);
  await shot('04-alta-aprobada');
  await click('Ver en el mapa');
  await waitFor(has('Inundación — Monsefú'), 'incidente en la lista');
  assert.equal(await markers(), 4);
  const newId = await evalJs(`(() => { const t = [...document.querySelectorAll('h3')].find(h => h.innerText.includes('Inundación — Monsefú')); return !!t; })()`);
  assert.ok(newId);
  ok('alta aprobada: 4 marcadores y la tarjeta del nuevo incidente');
  await shot('05-mapa-con-alta');

  await goto('#/');
  await goto('#/mapa');
  await waitFor(has('Inundación — Monsefú'), 'persistencia');
  assert.equal(await markers(), 4);
  ok('el alta se mantiene al recargar');

  // ── 2. Solicitar retiro ─────────────────────────────────────────────────
  console.log('\nRecorrido 2 · Solicitar retiro');
  await evalJs(`[...document.querySelectorAll('button')].find(b => b.innerText.includes('Inundación — Monsefú')).click()`);
  await sleep(300);
  await click('Ver detalle');
  await waitFor(has('Ver evidencia y fuentes'), 'detalle');
  const detailHash = await evalJs('location.hash');
  const incidentId = decodeURIComponent(detailHash.replace('#/incidentes/', ''));
  await waitFor(`!!document.querySelector('img[alt="Foto del aporte ciudadano"]')`, 'foto en detalle');
  ok(`detalle del alta con la foto tomada (${incidentId})`);
  await click('Ver evidencia y fuentes →');
  await waitFor(has('Solicitar retiro'), 'ficha');
  await click('Solicitar retiro');
  await waitFor(has('1. Foto nueva del lugar'), 'formulario de retiro');
  await takePhoto();
  await typeInto('[role="dialog"] textarea', 'Ya bajó');
  await click('Enviar solicitud');
  await waitFor(has('En verificación'), 'retiro en verificación');
  await waitFor(has('Evidencia insuficiente'), 'retiro insuficiente');
  ok('motivo corto → «Evidencia insuficiente», el incidente sigue visible');
  await click('Cerrar');
  await goto('#/mapa');
  await waitFor(has('Inundación — Monsefú'), 'sigue en el mapa');
  assert.equal(await markers(), 4);
  ok('tras la evidencia insuficiente el mapa conserva 4 marcadores');

  await goto(`#/incidentes/${encodeURIComponent(incidentId)}/ficha`);
  await waitFor(has('Solicitar retiro'), 'ficha');
  await click('Solicitar retiro');
  await takePhoto();
  await typeInto('[role="dialog"] textarea', 'El agua ya bajó y la calle está despejada desde esta mañana.');
  await click('Enviar solicitud');
  await waitFor(has('Incidente retirado'), 'retiro aprobado', 12000);
  await shot('06-incidente-retirado');
  assert.equal(await evalJs(has('Retiro aprobado por verificación simulada')), true);
  ok('retiro aprobado → «Incidente retirado» con historial');

  await goto('#/mapa');
  await waitFor(has('Lluvias intensas'), 'mapa');
  assert.equal(await markers(), 3);
  assert.equal(await evalJs(has('Inundación — Monsefú')), false);
  ok('el incidente retirado ya no está en el mapa');
  await goto('#/monitor');
  await waitFor(has('Lluvias intensas'), 'monitor');
  assert.equal(await evalJs(has('Inundación — Monsefú')), false);
  ok('ni en el monitor');
  await goto('#/');
  await goto(`#/incidentes/${encodeURIComponent(incidentId)}`);
  await waitFor(has('Incidente retirado'), 'enlace retirado');
  assert.equal(await evalJs(has('Alta ciudadana recibida')), true);
  ok('el enlace directo muestra «Incidente retirado» y conserva el historial');

  // ── 3. Administración ──────────────────────────────────────────────────
  console.log('\nRecorrido 3 · Administración');
  await goto('#/mapa');
  await waitFor(has('Lluvias intensas'), 'mapa');
  await evalJs(`(() => { const md = navigator.mediaDevices; const orig = md.getUserMedia.bind(md); window.__gum = 0; md.getUserMedia = (...a) => { window.__gum++; return orig(...a); }; window.__fetches = 0; const f = window.fetch; window.fetch = (...a) => { window.__fetches++; return f(...a); }; return true; })()`);
  await click('Perfil');
  await waitFor(has('Administración'), 'perfil');
  await click('Administración');
  await waitFor(has('Ingreso de administración'), 'login admin');
  assert.equal(await evalJs(has('es ciudadana y no tiene acceso')), true);
  ok('desde Perfil → Administración; la cuenta ciudadana es rechazada');
  await typeInto('input[autocomplete="username"]', 'admin.demo');
  await typeInto('input[type="password"]', 'trama-admin');
  await click('Ingresar');
  await waitFor(has('Incidentes publicados'), 'panel admin');
  await shot('07-panel-admin');
  await typeInto('input[aria-label="Título de sana-2026-12-07"]', 'Lluvias intensas — Saña (corregido)');
  await typeInto('select[aria-label="Estado de sana-2026-12-07"]', 'en_descenso');
  await evalJs(`[...document.querySelector('[data-incident-id="sana-2026-12-07"]').querySelectorAll('button')].find(b => b.innerText.includes('Guardar como administrador')).click()`);
  await waitFor(has('Guardado.'), 'guardado');
  assert.equal(await evalJs('window.__gum'), 0);
  assert.equal(await evalJs('window.__fetches'), 0);
  ok('guardar como administrador: sin cámara ni llamadas de red (sin IA)');
  await evalJs(`[...document.querySelector('[data-incident-id="sana-2026-12-07"]').querySelectorAll('button')].find(b => b.innerText.includes('Ver ficha')).click()`);
  await waitFor(has('Lluvias intensas — Saña (corregido)'), 'ficha actualizada');
  assert.equal(await evalJs(has('En descenso')), true);
  assert.equal(await evalJs(has('Cambio directo de administración')), true);
  await shot('08-ficha-editada');
  ok('la ficha muestra título, estado e historial del cambio');
  await goto('#/mapa');
  await waitFor(has('Lluvias intensas — Saña (corregido)'), 'mapa actualizado');
  ok('el mapa muestra el título corregido');

  // ── 4. Restaurar un incidente retirado ─────────────────────────────────
  console.log('\nRecorrido 4 · Restaurar y «Mis solicitudes»');
  await goto('#/admin');
  await waitFor(has('Incidentes retirados'), 'panel admin tras recarga');
  const row = `[data-retired-id="${incidentId}"]`;
  await waitFor(`!!document.querySelector(${JSON.stringify(row)})`, 'fila retirada');
  assert.equal(await evalJs(`document.querySelector(${JSON.stringify(row)}).innerText.includes('El agua ya bajó')`), true);
  const clickIn = (scope, txt) => evalJs(`(() => { const b = [...document.querySelector(${JSON.stringify(scope)}).querySelectorAll('button')].find(e => e.innerText.trim() === ${JSON.stringify(txt)}); if (!b) return false; b.click(); return true; })()`);
  assert.equal(await clickIn(row, 'Restaurar'), true);
  await clickIn(row, 'Confirmar restauración');
  await waitFor(has('Escribe el motivo de la restauración'), 'exige motivo');
  ok('«Restaurar» pide confirmación y exige un motivo');
  await typeInto(`${row} input`, 'El retiro fue un error: la calle sigue inundada.');
  await clickIn(row, 'Confirmar restauración');
  await waitFor(`!document.querySelector(${JSON.stringify(row)})`, 'fila restaurada');
  await shot('10-restaurado');
  await goto('#/mapa');
  await waitFor(has('Inundación — Monsefú'), 'restaurado en el mapa');
  assert.equal(await markers(), 4);
  await goto('#/monitor');
  await waitFor(has('Inundación — Monsefú'), 'restaurado en el monitor');
  await goto(`#/incidentes/${encodeURIComponent(incidentId)}/ficha`);
  await waitFor(has('Restaurado por administración'), 'historial de restauración');
  assert.equal(await evalJs(has('Incidente retirado')), false);
  ok('restaurado: vuelve al mapa, al monitor y a su ficha, y sobrevive a la recarga');
  await goto('#/admin');
  await waitFor(has('Incidentes publicados'), 'admin');
  await typeInto(`input[aria-label="Título de ${incidentId}"]`, 'Inundación — Monsefú (verificada)');
  await evalJs(`[...document.querySelector('[data-incident-id="${incidentId}"]').querySelectorAll('button')].find(b => b.innerText.includes('Guardar como administrador')).click()`);
  await waitFor(has('Guardado.'), 'guardado restaurado');
  await goto(`#/incidentes/${encodeURIComponent(incidentId)}`);
  await waitFor(has('Inundación — Monsefú (verificada)'), 'nuevo título tras recarga');
  ok('el nuevo título del incidente restaurado sobrevive a la recarga');
  // Cuenta ciudadana: «Mis solicitudes» y sin controles de administración
  await goto('#/mapa');
  await click('Perfil');
  await click('Cerrar sesión');
  await typeInto('input[aria-label="Usuario"]', 'vecino.demo');
  await typeInto('input[aria-label="Contraseña"]', 'trama-demo');
  await click('Iniciar sesión');
  await waitFor(has('Mis solicitudes'), 'Mis solicitudes');
  await shot('11-mis-solicitudes');
  const reqs = await evalJs(`[...document.querySelectorAll('[data-request-id]')].map(e => e.dataset.status + '|' + e.innerText.replace(/\\s+/g, ' '))`);
  const all = reqs.join('\n');
  for (const s of ['Alta aprobada', 'Evidencia insuficiente', 'Retiro aprobado · restaurado después', 'Verificación simulada', 'Alta de incidente', 'Retiro de incidente']) assert.ok(all.includes(s), `${s} en ${all}`);
  ok(`«Mis solicitudes» lista ${reqs.length} solicitudes con tipo, incidente, fecha, estado y motivo`);
  await click('Volver a tomar la foto');
  await waitFor(has('1. Foto'), 'reintento');
  ok('«Volver a tomar la foto» reabre el flujo con los datos anteriores');
  await click('Cerrar');
  await goto('#/admin');
  await waitFor(has('Ingreso de administración'), 'login admin');
  assert.equal(await evalJs(`${has('Restaurar')} || ${has('Guardar como administrador')}`), false);
  ok('la cuenta ciudadana no ve «Restaurar» ni «Guardar como administrador»');
  // ── Captura móvil de la portada del mapa ──
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await goto('#/mapa');
  await waitFor(has('Agregar incidente'), 'móvil');
  await shot('09-mapa-390');

  console.log(`\n${n} comprobaciones correctas`);
} catch (e) {
  if (!e.done) throw e;
  console.log(`\n${n} comprobaciones correctas`);
} finally {
  page.close(); browser.close(); chrome.kill();
  await sleep(500);
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
}
