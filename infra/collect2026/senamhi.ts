/**
 * SENAMHI · dos productos, independientes entre sí:
 *  1. Aviso meteorológico N.º 506 (aviso preventivo, NO es un evento ocurrido): número, nivel máximo,
 *     título, emisión, vigencia y si Lambayeque figura entre los departamentos de posible afectación.
 *  2. Estaciones de Lambayeque (contexto): lista embebida en la página pública y la última lectura
 *     de cada estación hidrológica de los ríos La Leche, Motupe, Chancay-Lambayeque y Zaña.
 *   npx tsx collect2026/senamhi.ts
 */
import { capture, htmlText, writeOut, type SourceReport } from './lib';

const AVISO_URL = 'https://www.senamhi.gob.pe/main.php?dp=lambayeque&p=aviso-meteorologico-detalle&a=2026&b=506&c=022&d=SENA';
const ESTACIONES_URL = 'https://www.senamhi.gob.pe/main.php?dp=lambayeque&p=estaciones';
const GRAF = (cod: string) => `https://www.senamhi.gob.pe/mapas/mapa-estaciones-ms/map_red_graf.php?cod=${encodeURIComponent(cod)}`;

const ent = (s: string) => s.replace(/&deg;/g, '°').replace(/&oacute;/g, 'ó').replace(/&Oacute;/g, 'Ó').replace(/&aacute;/g, 'á').replace(/&eacute;/g, 'é').replace(/&iacute;/g, 'í').replace(/&uacute;/g, 'ú').replace(/&ntilde;/g, 'ñ').replace(/&Ntilde;/g, 'Ñ');

async function aviso(report: SourceReport) {
  const { cap, body } = await capture(AVISO_URL, 'senamhi/aviso-506.html', { reuse: false });
  report.attempts.push({ url: AVISO_URL, httpStatus: cap.httpStatus, error: cap.error, capturedAt: cap.capturedAt });
  if (!body) return null;
  const html = body.toString('utf8');
  const start = html.indexOf('Aviso N&deg;506');
  const end = html.indexOf('Aviso N&deg;507', start + 10);
  const block = start >= 0 ? html.slice(start, end > start ? end : undefined) : '';
  const t = ent(htmlText(block)).replace(/\s+/g, ' ');
  const head = /Aviso N°506\s+(ROJO|NARANJA|AMARILLO)\s+([A-ZÁÉÍÓÚÑ ]+?)\s+Fecha de emisión:\s*([^I]+?)\s+Inicio del evento:\s*(.+?)\s+Fecha de emisión:.*?Fin del evento:\s*(.+?)\s+Periodo de vigencia del aviso:\s*(\d+ horas)/.exec(t);
  const days = [...block.matchAll(/DEPARTAMENTOS DE POSIBLE AFECTACI&Oacute;N:[\s\S]*?<\/p>/g)].map((m) => [...m[0].matchAll(/data-dep="\d+">([^<]+)</g)].map((x) => x[1].trim()));
  const lambayequeDays = days.map((d) => d.includes('LAMBAYEQUE'));
  const shapes = [...new Set([...block.matchAll(/href="(https:\/\/idesep\.senamhi\.gob\.pe\/geoserver\/g_aviso\/ows\?[^"]+qry:506_\d_2026[^"]*)"/g)].map((m) => m[1].replace(/&amp;/g, '&')))];
  const costaNorte = /En la costa norte,([^.]+\.)/.exec(t)?.[1]?.trim() ?? null;
  return {
    id: 'senamhi-aviso-506-2026',
    number: '506',
    maxLevel: head?.[1] ?? null,
    title: head?.[2]?.trim() ?? null,
    emitted: head?.[3]?.trim() ?? null,
    start: head?.[4]?.trim() ?? null,
    end: head?.[5]?.trim() ?? null,
    duration: head?.[6] ?? null,
    statementCostaNorte: costaNorte ? `En la costa norte,${costaNorte}` : null,
    departmentsByDay: days,
    lambayequeListed: lambayequeDays,
    shapes,
    url: AVISO_URL,
    capture: { capturedAt: cap.capturedAt, sha256: cap.sha256, bytes: cap.bytes },
    note: 'Nivel máximo del aviso. El nivel que aplica a cada zona de Lambayeque está en la capa cartográfica (shape) y no se interpreta aquí.',
  };
}

async function estaciones(report: SourceReport) {
  const { cap, body } = await capture(ESTACIONES_URL, 'senamhi/estaciones-lambayeque.html', { reuse: false });
  report.attempts.push({ url: ESTACIONES_URL, httpStatus: cap.httpStatus, error: cap.error, capturedAt: cap.capturedAt });
  if (!body) return { list: [], readings: [] };
  const html = body.toString('utf8');
  const m = /"puntos"\s*:\s*(\[[\s\S]*?\])\s*[,}]/.exec(html);
  const list = (m ? (JSON.parse(m[1]) as Array<{ nom: string; cate: string; lat: number; lon: number; ico: string; cod: string; estado: string }>) : []);
  // Todas las estaciones hidrológicas de la lista (en Lambayeque la página solo publica dos).
  const wanted = list.filter((s) => s.ico === 'H');
  const readings = [];
  for (const s of wanted) {
    const url = GRAF(s.cod);
    const r = await capture(url, `senamhi/estacion-${s.cod}.html`, { reuse: false });
    report.attempts.push({ url, httpStatus: r.cap.httpStatus, error: r.cap.error, capturedAt: r.cap.capturedAt });
    const page = r.body ? r.body.toString('utf8') : '';
    // Tabla de datos: filas <tr> con fecha/hora y valores numéricos.
    const rows = [...page.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)]
      .map((x) => [...x[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => htmlText(c[1])))
      .filter((c) => c.length >= 2);
    const header = rows.find((c) => c.some((v) => /FECHA|HORA|NIVEL|CAUDAL|PRECIP/i.test(v))) ?? null;
    const data = rows.filter((c) => /^\d{4}[-/]\d{2}[-/]\d{2}|^\d{2}[-/]\d{2}[-/]\d{4}/.test(c[0]));
    readings.push({
      cod: s.cod, nombre: s.nom, categoria: s.cate, estado: s.estado, lat: s.lat, lon: s.lon,
      url, httpStatus: r.cap.httpStatus, capturedAt: r.cap.capturedAt, sha256: r.cap.sha256,
      header, last: data.length ? data[data.length - 1] : null, rowsRead: data.length,
      note: data.length ? 'Última fila de la tabla publicada.' : /challenges\.cloudflare\.com\/turnstile/.test(page)
        ? 'La página de datos exige un desafío Cloudflare Turnstile: no se puede leer desde un script y Trama no lo evita. Solo enlace.'
        : 'La página no trae una tabla de datos legible desde un script.',
    });
  }
  return { list, readings };
}

async function main() {
  const avisoReport: SourceReport = { source: 'senamhi-aviso', institution: 'SENAMHI', procedencia: 'aviso', accessible: false, method: 'Página de detalle del aviso (HTML)', attempts: [], saved: 0, dateRange: null, notes: [] };
  const estReport: SourceReport = { source: 'senamhi-estaciones', institution: 'SENAMHI', procedencia: 'contexto', accessible: false, method: 'Lista de estaciones embebida en la página pública y página de datos de cada estación', attempts: [], saved: 0, dateRange: null, notes: [] };
  let a = null, e = { list: [] as unknown[], readings: [] as Array<{ rowsRead: number; last: string[] | null; capturedAt: string }> };
  try { a = await aviso(avisoReport); } catch (err) { avisoReport.notes.push(`Error: ${err instanceof Error ? err.message : err}`); }
  try { e = await estaciones(estReport); } catch (err) { estReport.notes.push(`Error: ${err instanceof Error ? err.message : err}`); }
  avisoReport.accessible = Boolean(a?.maxLevel);
  avisoReport.saved = a?.maxLevel ? 1 : 0;
  avisoReport.dateRange = a?.maxLevel ? ['2026-12-09', '2026-12-11'] : null;
  estReport.accessible = e.list.length > 0;
  estReport.saved = e.readings.filter((r) => r.rowsRead > 0).length;
  estReport.notes.push(`${e.list.length} estaciones en la lista; ${e.readings.length} hidrológicas de los ríos pedidos; ${estReport.saved} con lectura legible.`);
  writeOut('senamhi.json', { aviso: a, estaciones: e, reports: [avisoReport, estReport] });
  console.log(JSON.stringify({ aviso: a && { maxLevel: a.maxLevel, title: a.title, emitted: a.emitted, start: a.start, end: a.end, lambayeque: a.lambayequeListed, shapes: a.shapes.length }, estaciones: e.readings.map((r) => ({ ...r, header: undefined })) }, null, 1));
}
main().catch((e) => { console.error(e); process.exit(1); });
