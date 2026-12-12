/**
 * API simulada SOLO para pruebas visuales locales (no toca AWS).
 *   GET /api/incidents · GET /reports · GET /authority/reports · PATCH /reports/:id · GET /api/sources/status
 * Todo lleva la etiqueta [PRUEBA]. Uso: node scripts/mock-trama.mjs [puerto=4011]
 */
import http from 'node:http';

const PORT = Number(process.argv[2] ?? 4011);
const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
const J = (o) => ({ slug: o.incidentId, departamento: 'Lambayeque', province: 'Chiclayo', status: 'activo', backing: 'registro_oficial', publishedAt: ago(300), retrievedAt: ago(5), ...o });

const incidents = [
  J({ incidentId: 'p-sana', category: 'emergencia', title: '[PRUEBA] Lluvias intensas en Saña', district: 'Saña', lat: -6.8977, lng: -79.5945, locationLabel: 'Saña, Chiclayo, Lambayeque', eventDate: ago(180), summary: 'Desborde de acequia e inundación de calles. Dato de prueba para revisar el diseño.' }),
  J({ incidentId: 'p-monsefu', category: 'aviso', title: '[PRUEBA] Aviso por lluvias en Monsefú', district: 'Monsefú', lat: -6.8785, lng: -79.8734, locationLabel: 'Monsefú, Chiclayo', eventDate: ago(600), summary: 'Aviso preventivo de prueba.' }),
  J({ incidentId: 'p-jlo', category: 'pendiente', title: '[PRUEBA] Posible desborde en José Leonardo Ortiz', district: 'José Leonardo Ortiz', lat: -6.7586, lng: -79.8368, locationLabel: 'José Leonardo Ortiz, Chiclayo', status: 'sin_datos', backing: 'sin_corroboracion', eventDate: ago(90), summary: 'Pendiente de corroborar (prueba).' }),
  J({ incidentId: 'p-piura', category: 'emergencia', departamento: 'Piura', province: 'Piura', title: '[PRUEBA] Inundación en Piura', district: 'Castilla', lat: -5.2, lng: -80.6, locationLabel: 'Castilla, Piura', eventDate: ago(1500), summary: 'Emergencia de prueba en otro departamento.' }),
  J({ incidentId: 'p-cerrado', category: 'emergencia', title: '[PRUEBA] Expediente cerrado en Lambayeque', district: 'Lambayeque', lat: -6.7, lng: -79.9, status: 'cerrado_en_fuente', locationLabel: 'Lambayeque', eventDate: ago(4000), summary: 'Cerrado en la fuente (prueba).' }),
  J({ incidentId: 'p-sincoord', category: 'aviso', title: '[PRUEBA] Aviso sin coordenadas', district: 'Chiclayo', lat: null, lng: null, locationLabel: 'Chiclayo', eventDate: ago(700), summary: 'Sin punto en el mapa.' }),
];

const pub = (type, urgency, status, min, lat, lng) => ({ type, urgency, status, createdAt: ago(min), lat, lng, zoneUbigeo: '140101' });
const reports = [
  pub('inundacion', 5, 'classified', 12, -6.77, -79.84), pub('corte_vial', 3, 'new', 40, -6.79, -79.86), pub('puente_dañado', 4, 'classified', 75, -6.74, -79.82),
  pub('persona_en_riesgo', 5, 'new', 5, -6.8, -79.8), pub('otro', 2, 'classified', 200, -6.72, -79.88), pub('inundacion', null, 'new', 9, -6.76, -79.85),
  pub('inundacion', 3, 'resolved', 500, -6.78, -79.83),
];

const auth = [
  ['inundacion', 5, 'classified', 12, -6.77, -79.84, 'Agua hasta la rodilla en la calle Elías Aguirre, vecinos piden ayuda.', 'ai'],
  ['corte_vial', 3, 'new', 40, -6.79, -79.86, 'Camino cortado por desborde de acequia.', 'rules'],
  ['puente_dañado', 4, 'attended', 75, -6.74, -79.82, 'Puente peatonal con la baranda caída.', 'ai'],
  ['persona_en_riesgo', 5, 'new', 5, -6.8, -79.8, 'Adulto mayor atrapado en segundo piso.', 'ai'],
  ['otro', 2, 'resolved', 200, -6.72, -79.88, 'Lluvia fuerte sin daños.', 'rules'],
  [null, null, 'new', 9, -6.76, -79.85, 'Reporte sin clasificar.', 'rules'],
].map(([type, urgency, status, min, lat, lng, description, classifiedBy], n) => ({
  reportId: `prueba-${n + 1}`, createdAt: ago(min), updatedAt: ago(min - 1), description: `[PRUEBA] ${description}`, latitude: lat, longitude: lng,
  status, type, urgency, summary: 'Resumen de prueba.', classifiedBy, zoneUbigeo: '140101', zoneDepartamento: 'Lambayeque', zoneProvincia: 'Chiclayo', zoneDistrito: 'Chiclayo', zoneStatus: 'estimada',
  hasPhoto: false, history: [], reporterLatitude: lat + 0.004, reporterLongitude: lng - 0.003, reporterAccuracy: 30,
}));

http.createServer((req, res) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,PATCH,PUT,OPTIONS' };
  const send = (code, body) => { res.writeHead(code, { 'Content-Type': 'application/json', ...cors }); res.end(JSON.stringify(body)); };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/incidents') return send(200, { items: incidents, nextToken: null, count: incidents.length });
  if (url.pathname === '/reports' && req.method === 'GET') return send(200, { items: reports });
  if (url.pathname === '/authority/reports') {
    if (!req.headers.authorization) return send(401, { error: 'Sin token' });
    return send(200, { items: auth, nextToken: null });
  }
  if (url.pathname.startsWith('/reports/') && req.method === 'PATCH') {
    let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { const id = decodeURIComponent(url.pathname.split('/')[2]); const r = auth.find((x) => x.reportId === id); if (r) Object.assign(r, JSON.parse(b || '{}')); send(200, r ?? {}); });
    return;
  }
  if (url.pathname === '/api/sources/status') return send(200, { items: [] });
  send(404, { error: 'No existe en la API simulada' });
}).listen(PORT, '127.0.0.1', () => console.log(`API simulada en http://127.0.0.1:${PORT}`));
