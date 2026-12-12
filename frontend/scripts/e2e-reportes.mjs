/**
 * Prueba de punta a punta del flujo de reportes (Chrome por DevTools Protocol, Node >= 22).
 * Requiere: `vite preview` compilado contra la API simulada (4173) y `node scripts/mock-trama.mjs` (4011).
 *   1) Invitado reporta (con la ventana «con o sin cuenta») → su pin sale en el mapa público como «Pendiente de confirmar».
 *   2) Una autoridad lo abre → se guarda «visto por primera vez».
 *   3) Una autoridad lo confirma → el pin del mapa público cambia solo a «confirmado».
 *   4) Una cuenta reporta (sin ventana) → Perfil › Mis reportes: «Aún no visto» → «Visto en menos de 1 min» en vivo.
 *   5) Otra cuenta no ve ese reporte. 6) El límite contra spam responde 429.
 * Uso: node scripts/e2e-reportes.mjs [carpeta de capturas]
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const APP = process.env.APP_URL ?? 'http://127.0.0.1:4173';
const API = process.env.API_URL ?? 'http://127.0.0.1:4011';
const OUT = process.argv[2] ?? '../docs/capturas';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (claims) => `${b64({ alg: 'none' })}.${b64(claims)}.x`;
// Con E2E_SESSIONS=<archivo.json> se usan cuentas REALES de Cognito (ciudadanoA, ciudadanoB, autoridad); sin él, tokens falsos para la API simulada.
const REAL = process.env.E2E_SESSIONS ? JSON.parse(readFileSync(process.env.E2E_SESSIONS, 'utf8')) : null;
const staffToken = REAL ? REAL.autoridad.id : jwt({ sub: 'staff-1', email: 'autoridad@prueba', exp: Math.floor(Date.now() / 1000) + 18000 });
const sess = (which, sub) => { if (REAL) { const s = REAL[which]; return JSON.stringify({ access: s.access, id: s.id, exp: s.exp, user: s.user, role: 'citizen' }); } return citizen(sub); };
const citizen = (sub) => { const t = jwt({ sub, email: `${sub}@prueba` }); return JSON.stringify({ access: t, id: t, exp: 99999999999999, user: `${sub}@prueba`, role: 'citizen' }); };
const results = [];
const check = (name, ok, extra = '') => { results.push({ name, ok }); console.log(`${ok ? 'ok     ' : 'FALLA  '} ${name}${extra ? ' · ' + extra : ''}`); };

async function launch(w, h) {
  const port = 9300 + Math.floor(Math.random() * 500);
  const profile = mkdtempSync(path.join(tmpdir(), 'trama-e2e-'));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
  let ws; for (let i = 0; i < 60 && !ws; i++) { try { const l = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); ws = l.find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch {} await sleep(200); }
  const sock = new WebSocket(ws); await new Promise((r) => sock.addEventListener('open', r, { once: true }));
  let seq = 0; const pending = new Map(); const errors = [];
  sock.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description?.slice(0, 160) ?? 'excepción'); });
  const send = (method, params = {}) => new Promise((res) => { const id = ++seq; pending.set(id, res); sock.send(JSON.stringify({ id, method, params })); });
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 700, screenWidth: w, screenHeight: h });
  if (w < 700) await send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await send('Emulation.setGeolocationOverride', { latitude: -6.7714, longitude: -79.8409, accuracy: 40 });
  const page = {
    errors,
    eval: async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result?.result?.value,
    goto: async (url, ss = {}) => { await send('Page.navigate', { url: APP + '/robots.txt' }); await sleep(500); await page.eval(`Object.entries(${JSON.stringify(ss)}).forEach(([k,v])=>sessionStorage.setItem(k,v)); true`); await send('Page.navigate', { url: APP + url }); await sleep(1500); },
    waitFor: async (expr, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await page.eval(`!!(${expr})`)) return true; await sleep(250); } return false; },
    click: (text, sel = 'button') => page.eval(`(()=>{const b=[...document.querySelectorAll('${sel}')].find(x=>x.textContent.replace(/\\s+/g,' ').trim().includes(${JSON.stringify(text)})&&!x.disabled); if(!b) return false; b.click(); return true;})()`),
    type: (selector, value) => page.eval(`(()=>{const el=document.querySelector(${JSON.stringify(selector)}); const set=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set; set.call(el,${JSON.stringify(value)}); el.dispatchEvent(new Event('input',{bubbles:true})); return true;})()`),
    text: () => page.eval('document.body.innerText'),
    shot: async (name) => { mkdirSync(OUT, { recursive: true }); const s = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(path.join(OUT, `e2e-${name}.png`), Buffer.from(s.result.data, 'base64')); },
    close: async () => { try { sock.close(); chrome.kill(); } catch {} await sleep(400); try { rmSync(profile, { recursive: true, force: true }); } catch {} },
  };
  return page;
}

async function fillReport(p, tag) {
  check(`${tag}: pasos Foto → Detalles → Confirmar visibles`, await p.waitFor(`document.querySelectorAll('ol[aria-label="Pasos del reporte"] li').length===3`));
  await p.click('Continuar sin foto');
  check(`${tag}: paso 2 muestra qué pasa y el mapa con pin`, await p.waitFor(`document.body.innerText.includes('¿Qué está pasando?') && document.querySelector('.leaflet-container')`));
  await p.click('Huaico');
  await p.type('textarea', `[PRUEBA-E2E] ${tag}`);
  await p.click('Continuar');
  check(`${tag}: paso 3 muestra el resumen`, await p.waitFor(`document.body.innerText.includes('Revisa tu reporte')`));
}

async function run(w, h, label) {
  console.log(`\n── ${label} (${w}×${h}) ──`);
  const reportsBefore = (await (await fetch(`${API}/reports?limit=100`)).json()).items.length;

  // 1) Invitado
  let p = await launch(w, h);
  await p.goto('/reportar');
  await fillReport(p, `${label} invitado`);
  await p.shot(`${label}-1-confirmar`);
  await p.click('Enviar reporte');
  check(`${label}: sin cuenta aparece «Enviar como ciudadano (sin cuenta)» / «Iniciar sesión / Registrarme»`, await p.waitFor(`document.querySelector('[role=dialog]') && document.body.innerText.includes('Enviar como ciudadano (sin cuenta)') && document.body.innerText.includes('Iniciar sesión / Registrarme')`));
  check(`${label}: avisa que sin cuenta no verá su historial`, (await p.text()).includes('no podrás ver tu historial'));
  await sleep(700);
  await p.shot(`${label}-2-con-o-sin-cuenta`);
  await p.click('Enviar como ciudadano (sin cuenta)');
  check(`${label}: reporte recibido`, await p.waitFor(`document.body.innerText.includes('Reporte recibido')`));
  check(`${label}: avisa que no podrá ver el historial`, (await p.text()).includes('Enviaste sin cuenta'));
  await p.shot(`${label}-3-recibido`);
  await p.click('Ver mi reporte en el mapa');
  check(`${label}: el pin propio sale AL INSTANTE en el mapa público como «Pendiente de confirmar»`, await p.waitFor(`document.querySelector('.trama-marker.is-report.is-pending.is-mine')`, 8000));
  await sleep(1500);
  await p.shot(`${label}-4-mapa-pendiente`);
  const apiList = (await (await fetch(`${API}/reports?limit=100`)).json()).items;
  check(`${label}: el servidor lo publica (nuevo) y NO publica descartados`, apiList.length >= reportsBefore + 1 && !apiList.some((r) => r.status === 'discarded'), `${reportsBefore}→${apiList.length}`);
  check(`${label}: público sin autor ni id`, !JSON.stringify(apiList).match(/authorId|reportId|description/));

  // 2) Autoridad lo abre
  const auth = (await (await fetch(`${API}/authority/reports?limit=200`, { headers: { authorization: `Bearer ${staffToken}` } })).json()).items;
  const mine = auth.find((r) => r.description.includes(`[PRUEBA-E2E] ${label} invitado`));
  check(`${label}: la autoridad lo ve en su panel`, !!mine);
  await p.goto('/autoridades', { 'trama-authority-token': staffToken });
  await p.waitFor(`document.body.innerText.includes('[PRUEBA-E2E] ${label} invitado')`, 20000);
  await p.eval(`(()=>{const b=[...document.querySelectorAll('ul[aria-label=Reportes] button')].find(x=>x.textContent.includes('[PRUEBA-E2E] ${label} invitado')); b&&b.click(); return !!b;})()`);
  check(`${label}: al abrir el detalle se guarda «visto por primera vez»`, await p.waitFor(`document.body.innerText.includes('Visto por primera vez')`, 10000));
  await p.shot(`${label}-5-autoridad-visto`);

  // 3) Confirmación → el pin cambia solo
  await p.goto('/mapa');
  await p.waitFor(`document.querySelector('.trama-marker.is-report.is-pending.is-mine')`, 10000);
  await fetch(`${API}/reports/${mine.reportId}`, { method: 'PATCH', headers: { authorization: `Bearer ${staffToken}`, 'content-type': 'application/json' }, body: JSON.stringify({ status: 'attended', createdAt: mine.createdAt }) });
  check(`${label}: al confirmarlo una autoridad, el pin cambia solo a «confirmado» (sin recargar)`, await p.waitFor(`document.querySelector('.trama-marker.is-report.is-confirmed.is-mine')`, 25000));
  await p.shot(`${label}-6-mapa-confirmado`);
  check(`${label}: sin errores de consola (invitado)`, p.errors.length === 0, p.errors[0] ?? '');
  await p.close();

  // 4) Cuenta: Mis reportes
  const sub = `cuenta-e2e-${label}`;
  p = await launch(w, h);
  await p.goto('/reportar', { 'trama.session.v1': sess('ciudadanoA', sub) });
  await fillReport(p, `${label} cuenta`);
  await p.click('Enviar reporte');
  check(`${label}: con sesión se envía directo (sin la ventana de elegir)`, await p.waitFor(`document.body.innerText.includes('Reporte recibido')`) && !(await p.eval(`!!document.querySelector('[role=dialog]')`)));
  await p.click('Ver en Mis reportes');
  check(`${label}: Mis reportes muestra la card con fecha, tipo, zona, estado y «Sin imagen»`, await p.waitFor(`document.body.innerText.includes('Mis reportes') && document.body.innerText.includes('Sin imagen') && document.body.innerText.includes('Chiclayo')`, 15000));
  check(`${label}: dice «Aún no visto»`, await p.waitFor(`document.body.innerText.includes('Aún no visto')`, 15000));
  await p.shot(`${label}-7-perfil-no-visto`);
  const mineAcc = (await (await fetch(`${API}/authority/reports?limit=200`, { headers: { authorization: `Bearer ${staffToken}` } })).json()).items.find((r) => r.description.includes(`[PRUEBA-E2E] ${label} cuenta`));
  await fetch(`${API}/authority/reports/${mineAcc.reportId}/seen`, { method: 'POST', headers: { authorization: `Bearer ${staffToken}` }, body: JSON.stringify({ createdAt: mineAcc.createdAt }) });
  check(`${label}: tras abrirlo una autoridad, el perfil muestra «Visto en …» en vivo`, await p.waitFor(`document.body.innerText.includes('Visto en ')`, 25000));
  await p.shot(`${label}-8-perfil-visto`);
  await p.click('Ver en mapa');
  check(`${label}: «Ver en mapa» abre el mapa en ese reporte`, await p.waitFor(`location.pathname==='/mapa' && document.querySelector('.trama-marker.is-report.selected')`, 15000));
  await p.shot(`${label}-9-ver-en-mapa`);
  check(`${label}: sin errores de consola (cuenta)`, p.errors.length === 0, p.errors[0] ?? '');
  await p.close();

  // 5) Otra cuenta no ve lo ajeno
  p = await launch(w, h);
  await p.goto('/perfil', { 'trama.session.v1': sess('ciudadanoB', `${sub}-otra`) });
  await p.waitFor(`document.body.innerText.includes('Mis reportes')`, 10000); await sleep(1500);
  const t = await p.text();
  check(`${label}: otra cuenta NO ve reportes ajenos`, t.includes('Aún no tienes reportes') && !t.includes('Sin imagen'));
  await p.close();
}

await run(1440, 900, 'pc');
await run(390, 844, 'movil');

// 6) Límite contra spam (invitado por IP)
let last; let n = 0;
for (; n < 12; n++) { last = await fetch(`${API}/reports`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ description: '[PRUEBA-E2E] spam', latitude: -6.77, longitude: -79.84 }) }); if (last.status === 429) break; }
check('El límite contra spam responde 429 con mensaje claro', last.status === 429 && (await last.json()).error.includes('varios reportes'), `tras ${n} envíos`);

const bad = results.filter((r) => !r.ok);
console.log(`\n${results.length - bad.length}/${results.length} comprobaciones correctas`);
process.exit(bad.length ? 1 : 0);
