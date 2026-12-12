/**
 * Ingesta manual de fuentes oficiales (sin Scheduler).
 *
 *   1. SINPAD: consulta acotada (Lambayeque, ventana, tipos). Si falla, se usa la copia
 *      archivada con fecha SOLO si contiene registros reales dentro de la ventana; nunca
 *      se presenta como dato en vivo y no pisa un registro oficial ya guardado.
 *   2. COEN Saña: página pública. Si falla, copia archivada de la página (con fecha).
 *   3. Upsert idempotente de cada registro (clave = fuente + ID original).
 *   4. Correlación conservadora y upsert de incidentes consolidados.
 *
 * Ejecutar dos veces con la misma respuesta de las fuentes no crea ni cambia nada.
 */
import { windowDays } from './config';
import { fetchSinpad, ingestQueryUrl, normalizeSinpad, SinpadFeature } from './sinpadSource';
import { fetchCoenSana, normalizeCoen, parseCoenPage } from './coenSana';
import { correlate } from './correlate';
import { buildIncident, incidentIdFor } from './buildIncidents';
import type { RecordStore, Outcome } from './store';
import type { SourceRecord, SourceRun, SourceId } from './types';

export interface Archive {
  sinpad?: () => { features: SinpadFeature[]; capturedAt: string } | null;
  coenHtml?: () => { html: string; capturedAt: string } | null;
}

export interface IngestDeps {
  store: RecordStore;
  fetchImpl?: typeof fetch;
  now?: () => Date;
  days?: number;
  archive?: Archive;
}

type Tally = Record<Outcome, number>;
const tally = (): Tally => ({ created: 0, unchanged: 0, updated: 0 });

export interface IngestReport {
  window: { days: number; since: string };
  sinpad: { outcome: 'ok' | 'empty' | 'error'; message: string; url: string; received: number; accepted: number; usedArchive: boolean };
  coen: { outcome: 'ok' | 'error'; message: string; usedArchive: boolean };
  sourceRecords: Tally;
  incidents: Tally & { total: number; ids: string[] };
}

async function saveRun(store: RecordStore, run: SourceRun, prev: SourceRun | undefined) {
  await store.upsert('sourceRecords', { ...run, lastSuccessAt: run.lastSuccessAt ?? prev?.lastSuccessAt ?? null } as unknown as Record<string, unknown>);
}

export async function runIngest(deps: IngestDeps): Promise<IngestReport> {
  const now = deps.now ?? (() => new Date());
  const days = deps.days ?? windowDays();
  const since = new Date(now().getTime() - days * 86_400_000).toISOString();
  const store = deps.store;
  const records: SourceRecord[] = [];
  const sr = tally();

  const prevRun = async (s: SourceId) => (await store.get('sourceRecords', `run#${s}`)) as SourceRun | undefined;
  const has = async (key: string) => Boolean(await store.get('sourceRecords', key));

  // ── 1. SINPAD ──
  const url = ingestQueryUrl(days, now());
  const s = await fetchSinpad(url, 20_000, deps.fetchImpl);
  const sinpad: IngestReport['sinpad'] = { outcome: 'error', message: '', url, received: 0, accepted: 0, usedArchive: false };
  if (s.kind === 'ok') {
    const accepted = s.features.map((f) => normalizeSinpad(f, s.retrievedAt)).filter((r): r is SourceRecord => r !== null);
    records.push(...accepted);
    Object.assign(sinpad, { outcome: accepted.length ? 'ok' : 'empty', received: s.features.length, accepted: accepted.length,
      message: accepted.length ? `${accepted.length} registros en la ventana.` : `SINPAD respondió sin registros de los tipos acordados en los últimos ${days} días.` });
    await saveRun(store, { sourceKey: 'run#sinpad', source: 'sinpad', lastAttemptAt: s.retrievedAt, lastAttemptOutcome: sinpad.outcome as 'ok' | 'empty',
      lastAttemptMessage: sinpad.message, lastSuccessAt: s.retrievedAt, recordsSeen: accepted.length }, await prevRun('sinpad'));
  } else {
    sinpad.message = s.message;
    const arch = deps.archive?.sinpad?.() ?? null;
    if (arch) {
      const inWindow = arch.features
        .map((f) => normalizeSinpad(f, arch.capturedAt, 'archivado', arch.capturedAt))
        .filter((r): r is SourceRecord => r !== null && r.normalized.eventDate >= since.slice(0, 10));
      for (const r of inWindow) if (!(await has(r.sourceKey))) { records.push(r); sinpad.usedArchive = true; }
      sinpad.accepted = inWindow.length;
    }
    await saveRun(store, { sourceKey: 'run#sinpad', source: 'sinpad', lastAttemptAt: s.retrievedAt, lastAttemptOutcome: 'error',
      lastAttemptMessage: s.message, lastSuccessAt: null, recordsSeen: 0 }, await prevRun('sinpad'));
  }

  // ── 2. COEN Saña ──
  const c = await fetchCoenSana(20_000, deps.fetchImpl);
  const coen: IngestReport['coen'] = { outcome: 'error', message: '', usedArchive: false };
  const parsed = c.kind === 'ok' ? parseCoenPage(c.html) : c.message;
  if (typeof parsed !== 'string') {
    records.push(normalizeCoen(parsed, c.retrievedAt, 'oficial'));
    Object.assign(coen, { outcome: 'ok', message: `Reporte ${parsed.reportKind.toLowerCase()} n.º ${parsed.reportNumber}.` });
    await saveRun(store, { sourceKey: 'run#coen', source: 'coen', lastAttemptAt: c.retrievedAt, lastAttemptOutcome: 'ok',
      lastAttemptMessage: coen.message, lastSuccessAt: c.retrievedAt, recordsSeen: 1 }, await prevRun('coen'));
  } else {
    coen.message = parsed;
    const arch = deps.archive?.coenHtml?.() ?? null;
    const archived = arch ? parseCoenPage(arch.html) : null;
    if (arch && archived && typeof archived !== 'string') {
      const r = normalizeCoen(archived, arch.capturedAt, 'archivado', arch.capturedAt);
      if (!(await has(r.sourceKey))) { records.push(r); coen.usedArchive = true; }
    }
    await saveRun(store, { sourceKey: 'run#coen', source: 'coen', lastAttemptAt: c.retrievedAt, lastAttemptOutcome: 'error',
      lastAttemptMessage: parsed, lastSuccessAt: null, recordsSeen: 0 }, await prevRun('coen'));
  }

  // ── 3. Registros de fuente ──
  for (const r of records) sr[await store.upsert('sourceRecords', r as unknown as Record<string, unknown>)]++;

  // ── 4. Incidentes: todos los registros reales guardados (incluidos los de cargas anteriores) ──
  const stored = (await store.list('sourceRecords')).filter((x) => typeof x.sourceKey === 'string' && !String(x.sourceKey).startsWith('run#')) as unknown as SourceRecord[];
  const runs = new Map<string, SourceRun>();
  for (const id of ['sinpad', 'coen'] as const) { const r = await prevRun(id); if (r) runs.set(id, r); }

  // Ventana de antigüedad también sobre lo guardado: una carga anterior con más días no se publica.
  const groups = correlate(stored.filter((r) => r.normalized.eventDate.slice(0, 10) >= since.slice(0, 10)));
  const taken = new Set<string>();
  const inc = { ...tally(), total: 0, ids: [] as string[] };
  for (const g of groups) {
    const id = incidentIdFor(g, taken);
    taken.add(id);
    inc[await store.upsert('incidents', buildIncident(g, id, runs))]++;
    inc.ids.push(id);
  }
  inc.total = groups.length;

  return { window: { days, since }, sinpad, coen, sourceRecords: sr, incidents: inc };
}
