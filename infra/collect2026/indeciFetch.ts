/**
 * Paso 2 de INDECI/COEN: descarga los PDF listados (tipos acordados) y el informe N.º 1012 de
 * Olmos por URL directa; guarda original + captura (fecha, SHA-256) y el texto extraído.
 *   npx tsx collect2026/indeciFetch.ts
 */
import { writeFileSync, existsSync, readFileSync } from 'fs';
import * as path from 'path';
import { capture, RAW_DIR, readOut, writeOut } from './lib';
import { describe, type ListedPdf } from './indeciList';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const pdfParse = require('pdf-parse') as (b: Buffer) => Promise<{ text: string; numpages: number }>;

export const OLMOS_1012 =
  'https://portal.indeci.gob.pe/wp-content/uploads/2026/03/INFORME-DE-EMERGENCIA-N.%C2%BA-1012-19ABR2026-LLUVIAS-INTENSAS-EN-EL-DISTRITO-DE-OLMOS-LAMBAYEQUE-2.pdf';

export interface FetchedPdf extends ListedPdf {
  capture: { url: string; httpStatus: number | null; capturedAt: string; sha256: string | null; bytes: number; error?: string };
  textFile: string | null;
  pages: number | null;
  /** Otras cargas del mismo número de reporte (se descarga solo la más reciente). */
  duplicates: string[];
  listedBy: 'api-medios' | 'url-directa';
}

async function main() {
  const index = readOut<{ items: ListedPdf[] }>('indeci-media-index.json');
  if (!index) throw new Error('Falta indeci-media-index.json: ejecuta indeciList.ts primero.');
  const wanted = index.items.filter((i) => i.hazardInName && i.docKind !== 'otro');
  // Un número de reporte puede subirse varias veces (-1, -2…): se toma la carga más reciente.
  const byNumber = new Map<string, ListedPdf[]>();
  for (const w of wanted) {
    const k = `${w.docKind}#${w.number ?? w.file}`;
    byNumber.set(k, [...(byNumber.get(k) ?? []), w]);
  }
  const list: Array<ListedPdf & { duplicates: string[]; listedBy: FetchedPdf['listedBy'] }> = [...byNumber.values()].map((g) => {
    const s = [...g].sort((a, b) => b.date.localeCompare(a.date));
    return { ...s[0], duplicates: s.slice(1).map((x) => x.source_url), listedBy: 'api-medios' };
  });
  list.push({ ...describe({ id: 0, date: '', slug: '', source_url: OLMOS_1012 }), duplicates: [], listedBy: 'url-directa' });

  const out: FetchedPdf[] = [];
  for (const item of list) {
    const name = `indeci/pdf/${item.file.replace(/[^\w.-]+/g, '_')}`;
    const { cap, body } = await capture(item.source_url, name, { accept: 'application/pdf' });
    let textFile: string | null = null;
    let pages: number | null = null;
    if (body && /pdf/i.test(cap.contentType ?? 'pdf')) {
      const txt = `${name}.txt`;
      const abs = path.join(RAW_DIR, txt);
      try {
        if (!existsSync(abs)) {
          const r = await pdfParse(body);
          writeFileSync(abs, r.text, 'utf8');
          pages = r.numpages;
        } else {
          pages = (readFileSync(abs, 'utf8').match(/P á g i n a \d+ \| (\d+)/) ?? [])[1] ? Number(RegExp.$1) : null;
        }
        textFile = txt;
      } catch (e) {
        console.error(`texto no extraído de ${item.file}: ${e instanceof Error ? e.message : e}`);
      }
    }
    out.push({ ...item, capture: { url: cap.url, httpStatus: cap.httpStatus, capturedAt: cap.capturedAt, sha256: cap.sha256, bytes: cap.bytes, error: cap.error }, textFile, pages });
    console.log(`${cap.httpStatus ?? 'ERR'} ${item.docKind} ${item.number ?? '?'} ${item.districtInName ?? ''} ${cap.sha256?.slice(0, 12) ?? cap.error}`);
  }
  writeOut('indeci-pdfs.json', { fetchedAt: new Date().toISOString(), count: out.length, items: out });
}

if (require.main === module) main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
