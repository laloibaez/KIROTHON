/**
 * API local de lectura con datos reales reunidos por infra/collect2026 (sin AWS).
 * Mismo contrato que GET /api/incidents y GET /api/incidents/{id} (formato de
 * infra/lambda/ingest/publicView.ts) + `extras` de trazabilidad.
 *
 *   oficial    infra/examples/fuentes-2026/incidents.json (INDECI/COEN)
 *   prensa     mismo archivo (La República, Andina, RPP); nunca como oficial
 *   aviso      mismo archivo (SENAMHI aviso N.º 506), sin punto
 *   historico  infra/examples/sinpad-real/03-recientes-fuera-de-ventana.raw.json, tal cual
 *   demo       un registro de demostración
 *
 *   node scripts/mock-official-api.mjs            # puerto 4021 (PORT para otro)
 *   VITE_API_URL=http://localhost:4021 npx vite
 */
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const infra = path.join(here, '../../infra/examples');
const PORT = Number(process.env.PORT ?? 4021);
const read = (f) => JSON.parse(readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));

const LAYER = 'https://geosinpad.indeci.gob.pe/indeci/rest/services/Emergencias/EMERGENCIAS_SINPAD/MapServer/0';
const title = (s) => s.toLowerCase().replace(/(^|[\s(-])(\p{L})/gu, (_m, a, b) => a + b.toUpperCase());
const limaIso = (ms) => new Date(ms - 5 * 3600e3).toISOString().replace(/\.\d{3}Z$/, '-05:00');

const CONTEXT_LINKS = [
  { institution: 'SENAMHI', title: 'Avisos meteorológicos vigentes — Lambayeque', url: 'https://www.senamhi.gob.pe/main.php?dp=lambayeque&p=aviso-meteorologico-vigente', kind: 'aviso_preventivo' },
  { institution: 'ENFEN', title: 'Comunicados oficiales del ENFEN (El Niño costero)', url: 'https://www.gob.pe/enfen', kind: 'aviso_preventivo' },
];

// ── 2026: oficial, prensa y aviso ──
const fuentes = path.join(infra, 'fuentes-2026', 'incidents.json');
const reunidos = existsSync(fuentes) ? read(fuentes).items.map((i) => ({ ...i, contextLinks: CONTEXT_LINKS })) : [];

// ── Histórico SINPAD: registros tal como llegaron en la captura ──
const capFile = path.join(infra, 'sinpad-real', '03-recientes-fuera-de-ventana.raw.json');
const capMeta = path.join(infra, 'sinpad-real', '03-recientes-fuera-de-ventana.capture.json');
const historicos = existsSync(capFile) ? read(capFile).features.map((f) => {
  const a = f.attributes;
  const meta = read(capMeta);
  const id = `sinpad-${a.IDE_SINPAD}`;
  return {
    incidentId: id, slug: id, category: 'emergencia', title: `${title(a.FENOMENO)} — ${title(a.DISTRITO)}`, district: title(a.DISTRITO), province: title(a.PROVINCIA), departamento: 'Lambayeque',
    ubigeo: a.COD_UBIGEO, lat: f.geometry.y, lng: f.geometry.x, scope: 'punto', precision: 'Punto del registro SINPAD (NUM_POSX/NUM_POSY); método de captura no documentado.', coordEstimated: false,
    locationLabel: `Distrito de ${title(a.DISTRITO)}, provincia de ${title(a.PROVINCIA)} (UBIGEO ${a.COD_UBIGEO})`,
    status: 'sin_datos', statusOriginal: a.FLG_SITUACION, backing: 'registro_oficial', procedencia: 'historico', hazard: 'lluvias',
    summary: `Registro SINPAD n.º ${a.IDE_SINPAD} — ${a.FENOMENO}.`, whatIsHappening: 'Registro histórico: ocurrió en la fecha indicada y no describe la situación actual.',
    eventDate: limaIso(a.FECHA), publishedAt: meta.capturedAt, retrievedAt: meta.capturedAt,
    sources: [{ id: `sinpad#${a.IDE_SINPAD}`, institution: 'INDECI · SINPAD', title: `Registro SINPAD n.º ${a.IDE_SINPAD} — ${a.FENOMENO}`, url: `${LAYER}/query?where=${encodeURIComponent(`IDE_SINPAD=${a.IDE_SINPAD}`)}&outFields=*&f=html`, originalId: String(a.IDE_SINPAD), date: limaIso(a.FECHA), retrievedAt: meta.capturedAt, lastSuccessAt: meta.capturedAt, description: 'Registro de emergencia SINPAD.', recordType: 'historico', isSimulated: false }],
    citizenObservations: [], relatedIncidentIds: [], contextLinks: CONTEXT_LINKS, correlation: null,
    history: [{ date: limaIso(a.FECHA), event: `INDECI registra la emergencia ${a.IDE_SINPAD}.` }],
  };
}) : [];

const demo = {
  incidentId: 'demo-pimentel-aviso', slug: 'demo-pimentel-aviso', category: 'aviso', title: 'Aviso preventivo de oleaje — Pimentel (demo)', district: 'Pimentel', province: 'Chiclayo', departamento: 'Lambayeque',
  lat: -6.8367, lng: -79.9344, scope: 'distrito', precision: 'Ejemplo sin fuente', locationLabel: 'Pimentel, Chiclayo, Lambayeque', status: 'activo', backing: 'sin_corroboracion',
  procedencia: 'demo', summary: 'Registro de demostración. No corresponde a un aviso real.', whatIsHappening: 'Registro de demostración.',
  eventDate: '2026-12-10T09:00:00-05:00', publishedAt: '2026-12-10T10:00:00-05:00', retrievedAt: '2026-12-10T10:00:00-05:00', sources: [], citizenObservations: [], relatedIncidentIds: [], history: [],
};

const ALL = [...reunidos, ...historicos, demo];
const HEAVY = ['sources', 'citizenObservations', 'relatedIncidentIds', 'history', 'contextLinks', 'correlation', 'whatIsHappening', 'coenRef', 'coenUrl', 'extras'];
const summary = (i) => {
  const s = Object.fromEntries(Object.entries(i).filter(([k]) => !HEAVY.includes(k)));
  return { ...s, isDemo: i.procedencia === 'demo', sourceCount: i.sources.length, sourceInstitution: i.sources[0]?.institution ?? null, sourceOriginalId: i.sources[0]?.originalId ?? null };
};
const send = (res, status, body) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' }); res.end(JSON.stringify(body)); };

http.createServer((req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (req.method === 'OPTIONS') return send(res, 204, {});
  if (url.pathname === '/api/incidents') {
    const dept = url.searchParams.get('dept');
    const items = ALL.filter((i) => !dept || i.departamento === dept).map(summary);
    return send(res, 200, { items, count: items.length, nextToken: null });
  }
  const m = /^\/api\/incidents\/([^/]+)$/.exec(url.pathname);
  if (m) {
    const item = ALL.find((i) => i.incidentId === decodeURIComponent(m[1]));
    return item ? send(res, 200, { ...summary(item), ...item }) : send(res, 404, { error: 'Incidente no encontrado' });
  }
  send(res, 404, { error: 'Ruta no encontrada' });
}).listen(PORT, () => console.log(`API local (datos reunidos) en http://localhost:${PORT} · ${reunidos.length} reunidos, ${historicos.length} históricos, 1 demo`));
