/**
 * Capturas con Chrome (DevTools Protocol, sin dependencias nuevas; Node >= 22).
 * Uso: node scripts/shots.mjs <salida.png> <url> <ancho> <alto> [esperaMs] [--full] [--eval "js"] [--token X] [--dark]
 *  --token X : guarda X como sesión de autoridades (localStorage) antes de cargar.
 *  --eval js : ejecuta js en la página tras la espera y vuelve a esperar 1,5 s (para abrir pestañas, etc.).
 *  --full    : captura de página completa.
 * Imprime en JSON: desbordes horizontales, elementos fuera de pantalla y errores de consola.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const [out, url, w, h, wait = '4000'] = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && ['--eval', '--token', '--storage', '--ss', '--probe'].includes(args[i - 1])));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const port = 9300 + Math.floor(Math.random() * 400);
const profile = mkdtempSync(path.join(tmpdir(), 'trama-shot-'));
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
const kill = () => { try { chrome.kill(); } catch {} setTimeout(() => { try { rmSync(profile, { recursive: true, force: true }); } catch {} }, 500); };

async function connect() {
  for (let i = 0; i < 60; i++) {
    try { const l = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); const p = l.find((t) => t.type === 'page'); if (p) return p.webSocketDebuggerUrl; } catch {}
    await sleep(200);
  }
  throw new Error('Chrome no respondió');
}
const ws = new WebSocket(await connect());
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let seq = 0; const pending = new Map(); const consoleErrors = [];
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') consoleErrors.push(m.params.exceptionDetails.text + ' ' + (m.params.exceptionDetails.exception?.description ?? '').slice(0, 200));
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') consoleErrors.push(m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 200));
});
const send = (method, params = {}) => new Promise((res) => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
const evalJs = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.result?.value;

try {
  const W = Number(w), H = Number(h);
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: W < 700, screenWidth: W, screenHeight: H });
  if (W < 700) await send('Emulation.setTouchEmulationEnabled', { enabled: true });
  if (flag('--dark')) await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
  await send('Emulation.setGeolocationOverride', { latitude: -6.7714, longitude: -79.8409, accuracy: 50 });
  const origin = new URL(url).origin;
  await send('Page.navigate', { url: origin + '/robots.txt' }); await sleep(600);
  const token = opt('--token');
  const storage = opt('--storage');
  if (token) await evalJs(`sessionStorage.setItem('trama-authority-token', ${JSON.stringify(token)}); true`);
  const ss = opt('--ss');
  if (ss) await evalJs(`Object.entries(${ss}).forEach(([k,v]) => sessionStorage.setItem(k, v)); true`);
  if (storage) { const o = JSON.parse(storage); await evalJs(`Object.entries(${JSON.stringify(o)}).forEach(([k,v]) => localStorage.setItem(k, v)); true`); }
  await send('Page.navigate', { url });
  await sleep(Number(wait));
  const js = opt('--eval');
  if (js) { await evalJs(js); await sleep(1800); }
  const audit = await evalJs(`(() => {
    const vw = document.documentElement.clientWidth;
    const over = []; 
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
      if (r.width === 0 || r.height === 0 || cs.visibility === 'hidden' || cs.display === 'none') continue;
      if (el.closest('.leaflet-pane, .leaflet-control-container, svg')) continue;
      if (r.right > vw + 1 || r.left < -1) over.push(el.tagName.toLowerCase() + '.' + String(el.className).split(' ').slice(0,3).join('.') + ' [' + Math.round(r.left) + ',' + Math.round(r.right) + ']');
    }
    return { vw, scrollW: document.documentElement.scrollWidth, over: over.slice(0, 12), title: document.title, text: document.body.innerText.slice(0, 300) };
  })()`);
  const probeJs = opt('--probe');
  const probe = probeJs ? await evalJs(probeJs) : undefined;
  const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: flag('--full'), ...(flag('--full') ? { clip: { x: 0, y: 0, width: W, height: await evalJs('document.documentElement.scrollHeight'), scale: 1 } } : {}) });
  mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
  console.log(JSON.stringify({ out, w: W, h: H, ...audit, probe, consoleErrors: consoleErrors.slice(0, 6) }, null, 1));
} finally { ws.close(); kill(); }
process.exit(0);
