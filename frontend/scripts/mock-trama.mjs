/**
 * API simulada SOLO para pruebas visuales locales (no toca AWS). Con estado en memoria:
 *   GET  /api/incidents · GET /api/sources/status
 *   GET  /reports                       (público: new/classified/attended/resolved; nunca discarded; foto solo si sin_alertas)
 *   POST /reports · POST /api/reports   (sin cuenta / con cuenta; tope de 4 por IP; pasa a «classified» a los 3 s)
 *   GET  /authority/reports             (token)
 *   POST /authority/reports/:id/seen    (primera apertura → firstSeenAt)
 *   PATCH /reports/:id                  (estado)
 *   GET  /api/my-reports                (token; solo lo del `sub` del token)
 * Todo lleva la etiqueta [PRUEBA]. Uso: node scripts/mock-trama.mjs [puerto=4011]
 */
import http from 'node:http';
import { randomUUID } from 'node:crypto';

const PORT = Number(process.argv[2] ?? 4011);
const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
const J = (o) => ({ slug: o.incidentId, departamento: 'Lambayeque', province: 'Chiclayo', status: 'activo', backing: 'registro_oficial', publishedAt: ago(300), retrievedAt: ago(5), ...o });

const incidents = [
  J({ incidentId: 'p-sana', category: 'emergencia', title: '[PRUEBA] Lluvias intensas en Saña', district: 'Saña', lat: -6.8977, lng: -79.5945, locationLabel: 'Saña, Chiclayo, Lambayeque', eventDate: ago(180), summary: 'Desborde de acequia e inundación de calles. Dato de prueba para revisar el diseño.' }),
  J({ incidentId: 'p-monsefu', category: 'aviso', title: '[PRUEBA] Aviso por lluvias en Monsefú', district: 'Monsefú', lat: -6.8785, lng: -79.8734, locationLabel: 'Monsefú, Chiclayo', eventDate: ago(600), summary: 'Aviso preventivo de prueba.' }),
  J({ incidentId: 'p-jlo', category: 'pendiente', title: '[PRUEBA] Posible desborde en José Leonardo Ortiz', district: 'José Leonardo Ortiz', lat: -6.7586, lng: -79.8368, locationLabel: 'José Leonardo Ortiz, Chiclayo', status: 'sin_datos', backing: 'sin_corroboracion', eventDate: ago(90), summary: 'Pendiente de corroborar (prueba).' }),
  J({ incidentId: 'p-piura', category: 'emergencia', departamento: 'Piura', province: 'Piura', title: '[PRUEBA] Inundación en Piura', district: 'Castilla', lat: -5.2, lng: -80.6, locationLabel: 'Castilla, Piura', eventDate: ago(1500), summary: 'Emergencia de prueba en otro departamento.' }),
];

// ── Reportes (estado en memoria) ──
const reports = [];
const seed = (type, urgency, status, min, lat, lng, description, extra = {}) => reports.push({
  reportId: randomUUID(), createdAt: ago(min), updatedAt: ago(min - 1), description: `[PRUEBA] ${description}`, latitude: lat, longitude: lng,
  status, type, urgency, summary: 'Resumen de prueba.', classifiedBy: 'rules', zoneUbigeo: '140101', zoneDepartamento: 'Lambayeque', zoneProvincia: 'Chiclayo', zoneDistrito: 'Chiclayo', zoneStatus: 'estimada',
  hasPhoto: false, history: [], reporterLatitude: lat + 0.004, reporterLongitude: lng - 0.003, reporterAccuracy: 30, trackSeen: true, ...extra,
});
seed('inundacion', 5, 'classified', 12, -6.77, -79.84, 'Agua hasta la rodilla en la calle Elías Aguirre.');
seed('corte_vial', 3, 'new', 40, -6.79, -79.86, 'Camino cortado por desborde de acequia.');
seed('puente_dañado', 4, 'attended', 75, -6.74, -79.82, 'Puente peatonal con la baranda caída.', { firstSeenAt: ago(70) });
seed('persona_en_riesgo', 5, 'classified', 5, -6.8, -79.8, 'Adulto mayor atrapado en segundo piso.');
seed('otro', 2, 'resolved', 200, -6.72, -79.88, 'Lluvia fuerte sin daños.', { firstSeenAt: ago(190) });
seed('inundacion', 3, 'discarded', 30, -6.76, -79.85, 'Reporte falso (no debe verse en el mapa público).');
seed('inundacion', 3, 'classified', 25, -6.765, -79.845, 'Calle con foto aprobada.', { publicPhotoKey: 'public/x.jpg', photoCheck: { status: 'sin_alertas' }, photoUrl: 'PHOTO' });

const r3 = (v) => Math.round(v * 1000) / 1000;
const pub = (r) => ({ type: r.type ?? null, urgency: r.urgency ?? null, status: r.status, createdAt: r.createdAt, lat: r3(r.latitude), lng: r3(r.longitude), zoneUbigeo: r.zoneUbigeo ?? null, photoUrl: r.photoCheck?.status === 'sin_alertas' ? `http://127.0.0.1:${PORT}/photo.svg` : null });
const sub = (req) => { try { const t = (req.headers.authorization ?? '').replace(/^Bearer /, ''); return JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString()).sub ?? null; } catch { return null; } };
const mine = (r) => ({ reportId: r.reportId, createdAt: r.createdAt, type: r.type ?? null, status: r.status, zone: r.zoneDistrito ? { distrito: r.zoneDistrito, provincia: r.zoneProvincia, departamento: r.zoneDepartamento } : null, lat: r3(r.latitude), lng: r3(r.longitude), hasPhoto: !!r.photoCheck, photoUrl: r.photoCheck ? `http://127.0.0.1:${PORT}/photo.svg` : null, photoStatus: r.photoCheck?.status ?? null, firstSeenAt: r.firstSeenAt ?? null, seenTracking: r.trackSeen === true });
const hits = new Map();

http.createServer((req, res) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,PATCH,PUT,OPTIONS' };
  const send = (code, body) => { res.writeHead(code, { 'Content-Type': 'application/json', ...cors }); res.end(JSON.stringify(body)); };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const url = new URL(req.url, 'http://x');
  const body = () => new Promise((ok) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { try { ok(JSON.parse(b || '{}')); } catch { ok({}); } }); });
  const p = url.pathname;
  if (p === '/photo.svg') { res.writeHead(200, { 'Content-Type': 'image/svg+xml', ...cors }); return res.end('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="120"><rect width="160" height="120" fill="#7aa6c2"/><text x="80" y="66" font-size="14" text-anchor="middle" fill="#fff">foto de prueba</text></svg>'); }
  if (p === '/api/incidents') return send(200, { items: incidents, nextToken: null, count: incidents.length });
  if (p === '/api/sources/status') return send(200, { items: [] });
  if (p === '/reports' && req.method === 'GET') { const items = reports.filter((r) => r.status !== 'discarded').sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(pub); return send(200, { items, count: items.length, nextToken: null }); }
  if ((p === '/reports' || p === '/api/reports') && req.method === 'POST') {
    return body().then((b) => {
      const who = p === '/api/reports' ? sub(req) : null;
      if (p === '/api/reports' && !who) return send(401, { error: 'Necesitas iniciar sesión.' });
      const key = who ?? `ip:${req.socket.remoteAddress}`; const lim = who ? 10 : 4;
      const n = (hits.get(key) ?? 0) + 1; hits.set(key, n);
      if (n > lim) return send(429, { error: 'Enviaste varios reportes seguidos. Espera unos minutos antes de enviar otro.' });
      if (typeof b.description !== 'string' || typeof b.latitude !== 'number') return send(400, { error: 'description y coordenadas son requeridas' });
      const createdAt = new Date().toISOString();
      const r = { reportId: randomUUID(), createdAt, updatedAt: createdAt, description: b.description, latitude: b.latitude, longitude: b.longitude, status: 'new', zoneUbigeo: '140101', zoneDepartamento: 'Lambayeque', zoneProvincia: 'Chiclayo', zoneDistrito: 'Chiclayo', zoneStatus: 'estimada', hasPhoto: false, history: [], trackSeen: true, ...(who ? { authorId: who } : {}), ...(b.reporterLatitude ? { reporterLatitude: b.reporterLatitude, reporterLongitude: b.reporterLongitude } : {}) };
      reports.push(r);
      setTimeout(() => { r.status = 'classified'; r.type = 'inundacion'; r.urgency = 3; r.summary = 'Clasificado por reglas'; }, 3000);
      send(201, { reportId: r.reportId, status: 'new', createdAt, zone: { distrito: 'Chiclayo', provincia: 'Chiclayo', departamento: 'Lambayeque' }, photo: null });
    });
  }
  if (p === '/authority/reports' && req.method === 'GET') {
    if (!req.headers.authorization) return send(401, { error: 'Sin token' });
    return send(200, { items: [...reports].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(({ authorId, ...r }) => ({ ...r, photoUrl: null })), nextToken: null });
  }
  const seen = p.match(/^\/authority\/reports\/([^/]+)\/seen$/);
  if (seen && req.method === 'POST') {
    if (!req.headers.authorization) return send(401, { error: 'Sin token' });
    const r = reports.find((x) => x.reportId === decodeURIComponent(seen[1]));
    if (!r) return send(404, { error: 'No existe ese reporte' });
    const already = !!r.firstSeenAt; if (!already) r.firstSeenAt = new Date().toISOString();
    return send(200, { reportId: r.reportId, firstSeenAt: r.firstSeenAt, alreadySeen: already });
  }
  if (p.startsWith('/reports/') && req.method === 'PATCH') {
    return body().then((b) => { const r = reports.find((x) => x.reportId === decodeURIComponent(p.split('/')[2])); if (r) Object.assign(r, { status: b.status ?? r.status }); send(200, r ?? {}); });
  }
  if (p === '/api/my-reports') {
    const who = sub(req); if (!who) return send(401, { error: 'Necesitas iniciar sesión.' });
    const items = reports.filter((r) => r.authorId === who).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(mine);
    return send(200, { items, count: items.length });
  }
  if (p === '/api/me') { const who = sub(req); if (!who) return send(401, { error: 'Necesitas iniciar sesión.' }); return send(200, { userId: who, email: 'ciudadano@prueba', displayName: null, zoneUbigeo: null, zoneLabel: null, photoUrl: null, createdAt: ago(5000), isAdmin: false }); }
  send(404, { error: 'No existe en la API simulada' });
}).listen(PORT, '127.0.0.1', () => console.log(`API simulada en http://127.0.0.1:${PORT}`));
