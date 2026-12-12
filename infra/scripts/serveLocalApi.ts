/**
 * serveLocalApi.ts — API pública local sobre el almacén JSON de la ingesta.
 * Mismo contrato que API Gateway (GET /api/incidents, GET /api/incidents/{id}) más
 * GET /api/sources/status. Permite que el mapa muestre los datos reales hoy, sin AWS.
 *
 * Uso: npx tsx scripts/serveLocalApi.ts            (puerto 4020; PORT para otro)
 *      TRAMA_SHOW_DEMO=true npx tsx scripts/serveLocalApi.ts   (incluye datos demo)
 * Frontend: cd ../frontend && npm run dev:real     (VITE_API_URL=http://localhost:4020)
 */
import * as http from 'http';
import { JsonFileStore } from '../lambda/ingest/store';
import { detail, isVisible, summary } from '../lambda/ingest/publicView';
import { windowDays } from '../lambda/ingest/config';
import { LOCAL_STORE } from './runIngestLocal';

const PORT = Number(process.env.PORT ?? 4020);
const store = new JsonFileStore(LOCAL_STORE);

const send = (res: http.ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
};

async function visibleIncidents() {
  const since = new Date(Date.now() - windowDays() * 86_400_000).toISOString().slice(0, 10);
  return (await store.list('incidents'))
    .filter(isVisible)
    .filter((i) => i.procedencia === 'demo' || String(i.eventDate ?? '').slice(0, 10) >= since)
    .sort((a, b) => String(b.eventDate).localeCompare(String(a.eventDate)));
}

http.createServer(async (req, res) => {
  try {
    if (req.method === 'OPTIONS') return send(res, 204, {});
    if (req.method !== 'GET') return send(res, 405, { error: 'Método no permitido' });
    const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);

    if (url.pathname === '/api/incidents') {
      const dept = url.searchParams.get('dept');
      const category = url.searchParams.get('category');
      const limit = Math.min(Math.max(Number(url.searchParams.get('limit') ?? 50) || 50, 1), 100);
      const offset = Number(Buffer.from(url.searchParams.get('nextToken') ?? '', 'base64url').toString() || 0);
      const all = (await visibleIncidents()).filter((i) => (!dept || i.departamento === dept) && (!category || i.category === category));
      const page = all.slice(offset, offset + limit);
      const next = offset + limit < all.length ? Buffer.from(String(offset + limit)).toString('base64url') : null;
      return send(res, 200, { items: page.map(summary), count: page.length, nextToken: next });
    }

    const m = /^\/api\/incidents\/([^/]+)$/.exec(url.pathname);
    if (m) {
      const id = decodeURIComponent(m[1]);
      const item = (await visibleIncidents()).find((i) => i.incidentId === id || i.slug === id);
      return item ? send(res, 200, detail(item)) : send(res, 404, { error: 'Incidente no encontrado' });
    }

    if (url.pathname === '/api/sources/status') {
      const runs = (await store.list('sourceRecords')).filter((r) => String(r.sourceKey).startsWith('run#'));
      return send(res, 200, { items: runs.map((r) => ({ source: r.source, lastSuccessAt: r.lastSuccessAt, lastAttemptAt: r.lastAttemptAt, lastAttemptOutcome: r.lastAttemptOutcome, message: r.lastAttemptMessage })) });
    }
    return send(res, 404, { error: 'Ruta no encontrada' });
  } catch (e) {
    console.error('serveLocalApi:', e instanceof Error ? e.message : e);
    return send(res, 500, { error: 'Error interno del servidor' });
  }
}).listen(PORT, () => console.log(`API local de Trama en http://localhost:${PORT} · almacén ${LOCAL_STORE}`));
