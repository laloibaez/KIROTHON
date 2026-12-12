/**
 * Servidor simulado del contrato público de Trama (solo para pruebas locales).
 *   GET /api/incidents       → { items, count, nextToken }  (dept, category, limit, nextToken)
 *   GET /api/incidents/{id}  → detalle o 404
 *
 * Incluye un incidente (pucusana-test-2026-12-10) que NO existe en demoData.ts.
 * Pagina de a 2 elementos para ejercitar nextToken.
 * Uso: node scripts/mock-api.mjs [puerto]   (por defecto 4010)
 *   MOCK_FAIL=1 hace que ambas rutas respondan 500.
 */
import http from 'node:http';

const PORT = Number(process.argv[2] ?? 4010);
const PAGE = 2;

const ISO = '2026-12-10T09:00:00-05:00';
const base = (o) => ({
  slug: o.incidentId,
  departamento: 'Lambayeque',
  province: 'Chiclayo',
  status: 'sin_datos',
  backing: 'registro_oficial',
  eventDate: ISO,
  publishedAt: ISO,
  retrievedAt: ISO,
  ...o,
});

const DETAILS = [
  base({
    incidentId: 'sana-2026-12-07',
    category: 'emergencia',
    title: 'Lluvias intensas — Saña',
    district: 'Saña',
    lat: -6.8977, lng: -79.5945,
    locationLabel: 'Distrito de Saña, provincia de Chiclayo, Lambayeque',
    summary: 'Resumen de Saña desde la API.',
    whatIsHappening: 'Detalle de Saña desde la API.',
    coenRef: 'Reporte COEN-INDECI n.º 1222',
    coenUrl: 'https://portal.indeci.gob.pe/emergencias/reporte-preliminar-n-1222-7-12-2026-coen-indeci-1130-horas-lluvias-intensas-en-el-distrito-de-sana-lambayeque/',
    sources: [{ id: 'src-coen-1222', institution: 'COEN-INDECI', title: 'Reporte Preliminar n.º 1222', url: 'https://portal.indeci.gob.pe/', date: ISO, publishedAt: ISO, retrievedAt: ISO, description: 'Registro oficial archivado.', isSimulated: false }],
    citizenObservations: [{ id: 'o1', author: 'Vecino A (simulado)', date: ISO, text: 'Observación simulada.', isSimulated: true }],
    relatedIncidentIds: [],
    history: [{ date: ISO, event: 'Publicado.' }],
  }),
  // ID ausente de demoData.ts
  base({
    incidentId: 'pucusana-test-2026-12-10',
    category: 'aviso',
    title: 'Aviso de prueba — Monsefú',
    district: 'Monsefú',
    lat: -6.8785, lng: -79.8734,
    locationLabel: 'Distrito de Monsefú, provincia de Chiclayo, Lambayeque',
    status: 'activo',
    backing: 'sin_corroboracion',
    summary: 'Resumen del incidente de prueba.',
    whatIsHappening: 'Detalle del incidente de prueba (solo existe en la API simulada).',
    sources: [{ id: 'src-test', institution: 'SENAMHI', title: 'Aviso de prueba', url: 'https://www.senamhi.gob.pe/', date: ISO, publishedAt: ISO, retrievedAt: ISO, description: 'Fuente simulada.', isSimulated: true }],
    citizenObservations: [],
    relatedIncidentIds: [],
    history: [{ date: ISO, event: 'Incidente de prueba cargado.' }],
  }),
  base({
    incidentId: 'jayanca-2026-12-09',
    category: 'pendiente',
    title: 'Aporte ciudadano pendiente — Jayanca',
    district: 'Jayanca',
    province: 'Lambayeque',
    lat: -6.4047, lng: -79.8033,
    locationLabel: 'Distrito de Jayanca, provincia de Lambayeque, Lambayeque',
    backing: 'sin_corroboracion',
    summary: 'Aporte simulado.',
    whatIsHappening: 'Aporte simulado.',
    sources: [], citizenObservations: [], relatedIncidentIds: [], history: [],
  }),
];

const SUMMARY_KEYS = ['incidentId','slug','category','title','district','province','departamento','lat','lng','locationLabel','status','backing','summary','eventDate','publishedAt','retrievedAt'];
const toSummary = (d) => Object.fromEntries(SUMMARY_KEYS.map((k) => [k, d[k]]));

const send = (res, code, body) => {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
  res.end(JSON.stringify(body));
};

http.createServer((req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (req.method === 'OPTIONS') return send(res, 204, {});
  if (process.env.MOCK_FAIL) return send(res, 500, { error: 'fallo simulado' });

  if (url.pathname === '/api/incidents') {
    const dept = url.searchParams.get('dept');
    const category = url.searchParams.get('category');
    let rows = DETAILS.filter((d) => (!dept || d.departamento === dept) && (!category || d.category === category));
    const offset = Number(Buffer.from(url.searchParams.get('nextToken') ?? '', 'base64url').toString() || 0);
    const page = rows.slice(offset, offset + PAGE);
    const next = offset + PAGE < rows.length ? Buffer.from(String(offset + PAGE)).toString('base64url') : null;
    return send(res, 200, { items: page.map(toSummary), count: page.length, nextToken: next });
  }

  const m = url.pathname.match(/^\/api\/incidents\/(.+)$/);
  if (m) {
    const id = decodeURIComponent(m[1]);
    const d = DETAILS.find((x) => x.incidentId === id || x.slug === id);
    return d ? send(res, 200, d) : send(res, 404, { error: 'Incidente no encontrado' });
  }
  send(res, 404, { error: 'ruta no encontrada' });
}).listen(PORT, () => console.log(`mock-api escuchando en http://localhost:${PORT}`));
