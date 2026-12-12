/**
 * Fuentes en vivo que el navegador no puede leer (sin CORS): IGP, INDECI·COEN y prensa.
 * Cada lector falla aislado. Los analizadores son funciones puras (se prueban con respuestas guardadas).
 */
import { createHash } from 'node:crypto';
import { findPlaceIn, nearestPlace, norm } from './places';

export type Severity = 'high' | 'amber' | 'neutral';
export interface LiveAlert {
  id: string; kind: 'sismo' | 'lluvia' | 'evento' | 'prensa' | 'emergencia'; severity: Severity;
  title: string; summary?: string; lat: number | null; lng: number | null; place?: string;
  precision: 'exacta' | 'aproximada' | 'sin_ubicacion'; time?: string; source: string; url?: string; metric?: string;
}
export interface SourceState { id: string; name: string; ok: boolean; count: number; message?: string }

const sha = (s: string) => createHash('sha1').update(s).digest('hex').slice(0, 12);
const UA = 'Mozilla/5.0 (compatible; TramaBot/1.0) trama-hackathon';

export function decodeEntities(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_m, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&nbsp;/g, ' ').replace(/&aacute;/g, 'á').replace(/&eacute;/g, 'é').replace(/&iacute;/g, 'í').replace(/&oacute;/g, 'ó').replace(/&uacute;/g, 'ú').replace(/&ntilde;/g, 'ñ');
}
const text = (s: string) => decodeEntities(s).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

async function getText(url: string, ms = 8000): Promise<string> {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: '*/*', 'Accept-Language': 'es-PE,es;q=0.9' }, signal: AbortSignal.timeout(ms) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

// ─── Prensa (Google Noticias, RSS público) ───
const HAZARD_WORDS = /(lluvia|lluvias|huaico|huaycos|inundaci|desborde|aniego|el ni[nñ]o|derrumbe|deslizamiento|aluvi|riada|temporal|friaje|oleaje|tsunami|sismo|temblor)/i;
const SERIOUS_WORDS = /(estado de emergencia|declaran|fallecid|muert|damnificad|desaparecid|evacu|colaps|alerta roja|alerta naranja)/i;

export function parseNewsRss(xml: string, now = new Date(), maxAgeDays = 3): LiveAlert[] {
  const out: LiveAlert[] = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const it = m[1];
    const rawTitle = text(/<title>([\s\S]*?)<\/title>/.exec(it)?.[1] ?? '');
    const link = decodeEntities(/<link>([\s\S]*?)<\/link>/.exec(it)?.[1] ?? '').trim();
    const pub = /<pubDate>([\s\S]*?)<\/pubDate>/.exec(it)?.[1]?.trim();
    const outlet = text(/<source[^>]*>([\s\S]*?)<\/source>/.exec(it)?.[1] ?? '');
    if (!rawTitle || !link || !HAZARD_WORDS.test(rawTitle)) continue;
    const t = pub ? new Date(pub) : null;
    if (t && Number.isFinite(t.getTime()) && now.getTime() - t.getTime() > maxAgeDays * 86_400_000) continue;
    const title = outlet && rawTitle.endsWith(` - ${outlet}`) ? rawTitle.slice(0, -(outlet.length + 3)) : rawTitle;
    const place = findPlaceIn(title);
    out.push({
      id: `prensa:${sha(link)}`, kind: 'prensa', severity: SERIOUS_WORDS.test(title) ? 'amber' : 'neutral',
      title, summary: `Titular publicado por ${outlet || 'un medio'}. Es una noticia, no un dato oficial: abre la fuente para leerla completa.`,
      lat: place?.lat ?? null, lng: place?.lng ?? null, place: place?.departamento,
      precision: place ? 'aproximada' : 'sin_ubicacion',
      time: t && Number.isFinite(t.getTime()) ? t.toISOString() : undefined, source: outlet || 'Prensa', url: link,
    });
  }
  return out.slice(0, 25);
}
export async function fetchNews(): Promise<LiveAlert[]> {
  const q = '(lluvias OR huaico OR inundación OR desborde OR "El Niño costero" OR derrumbe) Perú when:3d';
  return parseNewsRss(await getText(`https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=es-419&gl=PE&ceid=PE:es-419`));
}

// ─── IGP: sismos reportados ───
interface IgpRow { codigo?: string; fecha_local?: string; hora_local?: string; latitud?: string | number; longitud?: string | number; magnitud?: string | number; profundidad?: string | number; referencia?: string; intensidad?: string }
const n = (v: unknown) => { const x = typeof v === 'string' ? Number(v.replace(',', '.')) : typeof v === 'number' ? v : NaN; return Number.isFinite(x) ? x : null; };

export function parseIgp(rows: unknown, now = new Date(), maxAgeDays = 7): LiveAlert[] {
  const list: IgpRow[] = Array.isArray(rows) ? rows : Array.isArray((rows as { data?: unknown })?.data) ? (rows as { data: IgpRow[] }).data : [];
  const out: LiveAlert[] = [];
  for (const r of list) {
    const lat = n(r.latitud), lng = n(r.longitud), mag = n(r.magnitud);
    if (lat === null || lng === null || mag === null || !r.fecha_local) continue;
    const d = /^(\d{4})-(\d{2})-(\d{2})/.exec(r.fecha_local);
    const dm = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(r.fecha_local);
    const iso = d ? `${d[1]}-${d[2]}-${d[3]}` : dm ? `${dm[3]}-${dm[2]}-${dm[1]}` : null;
    if (!iso) continue;
    const when = new Date(`${iso}T${(r.hora_local ?? '00:00:00').slice(0, 8)}-05:00`);
    if (!Number.isFinite(when.getTime()) || now.getTime() - when.getTime() > maxAgeDays * 86_400_000) continue;
    const depth = n(r.profundidad);
    out.push({
      id: `igp:${r.codigo ?? sha(`${iso}${r.hora_local}${lat}${lng}`)}`, kind: 'sismo',
      severity: mag >= 6 ? 'high' : mag >= 4.5 ? 'amber' : 'neutral', title: `Sismo de magnitud ${mag}`,
      summary: `${r.referencia ? `${r.referencia}. ` : ''}${depth !== null ? `Profundidad ${Math.round(depth)} km. ` : ''}${r.intensidad ? `Intensidad: ${r.intensidad}. ` : ''}Reporte del Instituto Geofísico del Perú.`,
      lat, lng, place: nearestPlace(lat, lng).place.departamento, precision: 'exacta', time: when.toISOString(), source: 'IGP',
      url: 'https://ultimosismo.igp.gob.pe/', metric: `M ${mag}${depth !== null ? ` · ${Math.round(depth)} km` : ''}`,
    });
  }
  return out;
}
export async function fetchIgp(now = new Date()): Promise<LiveAlert[]> {
  const year = new Date(now.getTime() - 5 * 3600_000).getUTCFullYear();
  return parseIgp(JSON.parse(await getText(`https://ultimosismo.igp.gob.pe/api/ultimo-sismo/ajaxb/${year}`)), now);
}

// ─── INDECI · COEN ───
const COEN_BASE = 'https://portal.indeci.gob.pe/emergencias/';
const SEVERE = /(huaico|inundaci|desborde|aluvi|deslizamiento|derrumbe|colapso|riada)/i;

export function parseCoenListing(html: string, now = new Date(), maxAgeDays = 10): LiveAlert[] {
  const seen = new Set<string>(); const out: LiveAlert[] = [];
  for (const m of html.matchAll(/<a\b[^>]*href=["'](https:\/\/portal\.indeci\.gob\.pe\/emergencias\/[^"'#?]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const url = m[1];
    if (url === COEN_BASE || seen.has(url)) continue;
    const slug = url.slice(COEN_BASE.length);
    const dm = /-(\d{1,2})-(\d{1,2})-(20\d{2})-/.exec(slug);
    let title = text(m[2]);
    if (title.length < 12) title = slug.replace(/-/g, ' ').replace(/\/$/, '');
    const reportNo = /n[-.\s]*(?:o-?)?(\d{3,6})/i.exec(slug)?.[1];
    if (!dm || !HAZARD_WORDS.test(title + ' ' + slug.replace(/-/g, ' '))) continue;
    const when = new Date(`${dm[3]}-${dm[2].padStart(2, '0')}-${dm[1].padStart(2, '0')}T12:00:00-05:00`);
    if (!Number.isFinite(when.getTime()) || now.getTime() - when.getTime() > maxAgeDays * 86_400_000) continue;
    seen.add(url);
    const place = findPlaceIn(`${title} ${norm(slug.replace(/-/g, ' '))}`);
    out.push({
      id: `coen:${reportNo ?? sha(url)}`, kind: 'emergencia', severity: SEVERE.test(title) ? 'high' : 'amber',
      title, summary: 'Reporte del Centro de Operaciones de Emergencia Nacional (COEN-INDECI). La ubicación en el mapa es el centro del lugar nombrado, no el punto exacto. Abre el reporte para ver cifras y estado.',
      lat: place?.lat ?? null, lng: place?.lng ?? null, place: place?.departamento,
      precision: place ? 'aproximada' : 'sin_ubicacion', time: when.toISOString(), source: 'INDECI · COEN', url,
    });
  }
  return out.slice(0, 40);
}
export async function fetchCoen(): Promise<LiveAlert[]> { return parseCoenListing(await getText(COEN_BASE, 10000)); }

export async function fetchAll(): Promise<{ items: LiveAlert[]; sources: SourceState[] }> {
  const jobs = [
    { id: 'igp', name: 'IGP', run: () => fetchIgp() },
    { id: 'coen', name: 'INDECI · COEN', run: fetchCoen },
    { id: 'prensa', name: 'Prensa', run: fetchNews },
  ];
  const res = await Promise.allSettled(jobs.map((j) => j.run()));
  const items: LiveAlert[] = [];
  const sources = res.map((r, i): SourceState => {
    const j = jobs[i];
    if (r.status === 'fulfilled') { items.push(...r.value); return { id: j.id, name: j.name, ok: true, count: r.value.length }; }
    return { id: j.id, name: j.name, ok: false, count: 0, message: r.reason instanceof Error ? r.reason.message : 'sin respuesta' };
  });
  return { items, sources };
}
