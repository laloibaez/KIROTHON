/**
 * Une las fuentes 2026 en incidentes con el formato público (publicView) + `extras` de trazabilidad.
 * Cada fuente se lee de su propio archivo: si falta o falló, las demás siguen.
 *   npx tsx collect2026/build.ts
 * Salida: examples/fuentes-2026/incidents.json, examples/fuentes-2026/sources-report.json y
 *         ../frontend/public/data/context-links.json
 */
import { mkdirSync, readFileSync, writeFileSync } from 'fs';
import * as path from 'path';
import { dateRange, fold, readOut, ROOT, titleCase, writeOut, type SourceReport } from './lib';
import type { CoenReportRecord } from './indeciParse';
import type { DistrictRef } from './districtRef';

type Rec = Record<string, unknown>;
const FAMILY: Record<string, 'hidrica' | 'geodinamica'> = { lluvias: 'hidrica', inundacion: 'hidrica', desborde: 'hidrica', huaico: 'geodinamica', derrumbe: 'geodinamica' };
const HAZARD_LABEL: Record<string, string> = { lluvias: 'Lluvias intensas', inundacion: 'Inundación', desborde: 'Desborde', huaico: 'Huaico', derrumbe: 'Derrumbe' };
const slug = (s: string) => fold(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const day = (iso: string) => iso.slice(0, 10);
const daysApart = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;

function hazardOf(original: string | null): string | null {
  const f = fold(original ?? '');
  if (/DESBORDE/.test(f)) return 'desborde';
  if (/INUNDACI/.test(f)) return 'inundacion';
  if (/LLUVIA|PRECIPITAC/.test(f)) return 'lluvias';
  if (/HUAICO/.test(f)) return 'huaico';
  if (/DERRUMBE|DESLIZAMIENTO/.test(f)) return 'derrumbe';
  return null;
}

const kindLabel = (k: CoenReportRecord['docKind']) => (k === 'preliminar' ? 'Reporte preliminar' : k === 'complementario' ? 'Reporte complementario' : 'Informe de emergencia');
const fmtDay = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');

function estimatedPoint(refs: DistrictRef[], district: string | null) {
  const r = district ? refs.find((d) => d.key === fold(district)) : undefined;
  return r
    ? { lat: r.lat, lng: r.lng, ref: r, precision: `Coordenada estimada: promedio de ${r.n} registros SINPAD (2003–2024) del distrito ${r.distrito} (UBIGEO ${r.ubigeo}). Representa el distrito, no el lugar del hecho.` }
    : { lat: null, lng: null, ref: undefined, precision: district ? `Solo distrito (${district}); sin referencia para estimar un punto.` : 'Solo nombre de lugar; la fuente no indica distrito ni coordenadas. No se dibuja en el mapa.' };
}

function main() {
  const reports: SourceReport[] = [];
  const now = new Date().toISOString();
  const refs = readOut<{ items: DistrictRef[] }>('district-ref.json')?.items ?? [];
  const items: Rec[] = [];

  // ── 1. INDECI/COEN (oficial) ─────────────────────────────────────────────
  const coen = readOut<{ records: CoenReportRecord[] }>('indeci-records.json')?.records ?? [];
  const media = readOut<{ attempts: Array<{ url: string; httpStatus: number | null; capturedAt: string }> }>('indeci-media-index.json');
  const groups = new Map<string, CoenReportRecord[]>();
  for (const r of coen) {
    const hz = hazardOf(r.hazardOriginal);
    if (!r.occurrenceDate || !r.district || !hz) continue;
    const k = `${fold(r.district)}|${FAMILY[hz]}|${day(r.occurrenceDate)}`;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  for (const [, g] of groups) {
    g.sort((a, b) => (a.reportDate ?? '').localeCompare(b.reportDate ?? ''));
    const last = g[g.length - 1];
    const hz = hazardOf(g[0].hazardOriginal)!;
    const district = last.district!;
    const pt = estimatedPoint(refs, district);
    const id = `coen-${slug(district)}-${day(g[0].occurrenceDate!)}`;
    const narrative = /provincia de ([A-Za-zÁÉÍÓÚÑáéíóúñ ]+?)[.,]/.exec(last.description ?? '')?.[1]?.trim();
    const provinceBySource = [
      ...(narrative ? [{ source: 'COEN-INDECI', province: titleCase(narrative), where: `texto de «Hechos» (${kindLabel(last.docKind).toLowerCase()} N.° ${last.number})` }] : []),
      ...(last.provincia ? [{ source: 'COEN-INDECI', province: last.provincia, where: `tabla «Ubicación» (${kindLabel(last.docKind).toLowerCase()} N.° ${last.number})` }] : []),
      ...(pt.ref ? [{ source: 'SINPAD', province: pt.ref.provincia, where: `campo PROVINCIA de los registros del distrito (UBIGEO ${pt.ref.ubigeo})` }] : []),
    ];
    const damages = g.flatMap((r) => r.damages.map((d) => `${d} — ${kindLabel(r.docKind).toLowerCase()} N.° ${r.number}`));
    const damagesNotes = [...new Set(g.map((r) => r.damagesNote).filter((x): x is string => !!x && /no se interpreta/.test(x)).map((x) => x.replace(/ Nota:.*$/, '').replace(/ Actualizad.*$/, '')))];
    const closure = [...g].reverse().find((r) => r.closure)?.closure ?? null;
    const sinpadIds = [...new Set(g.flatMap((r) => r.sinpadIds))];
    const sinpadNo = g.some((r) => r.sinpadStatement);
    items.push({
      incidentId: id, slug: id, category: 'emergencia',
      title: `${((s: string) => s.charAt(0).toUpperCase() + s.slice(1))(g[0].hazardOriginal!.toLowerCase())} — ${district}`,
      district, province: last.provincia ?? pt.ref?.provincia ?? '', departamento: 'Lambayeque', ubigeo: pt.ref?.ubigeo ?? null,
      lat: pt.lat, lng: pt.lng, scope: 'distrito', precision: pt.precision, coordEstimated: pt.lat !== null,
      locationLabel: `Distrito de ${district}, Lambayeque · alcance de distrito${pt.lat !== null ? ' (punto estimado)' : ''}`,
      status: 'sin_datos', statusOriginal: closure ? 'Reporte cerrado por COEN' : null,
      backing: 'registro_oficial', procedencia: 'oficial', hazard: hz,
      summary: `${kindLabel(last.docKind)} N.° ${last.number} del COEN-INDECI. Hecho: ${g[0].occurrenceRaw}.`,
      whatIsHappening: last.description ?? '',
      eventDate: g[0].occurrenceDate, publishedAt: g[0].pdf.capturedAt, retrievedAt: last.pdf.capturedAt,
      coenRef: `${kindLabel(last.docKind)} COEN-INDECI N.° ${last.number}`, coenUrl: last.pdf.url,
      sources: g.map((r) => ({
        id: `coen#${r.docKind}-${r.number}`, institution: 'INDECI · COEN', title: `${kindLabel(r.docKind)} N.° ${r.number}${r.reportSeq ? ` (N.º ${r.reportSeq})` : ''}`,
        url: r.pdf.url, originalId: `${r.docKind === 'preliminar' ? 'RP' : r.docKind === 'complementario' ? 'RC' : 'IE'}-${r.number}`,
        date: r.occurrenceDate, publishedAt: r.reportDate, retrievedAt: r.pdf.capturedAt, lastSuccessAt: r.pdf.capturedAt,
        description: r.heading ?? '', recordType: 'oficial', isSimulated: false,
      })),
      citizenObservations: [], relatedIncidentIds: [],
      history: g.map((r) => ({ date: r.reportDate, event: `COEN-INDECI emite el ${kindLabel(r.docKind).toLowerCase()} N.° ${r.number}.` })),
      correlation: { rule: 'Mismo distrito, misma familia de peligro y mismo día del hecho.', reasons: g.length > 1 ? [`${g.length} reportes COEN del mismo hecho: distrito ${district}, ocurrencia ${g[0].occurrenceRaw}.`] : [] },
      extras: {
        reportLabel: `${kindLabel(last.docKind)} N.° ${last.number}${last.reportSeq ? ` (N.º ${last.reportSeq})` : ''} · ${fmtDay(last.reportDate)} ${last.reportDate?.slice(11, 16) ?? ''} h`,
        institution: 'INDECI · COEN', eventLocal: g[0].occurrenceDate, scope: 'distrito',
        damages, damagesNotes,
        context: [...new Set(last.context)],
        closure,
        sinpad: sinpadIds.length ? `Código SINPAD citado en el reporte: ${sinpadIds.join(', ')}. No aparece en la capa pública de SINPAD (último registro de Lambayeque: 2024).` : sinpadNo ? 'El reporte indica «Emergencia sin registro SINPAD».' : null,
        places: [...new Set(g.flatMap((r) => r.places))],
        decree: last.decree,
        discrepancies: [...new Set(g.flatMap((r) => r.discrepancies.map((d) => `${kindLabel(r.docKind)} N.° ${r.number}: ${d}`)))],
        provinceBySource,
        originals: g.map((r) => ({ kind: 'pdf', label: `${kindLabel(r.docKind)} N.° ${r.number} (PDF)`, url: r.pdf.url, capturedAt: r.pdf.capturedAt, sha256: r.pdf.sha256, bytes: r.pdf.bytes })),
        press: [] as Rec[],
        note: pt.lat !== null ? 'El reporte no trae coordenadas: el punto es una estimación del distrito.' : 'El reporte no trae coordenadas.',
      },
    });
  }
  reports.push({
    source: 'indeci-coen', institution: 'INDECI · COEN', procedencia: 'oficial', accessible: coen.length > 0,
    method: 'API pública de medios del portal (/wp-json/wp/v2/media, búsqueda «lambayeque», PDF desde 2026-01-01) + URL directa del informe N.º 1012',
    attempts: (media?.attempts ?? []).map((a) => ({ url: a.url, httpStatus: a.httpStatus, capturedAt: a.capturedAt })),
    saved: coen.length, dateRange: dateRange(coen.map((r) => r.occurrenceDate ?? '').map(day)),
    notes: [
      `${coen.length} PDF leídos → ${groups.size} incidentes.`,
      'La API de medios solo devuelve PDF cargados desde el 27/11/2026, aunque declara 218 resultados; los anteriores no se listan y la carpeta /wp-content/uploads/2026/03/ responde 403.',
      'Cuadros de daños con varias columnas: no se interpretan (ver PDF).',
    ],
  });

  // ── 2. Prensa (no oficial) ───────────────────────────────────────────────
  interface PressNote { id: string; medio: string; url: string; publishedAt: string; capturedAt: string; sha256: string }
  const press = JSON.parse(readFileSync(path.join(__dirname, 'press-facts.json'), 'utf8')) as { notes: PressNote[]; records: Array<Rec & { sources: Array<{ note: string; hechos: string[] }> }> };
  const noteById = new Map(press.notes.map((n) => [n.id, n]));
  let linked = 0;
  for (const p of press.records) {
    const srcs = p.sources.map((s) => ({ ...noteById.get(s.note)!, hechos: s.hechos }));
    const pressSources = srcs.map((s) => ({
      id: `prensa#${s.id}`, institution: `${s.medio as string} (prensa, no oficial)`, title: `${s.medio as string} · ${String(s.publishedAt).slice(0, 10)}`,
      url: s.url, originalId: s.id, date: p.eventDate, publishedAt: s.publishedAt, retrievedAt: s.capturedAt, lastSuccessAt: s.capturedAt,
      description: s.hechos.join(' '), recordType: 'prensa', isSimulated: false,
    }));
    const pressExtras = srcs.map((s) => ({ medio: s.medio, url: s.url, publishedAt: s.publishedAt, capturedAt: s.capturedAt, sha256: s.sha256, hechos: s.hechos }));
    // Correlación: mismo distrito, misma familia de peligro y ±1 día. Si no, queda separado.
    const match = p.district ? items.find((i) => i.procedencia === 'oficial' && fold(String(i.district)) === fold(String(p.district))
      && FAMILY[String(i.hazard)] === FAMILY[String(p.hazard)] && daysApart(String(i.eventDate), String(p.eventDate)) <= 1) : undefined;
    if (match) {
      linked++;
      (match.sources as Rec[]).push(...pressSources);
      const ex = match.extras as Rec;
      (ex.press as Rec[]).push(...pressExtras);
      (match.correlation as { reasons: string[] }).reasons.push(
        `Prensa vinculada (${srcs.map((s) => s.medio).join(', ')}): mismo distrito (${p.district}), peligro compatible (${HAZARD_LABEL[String(p.hazard)]} / ${HAZARD_LABEL[String(match.hazard)]}), fecha del hecho a ${daysApart(String(match.eventDate), String(p.eventDate)).toFixed(1)} días.`);
      (match.history as Rec[]).push(...srcs.map((s) => ({ date: s.publishedAt, event: `${s.medio} publica una nota sobre el mismo hecho (prensa, no oficial).` })));
      continue;
    }
    const pt = estimatedPoint(refs, p.district as string | null);
    items.push({
      incidentId: p.id, slug: p.id, category: 'emergencia', title: p.title,
      district: p.district ?? '', province: pt.ref?.provincia ?? '', departamento: 'Lambayeque', ubigeo: pt.ref?.ubigeo ?? null,
      lat: pt.lat, lng: pt.lng, scope: p.district ? 'distrito' : 'lugar', precision: pt.precision, coordEstimated: pt.lat !== null,
      locationLabel: p.district ? `${p.place} · distrito de ${p.district} (punto estimado del distrito)` : `${p.place} · sin distrito en la fuente`,
      status: 'sin_datos', statusOriginal: null, backing: 'sin_corroboracion', procedencia: 'prensa', hazard: p.hazard,
      summary: srcs.flatMap((s) => s.hechos).join(' '), whatIsHappening: `Información de prensa, no oficial. ${p.dateNote}`,
      eventDate: p.eventDate, publishedAt: srcs[0].capturedAt, retrievedAt: srcs[srcs.length - 1].capturedAt,
      sources: pressSources, citizenObservations: [], relatedIncidentIds: [],
      history: srcs.map((s) => ({ date: s.publishedAt, event: `${s.medio} publica la nota (prensa, no oficial).` })),
      correlation: { rule: 'Prensa ↔ oficial: mismo distrito, misma familia de peligro y ±1 día.', reasons: [p.district ? `Sin reporte COEN compatible en ${p.district} (±1 día): queda separado.` : 'La fuente no indica distrito: no se puede correlacionar y queda separado.'] },
      extras: { reportLabel: `Prensa: ${srcs.map((s) => s.medio).join(' y ')}`, institution: 'Prensa (no oficial)', eventLocal: p.eventDate, scope: p.district ? 'distrito' : 'lugar', damages: [], context: [], provinceBySource: [], originals: srcs.map((s) => ({ kind: 'html', label: `${s.medio} (HTML)`, url: s.url, capturedAt: s.capturedAt, sha256: s.sha256 })), press: pressExtras, note: p.dateNote },
    });
  }
  reports.push({ source: 'prensa', institution: 'La República, Agencia Andina, RPP', procedencia: 'prensa', accessible: true, method: 'Captura HTML de cada nota; hechos redactados a mano en collect2026/press-facts.json',
    attempts: press.notes.map((n) => ({ url: String(n.url), httpStatus: 200, capturedAt: String(n.capturedAt) })), saved: press.records.length,
    dateRange: dateRange(press.records.map((r) => day(String(r.eventDate)))), notes: [`${press.notes.length} notas capturadas, ${press.records.length} hechos, ${linked} vinculados a un incidente oficial.`] });

  // ── 3. SENAMHI (aviso preventivo; estaciones como contexto) ─────────────
  const sen = readOut<{ aviso: Rec | null; estaciones: { list: unknown[]; readings: Rec[] }; reports: SourceReport[] }>('senamhi.json');
  const av = sen?.aviso;
  if (av && av.maxLevel) {
    items.push({
      incidentId: 'senamhi-aviso-506-2026', slug: 'senamhi-aviso-506-2026', category: 'aviso',
      title: `Aviso meteorológico N.° 506 — ${titleCase(String(av.title).toLowerCase())}`,
      district: '', province: '', departamento: 'Lambayeque', ubigeo: null, lat: null, lng: null, scope: 'departamento',
      precision: 'Ámbito: departamentos de posible afectación (Lambayeque incluido los tres días). El nivel por zona está en la capa cartográfica del aviso.',
      locationLabel: 'Costa norte y sierra · Lambayeque entre los departamentos de posible afectación',
      status: 'activo', statusOriginal: `Nivel máximo del aviso: ${av.maxLevel}`, backing: 'registro_oficial', procedencia: 'aviso', hazard: 'lluvias',
      summary: `SENAMHI emitió el aviso N.° 506 (nivel máximo ${String(av.maxLevel).toLowerCase()}) el ${av.emitted}. Vigencia: ${av.start} – ${av.end}.`,
      whatIsHappening: `Aviso preventivo: pronóstico, no un evento ocurrido. ${av.statementCostaNorte ?? ''}`.trim(),
      eventDate: '2026-12-09T00:00:00-05:00', publishedAt: (av.capture as Rec).capturedAt, retrievedAt: (av.capture as Rec).capturedAt,
      sources: [{ id: 'senamhi#aviso-506-2026', institution: 'SENAMHI', title: 'Aviso meteorológico N.° 506', url: av.url, originalId: 'AV-506-2026', date: '2026-12-09T00:00:00-05:00', publishedAt: '2026-12-07', retrievedAt: (av.capture as Rec).capturedAt, lastSuccessAt: (av.capture as Rec).capturedAt, description: 'Aviso preventivo con ámbito y vigencia.', recordType: 'aviso', isSimulated: false }],
      citizenObservations: [], relatedIncidentIds: [], history: [{ date: '2026-12-07T00:00:00-05:00', event: 'SENAMHI emite el aviso N.° 506.' }],
      correlation: null,
      extras: {
        reportLabel: `Aviso N.° 506 · nivel máximo ${av.maxLevel} · ${av.duration}`, institution: 'SENAMHI', eventLocal: '2026-12-09T00:00:00-05:00', scope: 'distrito',
        vigencia: `${av.start} → ${av.end}`, damages: [], context: [av.note as string], provinceBySource: [],
        originals: [{ kind: 'html', label: 'Página del aviso N.° 506', url: av.url, capturedAt: (av.capture as Rec).capturedAt, sha256: (av.capture as Rec).sha256, bytes: (av.capture as Rec).bytes },
          ...(av.shapes as string[]).map((u, k) => ({ kind: 'zip', label: `Capa cartográfica del día ${k + 1} (shape)`, url: u, capturedAt: (av.capture as Rec).capturedAt, sha256: '', bytes: 0 }))],
        note: 'Un aviso es preventivo: no cuenta como emergencia ocurrida.',
      },
    });
  }
  if (sen?.reports) reports.push(...sen.reports);

  // ── 4. Contexto (sin puntos): enlaces verificados ───────────────────────
  const context = [
    { institution: 'SENAMHI', title: 'Avisos meteorológicos vigentes — Lambayeque', url: 'https://www.senamhi.gob.pe/main.php?dp=lambayeque&p=aviso-meteorologico-vigente', kind: 'aviso_preventivo', label: 'Aviso preventivo', check: 'HTTP 200 desde script.' },
    { institution: 'SENAMHI', title: 'Estaciones de Lambayeque (lluvia y nivel de río)', url: 'https://www.senamhi.gob.pe/main.php?dp=lambayeque&p=estaciones', kind: 'contexto', label: 'Contexto',
      check: `Lista pública con ${sen?.estaciones?.list?.length ?? 0} estaciones; las tablas de datos exigen un desafío Cloudflare Turnstile y no se leen desde un script. Hidrológicas publicadas: ${(sen?.estaciones?.readings ?? []).map((r) => `${r.nombre} (${r.estado})`).join(', ') || 'ninguna'}.` },
    { institution: 'ENFEN', title: 'Comunicados oficiales del ENFEN (El Niño costero)', url: 'https://www.gob.pe/enfen', kind: 'comunicado', label: 'Contexto', check: 'enfen.imarpe.gob.pe respondió 403 a scripts; se enlaza la página institucional.' },
    { institution: 'CENEPRED · SIGRID', title: 'Cartografía de peligros (susceptibilidad a inundaciones por El Niño)', url: 'https://sigrid.cenepred.gob.pe/sigridv3/', kind: 'riesgo', label: 'Riesgo, no evento ocurrido',
      check: 'El servicio sigrid/Cartografia_Peligros/MapServer exige token (error 499); la ruta indicada sin carpeta no existe (error 500). No se puede pintar sobre Leaflet sin credenciales. Solo enlace.' },
    { institution: 'SUTRAN', title: 'Mapa interactivo de alertas viales', url: 'https://alertasviales.sutran.gob.pe/', kind: 'incidencia_vial', label: 'Contexto',
      check: 'La API del mapa (api.sigea.sutran.gob.pe/public/alerts) respondió 403 a una consulta directa. Solo enlace.' },
  ];
  reports.push(
    { source: 'sutran', institution: 'SUTRAN', procedencia: 'contexto', accessible: false, method: 'API del mapa de alertas (api.sigea.sutran.gob.pe/public/alerts)', attempts: [{ url: 'https://api.sigea.sutran.gob.pe/public/alerts', httpStatus: 403, capturedAt: now }], saved: 0, dateRange: null, notes: ['403 en consulta directa. Solo enlace.'] },
    { source: 'cenepred-sigrid', institution: 'CENEPRED', procedencia: 'contexto', accessible: false, method: 'ArcGIS REST MapServer', attempts: [{ url: 'https://sigrid.cenepred.gob.pe/arcgis/rest/services/sigrid/Cartografia_Peligros/MapServer?f=json', httpStatus: 200, error: 'Token Required (499)', capturedAt: now }], saved: 0, dateRange: null, notes: ['Exige token. Solo enlace.'] },
  );

  // Ordenar: más reciente primero
  items.sort((a, b) => String(b.eventDate).localeCompare(String(a.eventDate)));
  writeOut('incidents.json', { builtAt: now, count: items.length, items });
  writeOut('sources-report.json', { builtAt: now, reports });
  const front = path.join(ROOT, '..', 'frontend', 'public', 'data');
  mkdirSync(front, { recursive: true });
  writeFileSync(path.join(front, 'context-links.json'), JSON.stringify({ builtAt: now, links: context }, null, 2) + '\n');
  const by = (p: string) => items.filter((i) => i.procedencia === p).length;
  console.log(`incidentes: ${items.length} · oficial ${by('oficial')} · prensa ${by('prensa')} · aviso ${by('aviso')} · prensa vinculada ${linked}`);
  for (const i of items) console.log(`  ${String(i.eventDate).slice(0, 10)} ${String(i.procedencia).padEnd(7)} ${i.incidentId} · fuentes ${(i.sources as unknown[]).length} · ${i.lat === null ? 'sin punto' : 'punto estimado'}`);
}
main();
