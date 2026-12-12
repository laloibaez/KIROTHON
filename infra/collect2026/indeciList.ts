/**
 * Paso 1 de INDECI/COEN: listar los PDF 2026 de Lambayeque con la API pública de medios de
 * WordPress del portal (/wp-json/wp/v2/media). Solo metadatos; no descarga PDF.
 *   npx tsx collect2026/indeciList.ts
 */
import { capture, writeOut } from './lib';

const BASE = 'https://portal.indeci.gob.pe/wp-json/wp/v2/media';

export interface MediaItem { id: number; date: string; slug: string; source_url: string }
export interface ListedPdf extends MediaItem {
  file: string;
  docKind: 'preliminar' | 'complementario' | 'informe' | 'otro';
  number: string | null;
  hazardInName: string | null;
  districtInName: string | null;
}

const HAZARD_RE = /(LLUVIAS?-INTENSAS|PRECIPITACIONES[A-Z-]*|INUNDACION[A-Z-]*|HUAICOS?|DERRUMBES?[A-Z-]*|DESBORDE[A-Z-]*|DESLIZAMIENTOS?|ACTIVACION-DE-QUEBRADA[A-Z-]*)/;

export function describe(m: MediaItem): ListedPdf {
  const file = decodeURIComponent(m.source_url.split('/').pop() ?? '');
  const up = file.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const docKind = up.startsWith('REPORTE-PRELIMINAR') ? 'preliminar' : up.startsWith('REPORTE-COMPLEMENTARIO') ? 'complementario' : up.startsWith('INFORME-DE-EMERGENCIA') ? 'informe' : 'otro';
  const number = /N\.?[O°º]?-?(\d{2,6})-/.exec(up)?.[1] ?? null;
  const hz = HAZARD_RE.exec(up)?.[1] ?? null;
  const district = /EN-(?:EL|LOS)-DISTRITOS?-DE-(.+?)-LAMBAYEQUE/.exec(up)?.[1]?.replace(/-/g, ' ') ?? null;
  return { ...m, file, docKind, number, hazardInName: hz ? hz.replace(/-/g, ' ') : null, districtInName: district };
}

async function main() {
  const items: MediaItem[] = [];
  const attempts = [];
  // El portal devuelve menos elementos que per_page (filtra adjuntos después de paginar):
  // se sigue hasta una página vacía o un error 400 (página fuera de rango).
  for (let page = 1; page <= 12; page++) {
    const url = `${BASE}?search=lambayeque&per_page=30&page=${page}&after=2026-01-01T00:00:00&mime_type=application/pdf&_fields=id,date,slug,source_url`;
    const { cap, body } = await capture(url, `indeci/media-page-${page}.json`, { reuse: false, accept: 'application/json' });
    attempts.push({ url, httpStatus: cap.httpStatus, error: cap.error, capturedAt: cap.capturedAt, sha256: cap.sha256 });
    if (!body) break;
    const arr = JSON.parse(body.toString('utf8')) as MediaItem[];
    if (!Array.isArray(arr) || arr.length === 0) break;
    items.push(...arr);
  }
  const listed = items.map(describe);
  writeOut('indeci-media-index.json', { listedAt: new Date().toISOString(), method: 'WordPress REST /wp-json/wp/v2/media?search=lambayeque&mime_type=application/pdf&after=2026-01-01', attempts, count: listed.length, items: listed });
  const by = (k: string) => listed.filter((l) => l.docKind === k).length;
  console.log(`PDF listados: ${listed.length} · preliminar ${by('preliminar')} · complementario ${by('complementario')} · informe ${by('informe')} · otro ${by('otro')}`);
  console.log(`con peligro de los tipos acordados en el nombre: ${listed.filter((l) => l.hazardInName).length}`);
  console.log(`fechas de carga: ${listed.map((l) => l.date).sort()[0]} → ${listed.map((l) => l.date).sort().at(-1)}`);
}

if (require.main === module) main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
