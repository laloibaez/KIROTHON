/**
 * Grupo de registros correlacionados → incidente consolidado con el contrato público
 * (incidentId, slug, category, title, …, sources, history) más campos de trazabilidad
 * (procedencia, originalId por fuente, última consulta exitosa, alcance y precisión).
 */
import { CONTEXT_LINKS, HAZARD_LABEL } from './config';
import { publicCategory } from './classify';
import type { Group } from './correlate';
import type { IncidentSource, Procedencia, SourceRecord, SourceRun } from './types';

const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function incidentIdFor(g: Group, taken: Set<string>): string {
  const first = g.members[0];
  const base = `${slug(first.normalized.location.distrito ?? 'lambayeque')}-${first.normalized.eventDate.slice(0, 10)}`;
  if (!taken.has(base)) return base;
  // Dos incidentes distintos del mismo distrito y día: sufijo determinista por la fuente
  return `${base}-${slug(first.source)}-${slug(first.originalId)}`;
}

function sourceOf(r: SourceRecord, runs: Map<string, SourceRun>): IncidentSource {
  const n = r.normalized;
  const run = runs.get(r.source);
  const archived = r.procedencia === 'archivado';
  return {
    id: r.sourceKey,
    institution: r.institution,
    title: r.source === 'coen' ? `Reporte COEN-INDECI ${r.originalId}` : `Registro SINPAD n.º ${r.originalId} — ${n.hazardOriginal}`,
    url: r.originalUrl,
    originalId: r.originalId,
    date: n.eventDate,
    ...(r.source === 'coen' && isIssued(r.original) ? { publishedAt: isIssued(r.original) } : {}),
    retrievedAt: r.retrievedAt,
    lastSuccessAt: run?.lastSuccessAt ?? (archived ? null : r.retrievedAt),
    description: [
      ...n.statements,
      archived ? `Copia archivada el ${r.archivedAt ?? r.retrievedAt}: la fuente no respondió en la última consulta. No es un dato en vivo.` : '',
    ].filter(Boolean).join(' '),
    recordType: r.procedencia,
    isSimulated: false,
  };
}

function isIssued(original: unknown): string | undefined {
  const o = original as { issuedDate?: string; issuedTime?: string | null } | null;
  if (!o?.issuedDate) return undefined;
  const [d, m, y] = o.issuedDate.split('/');
  return `${y}-${m}-${d}T${o.issuedTime ?? '00:00'}:00-05:00`;
}

export function buildIncident(g: Group, incidentId: string, runs: Map<string, SourceRun>): Record<string, unknown> {
  const members = g.members;
  const first = members[0];
  const n = first.normalized;
  const loc = members.find((m) => m.normalized.location.scope === 'punto')?.normalized.location ?? n.location;
  const point = loc.displayPoint?.coordinates ?? null;
  const coen = members.find((m) => m.source === 'coen');
  const institutions = new Set(members.map((m) => m.institution.split(' ')[0]));
  const procedencia: Procedencia = members.some((m) => m.procedencia === 'archivado') ? 'archivado' : 'oficial';
  const sources = members.map((m) => sourceOf(m, runs));
  const retrievedAt = members.map((m) => m.retrievedAt).sort().at(-1)!;
  const firstSeen = members.map((m) => m.firstSeenAt ?? m.retrievedAt).sort()[0];
  const coenDescription = coen ? coen.normalized.statements[2] : undefined;

  return {
    incidentId,
    slug: incidentId,
    category: publicCategory(n.recordClass),
    title: coen ? coen.normalized.title : `${HAZARD_LABEL[n.hazard]} — ${n.location.distrito ?? 'Lambayeque'}`,
    district: loc.distrito ?? '',
    province: loc.provincia ?? '',
    departamento: loc.departamento,
    ubigeo: loc.ubigeo,
    lat: point ? point[1] : null,
    lng: point ? point[0] : null,
    scope: loc.scope,
    precision: loc.precision,
    locationLabel: `Distrito de ${loc.distrito ?? '—'}, provincia de ${loc.provincia ?? '—'}, ${loc.departamento}${loc.ubigeo ? ` (UBIGEO ${loc.ubigeo})` : ''}`,
    // Un expediente «CERRADO» no prueba que el peligro terminó (plan §9): sin estado actual.
    status: 'sin_datos',
    statusOriginal: members.map((m) => m.normalized.statusOriginal).filter(Boolean).join(' · ') || null,
    // SINPAD y COEN son del mismo sistema (INDECI): no cuentan como fuentes independientes.
    backing: institutions.size > 1 ? 'multiples_fuentes' : 'registro_oficial',
    procedencia,
    hazard: n.hazard,
    summary: members.flatMap((m) => m.normalized.statements.slice(0, 2)).join(' '),
    whatIsHappening: coenDescription ?? n.statements.join(' '),
    eventDate: n.eventDate,
    publishedAt: firstSeen,
    retrievedAt,
    ...(coen ? { coenRef: `Reporte COEN-INDECI ${coen.originalId}`, coenUrl: coen.originalUrl } : {}),
    sources,
    citizenObservations: [],
    relatedIncidentIds: [],
    contextLinks: CONTEXT_LINKS,
    correlation: {
      rule: 'Mismo distrito, familia de peligro compatible, ≤ 3 días (≤ 1 si solo hay distrito) y ≤ 10 km entre puntos.',
      reasons: g.reasons,
    },
    sourceKeys: members.map((m) => m.sourceKey),
    history: members
      .map((m) => ({ date: m.normalized.eventDate, event: `${m.institution} registra ${m.source === 'coen' ? `el reporte ${m.originalId}` : `la emergencia ${m.originalId}`}.` }))
      // Fecha estable (primera vez que se vio el registro vinculado) para no alterar el hash en cada consulta
      .concat(g.reasons.map((r) => ({ date: members.map((m) => m.firstSeenAt ?? m.retrievedAt).sort().at(-1)!, event: `Correlación: ${r}` })))
      .sort((a, b) => a.date.localeCompare(b.date)),
  };
}
