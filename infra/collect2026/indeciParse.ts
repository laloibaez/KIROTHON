/**
 * Paso 3 de INDECI/COEN: extrae del texto de cada PDF solo lo que afirma.
 *   npx tsx collect2026/indeciParse.ts
 *
 * Reglas:
 *  - Encabezado, «Hechos» y «Ubicación» se leen con patrones fijos; si no calzan, el campo queda vacío.
 *  - Cuadro de daños: se interpreta SOLO si tiene una etiqueta y un valor (sin ambigüedad de columnas).
 *    Con varias columnas, el texto extraído pierde la estructura: se marca «no interpretado».
 *  - Las fechas de las fotos del anexo se comparan con la fecha del hecho y la diferencia se registra
 *    sin resolverla.
 */
import { readFileSync } from 'fs';
import * as path from 'path';
import { RAW_DIR, readOut, writeOut, fold, titleCase } from './lib';
import type { FetchedPdf } from './indeciFetch';

export interface CoenReportRecord {
  sourceKey: string;
  docKind: 'preliminar' | 'complementario' | 'informe';
  number: string;
  reportDate: string | null;      // ISO Lima
  reportSeq: string | null;       // «Reporte N.º 3» / «Informe N.° 2»
  heading: string | null;
  hazardOriginal: string | null;
  district: string | null;
  provincia: string | null;
  departamento: string | null;
  sinpadIds: string[];
  /** Lugares nombrados en la tabla de ubicación (sector, centro poblado…). Sin coordenadas. */
  places: string[];
  sinpadStatement: string | null;
  occurrenceDate: string | null;  // ISO Lima
  occurrenceRaw: string | null;
  description: string | null;
  damages: string[];
  damagesNote: string | null;
  context: string[];
  closure: string | null;
  decree: string | null;
  citedReports: string[];
  photoDates: string[];
  discrepancies: string[];
  pdf: { url: string; sha256: string | null; capturedAt: string; bytes: number; duplicates: string[]; listedBy: string };
  parseWarnings: string[];
}

const HEADER_NOISE = /Distribución:|CENTRO DE OPERACIONES DE EMERGENCIA|Centro de Operaciones de Emergencia Nacional\s*$|Av\. El Sol|Tel\. \+511|COEN Perú|P á g i n a/;
const MONTHS: Record<string, string> = { ENE: '01', FEB: '02', MAR: '03', ABR: '04', MAY: '05', JUN: '06', JUL: '07', AGO: '08', SET: '09', SEP: '09', OCT: '10', NOV: '11', DIC: '12' };
const p2 = (s: string) => s.padStart(2, '0');
export const dmyIso = (dmy: string, hm = '00:00') => {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(dmy.trim());
  return m ? `${m[3]}-${p2(m[2])}-${p2(m[1])}T${p2(hm.split(':')[0])}:${hm.split(':')[1] ?? '00'}:00-05:00` : null;
};

/** Texto entre dos marcadores (o hasta el final). */
function section(lines: string[], start: RegExp, end: RegExp): string[] {
  const i = lines.findIndex((l) => start.test(l));
  if (i < 0) return [];
  const rest = lines.slice(i + 1);
  const j = rest.findIndex((l) => end.test(l));
  return j < 0 ? rest : rest.slice(0, j);
}

/** Une líneas cortadas de un párrafo de viñetas «- …». */
function bullets(lines: string[]): string[] {
  const out: string[] = [];
  for (const l of lines) {
    const t = l.trim();
    if (/^-\s+/.test(t)) out.push(t.replace(/^-\s+/, ''));
    else if (out.length && t && !/^[•●]/.test(t) && !/informó que:?$/.test(t)) out[out.length - 1] += ' ' + t;
  }
  return out.map((s) => s.replace(/\s+/g, ' ').trim());
}

export function parseReport(text: string, pdf: FetchedPdf): CoenReportRecord {
  const warnings: string[] = [];
  const lines = text.split(/\r?\n/).map((l) => l.replace(/\s+$/, '')).filter((l) => l.trim() && !HEADER_NOISE.test(l));
  const flat = lines.join('\n');
  const head = /(REPORTE PRELIMIN?I?AR|REPORTE COMPLEMENTARIO|INFORME DE EMERGENCIA)\s+N\.?\s*[°º]\s*(\d+)\s*-\s*(\d{1,2}\/\d{1,2}\/\d{4})\s*\/\s*COEN\s*-?\s*INDECI\s*\/\s*(\d{1,2}:\d{2})\s*HORAS/i.exec(flat);
  if (!head) warnings.push('Encabezado no reconocido.');
  const seq = /\((?:Reporte|Informe)\s+N\.?\s*[°º]\s*(\d+)\)/i.exec(flat)?.[1] ?? null;

  // Título: desde el encabezado hasta «1. HECHOS»
  const titleLines = section(lines, /(REPORTE PRELIMIN?I?AR|REPORTE COMPLEMENTARIO|INFORME DE EMERGENCIA)\s+N/i, /^\s*1\.\s*HECHOS/i)
    .filter((l) => !/^\s*\((Reporte|Informe)/i.test(l));
  const heading = titleLines.join(' ').replace(/\s+/g, ' ').trim() || null;
  const ht = heading ? /^(.+?)\s+EN\s+(?:EL\s+)?DISTRITO\s+DE\s+(.+?)\s*[-–.]\s*([A-ZÁÉÍÓÚÑ ]+)$/i.exec(heading) : null;
  if (!ht) warnings.push('Título (peligro y distrito) no reconocido.');

  // Hechos
  const hechos = section(lines, /^\s*1\.\s*HECHOS/i, /^\s*2\.\s*UBICACI/i).map((l) => l.trim());
  const di = hechos.findIndex((l) => /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(l));
  const occDay = di >= 0 ? hechos[di] : null;
  const occTime = di >= 0 ? /^(\d{1,2}:\d{2})\s*horas?/i.exec(hechos[di + 1] ?? '')?.[1] ?? null : null;
  const description = di >= 0 ? hechos.slice(di + (occTime ? 2 : 1)).join(' ').replace(/\s+/g, ' ').trim() || null : null;
  if (!occDay) warnings.push('Fecha de ocurrencia no encontrada.');

  // Ubicación (tabla DEPARTAMENTO/PROVINCIA/DISTRITO[/SINPAD])
  const ub = section(lines, /^\s*2\.\s*UBICACI/i, /^\s*3\.\s*E?VALUACI/i).map((l) => l.trim());
  let departamento: string | null = null, provincia: string | null = null, district: string | null = null;
  const sinpadIds: string[] = [];
  // Encabezados = líneas en mayúsculas desde DEPARTAMENTO hasta el primer valor «LAMBAYEQUE»;
  // luego filas de igual largo. Se usa solo si el distrito coincide con el del título.
  const places: string[] = [];
  const hi = ub.indexOf('DEPARTAMENTO');
  const vi = hi >= 0 ? ub.findIndex((l, k) => k > hi && fold(l) === 'LAMBAYEQUE') : -1;
  if (hi >= 0 && vi > hi) {
    const headers = ub.slice(hi, vi).map(fold);
    const rows: string[][] = [];
    for (let k = vi; k + headers.length <= ub.length && fold(ub[k]) === 'LAMBAYEQUE'; k += headers.length) rows.push(ub.slice(k, k + headers.length));
    const col = (h: string) => headers.indexOf(h);
    const titleDistrict = ht ? fold(ht[2]) : null;
    const ok = rows.length > 0 && col('PROVINCIA') >= 0 && col('DISTRITO') >= 0 && rows.every((r) => !titleDistrict || fold(r[col('DISTRITO')]) === titleDistrict);
    if (ok) {
      departamento = titleCase(rows[0][0]);
      provincia = titleCase(rows[0][col('PROVINCIA')]);
      district = titleCase(rows[0][col('DISTRITO')]);
      const sc = col('SINPAD');
      for (const r of rows) {
        if (sc >= 0 && /^\d{4,7}$/.test(r[sc])) sinpadIds.push(r[sc]);
        headers.forEach((h, k) => {
          if (['DEPARTAMENTO', 'PROVINCIA', 'DISTRITO', 'SINPAD'].includes(h)) return;
          // Un número donde va un nombre indica columnas desalineadas: no se usa.
          if (/\d/.test(r[k])) { warnings.push(`Columna «${h}» desalineada en la tabla de ubicación: no se usa.`); return; }
          places.push(`${titleCase(h)}: ${titleCase(r[k])}`);
        });
      }
    } else warnings.push('Tabla de ubicación con un formato que no se puede leer sin ambigüedad: no se interpreta (se usa el distrito del título).');
  } else warnings.push('Tabla de ubicación no encontrada o con columnas unidas: se usa el distrito del título.');  for (const m of flat.matchAll(/c[oó]digo\s+SINPAD\s+N\.?\s*[°º]?\s*(\d{4,7})/gi)) if (!sinpadIds.includes(m[1])) sinpadIds.push(m[1]);
  const sinpadStatement = /((?:La )?emergencia sin registro SINPAD\.?)/i.exec(flat)?.[1] ?? null;

  // Daños
  const dmg = section(lines, /^\s*3\.\s*E?VALUACI/i, /^\s*3\.2\.?\s/i).map((l) => l.trim());
  const damages: string[] = [];
  let damagesNote: string | null = null;
  const bulletItems = dmg.filter((l) => /^[•●]\s*/.test(l)).map((l) => l.replace(/^[•●]\s*/, '').trim()).filter(Boolean);
  const numbers = dmg.filter((l) => /^\d[\d.,]*$/.test(l));
  const updated = dmg.find((l) => /^Actualizad[oa]/i.test(l)) ?? null;
  if (bulletItems.length) {
    damages.push(...bulletItems.map((b) => (/\d/.test(b) ? b : `${b} (sin cifras en el reporte)`)));
  } else if (numbers.length === 1) {
    // Solo sin ambigüedad: UNA etiqueta de daño, que nombre el objeto afectado, y UN valor.
    const labels = dmg.filter((l) => /AFECTAD|DESTRUID|INHABITABLE|DAMNIFICAD|COLAPSAD/i.test(l));
    const named = labels.length === 1 && /(V[IÍ]A|VIVIENDA|PUENTE|CANAL|CARRETERA|INSTITUCI|LOCAL|AULA|CAMINO|BAD[EÉ]N|PISTA|CALLE)/i.test(labels[0]);
    const li = named ? dmg.indexOf(labels[0]) : -1;
    if (named) {
      const unit = dmg[li + 1]?.startsWith('(') ? ` ${dmg[li + 1]}` : '';
      damages.push(`${labels[0].charAt(0)}${labels[0].slice(1).toLowerCase()}${unit.toLowerCase()}: ${numbers[0]}`);
    } else {
      damagesNote = 'Cuadro de daños con un valor cuya etiqueta no nombra el objeto afectado o tiene varias columnas: no se interpreta. Ver el PDF original.';
    }
  } else if (numbers.length > 1) {
    damagesNote = `Cuadro de daños con ${numbers.length} valores en varias columnas: el texto extraído del PDF no conserva la estructura de la tabla y no se interpreta. Ver el PDF original.`;
  }
  const noteLine = dmg.find((l) => /^Nota:/i.test(l));
  if (noteLine) damagesNote = [damagesNote, noteLine].filter(Boolean).join(' ');
  if (updated) damagesNote = [damagesNote, updated].filter(Boolean).join(' ');

  const context = bullets(section(lines, /^\s*3\.2\.?\s/i, /^\s*4\.\s*ACCIONES/i));
  const closure = /((?:La emergencia (?:fue atendida|ha sido atendida)[^.]*|[^.]*se procede al cierre del presente (?:reporte|informe)[^.]*)\.)/i.exec(flat.replace(/\s*\n\s*/g, ' '))?.[1]?.replace(/\s+/g, ' ').trim() ?? null;
  const decree = /(declarad[oa] en Estado de Emergencia mediante (?:el )?Decreto Supremo N\.?\s*[°º]?\s*[\d\s-]+-?\s*\d{4}\s*-\s*PCM[^.]*\.)/i.exec(flat.replace(/\s*\n\s*/g, ' '))?.[1]?.replace(/\s+/g, ' ') ?? null;
  const fuentes = section(lines, /^\s*5\.\s*FUENTES?:?/i, /^\s*6\.\s*ANEXO/i).join(' ');
  const citedReports = [...fuentes.matchAll(/(REPORTE (?:PRELIMINAR|COMPLEMENTARIO)|INFORME DE EMERGENCIA)\s+N\.?\s*[°º]\s*(\d+)\s*-\s*(\d{1,2}\/\d{1,2}\/\d{4})\s*\/\s*COEN/gi)]
    .map((m) => `${m[1].toUpperCase()} N.° ${m[2]} - ${m[3]}`);

  // Fechas de las fotos del anexo
  const anexo = lines.slice(Math.max(0, lines.findIndex((l) => /VISTAS? FOTOGR/i.test(l) && !/^\s*\d\./.test(l)))).join('\n');
  const photoMatches = [...anexo.matchAll(/\b(\d{1,2})\s+(ENE|FEB|MAR|ABR|MAY|JUN|JUL|AGO|SET|SEP|OCT|NOV|DIC)\s+(\d{4})\b/g)];
  const photoDates = photoMatches.map((m) => `${m[3]}-${MONTHS[m[2]]}-${p2(m[1])}`);
  const occurrenceDate = occDay ? dmyIso(occDay, occTime ?? '00:00') : null;
  const discrepancies: string[] = [];
  const seen = new Set<string>();
  for (const m of photoMatches) {
    const d = `${m[3]}-${MONTHS[m[2]]}-${p2(m[1])}`;
    if (!occurrenceDate || d === occurrenceDate.slice(0, 10) || seen.has(d)) continue;
    seen.add(d);
    discrepancies.push(`Fecha del hecho en el texto: ${occDay}${occTime ? ` ${occTime} h` : ''}. La vista fotográfica del anexo está rotulada «${m[0]}». Trama no resuelve la diferencia.`);
  }  const fileUp = pdf.file.toUpperCase();
  const fm = /-(\d{1,2})([A-Z]{3})(\d{4})-/.exec(fileUp);
  if (fm && head) {
    const fileDate = `${fm[3]}-${MONTHS[fm[2]] ?? '??'}-${p2(fm[1])}`;
    const hd = dmyIso(head[3])?.slice(0, 10);
    if (hd && fileDate !== hd) discrepancies.push(`La fecha del nombre del archivo (${fm[1]}${fm[2]}${fm[3]}) no coincide con la del encabezado (${head[3]}).`);
  }
  const folder = /\/uploads\/(\d{4})\/(\d{2})\//.exec(pdf.source_url);
  if (folder && head) {
    const hd = dmyIso(head[3]);
    if (hd && hd.slice(0, 7) > `${folder[1]}-${folder[2]}`) discrepancies.push(`El PDF está en la carpeta de cargas ${folder[1]}/${folder[2]}, anterior a la fecha del encabezado (${head[3]}).`);
  }

  return {
    sourceKey: `coen#${pdf.docKind}-${pdf.number ?? pdf.file}`,
    docKind: pdf.docKind as CoenReportRecord['docKind'],
    number: head?.[2] ?? pdf.number ?? '',
    reportDate: head ? dmyIso(head[3], head[4]) : null,
    reportSeq: seq,
    heading,
    hazardOriginal: ht ? ht[1].trim().toUpperCase() : null,
    district: district ?? (ht ? titleCase(ht[2].trim()) : null),
    provincia,
    departamento: departamento ?? (ht ? titleCase(ht[3].trim()) : null),
    sinpadIds,
    places,
    sinpadStatement,
    occurrenceDate,
    occurrenceRaw: occDay ? `${occDay}${occTime ? ` ${occTime} horas` : ''}` : null,
    description,
    damages,
    damagesNote,
    context,
    closure,
    decree,
    citedReports,
    photoDates,
    discrepancies,
    pdf: { url: pdf.source_url, sha256: pdf.capture.sha256, capturedAt: pdf.capture.capturedAt, bytes: pdf.capture.bytes, duplicates: pdf.duplicates, listedBy: pdf.listedBy },
    parseWarnings: warnings,
  };
}

async function main() {
  const idx = readOut<{ items: FetchedPdf[] }>('indeci-pdfs.json');
  if (!idx) throw new Error('Falta indeci-pdfs.json');
  const records: CoenReportRecord[] = [];
  for (const p of idx.items) {
    if (!p.textFile) continue;
    const text = readFileSync(path.join(RAW_DIR, p.textFile), 'utf8');
    const r = parseReport(text, p);
    if (r.departamento && fold(r.departamento) !== 'LAMBAYEQUE') continue;
    records.push(r);
    console.log(`${r.docKind} ${r.number} · ${r.district} · hecho ${r.occurrenceRaw} · daños ${r.damages.length}${r.damagesNote ? ' (+nota)' : ''} · ${r.parseWarnings.join(' ') || 'ok'}${r.discrepancies.length ? ' · DISCREPANCIA' : ''}`);
  }
  writeOut('indeci-records.json', { parsedAt: new Date().toISOString(), count: records.length, records });
}

if (require.main === module) main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
