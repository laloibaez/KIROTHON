/**
 * Proyección pública de incidentes ingestados (lista blanca), compatible con el contrato
 * de lambda/utils/incidentPublic.ts (origin/main) y con campos extra de trazabilidad:
 * procedencia, ID original e institución por fuente, última consulta exitosa, alcance.
 *
 * Datos demo (procedencia «demo»): ocultos salvo TRAMA_SHOW_DEMO=true.
 * Tras unir ramas, toPublicSummary/toPublicDetail pueden ampliar su lista blanca con
 * estos campos (ver infra/patches/incidentPublic-trazabilidad.patch).
 */
type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const COORD_DECIMALS = 3; // mismo redondeo que el contrato público (~110 m)

export const showDemo = () => process.env.TRAMA_SHOW_DEMO === 'true';
export const isVisible = (i: Rec) => i.procedencia !== 'demo' || showDemo();

function pick(src: Rec, keys: string[]): Rec {
  const out: Rec = {};
  for (const k of keys) if (typeof src[k] === 'string' || typeof src[k] === 'number' || src[k] === null) out[k] = src[k];
  return out;
}
const round = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 10 ** COORD_DECIMALS) / 10 ** COORD_DECIMALS : null);

function primarySource(i: Rec): Rec | undefined {
  return Array.isArray(i.sources) ? (i.sources.find(isRec) as Rec | undefined) : undefined;
}

export function summary(i: Rec): Rec {
  const s = primarySource(i);
  return {
    ...pick(i, ['incidentId', 'slug', 'category', 'title', 'district', 'province', 'departamento', 'ubigeo', 'locationLabel',
      'status', 'statusOriginal', 'backing', 'procedencia', 'hazard', 'scope', 'precision', 'summary', 'eventDate', 'publishedAt', 'retrievedAt']),
    lat: round(i.lat),
    lng: round(i.lng),
    coordPrecision: `${COORD_DECIMALS} decimales (~110 m)`,
    isDemo: i.procedencia === 'demo',
    sourceInstitution: s?.institution ?? null,
    sourceOriginalId: s?.originalId ?? null,
    sourceCount: Array.isArray(i.sources) ? i.sources.length : 0,
  };
}

export function detail(i: Rec): Rec {
  return {
    ...summary(i),
    ...pick(i, ['whatIsHappening', 'coenRef', 'coenUrl', 'illustrationLabel']),
    sources: (Array.isArray(i.sources) ? i.sources : []).filter(isRec).map((s) =>
      ({ ...pick(s, ['id', 'institution', 'title', 'url', 'originalId', 'date', 'publishedAt', 'retrievedAt', 'lastSuccessAt', 'description', 'recordType']), isSimulated: s.isSimulated === true })),
    citizenObservations: [],
    history: (Array.isArray(i.history) ? i.history : []).filter(isRec).map((h) => pick(h, ['date', 'event'])),
    relatedIncidentIds: [],
    contextLinks: Array.isArray(i.contextLinks) ? i.contextLinks.filter(isRec).map((c) => pick(c, ['institution', 'title', 'url', 'kind'])) : [],
    correlation: isRec(i.correlation)
      ? { rule: i.correlation.rule, reasons: Array.isArray(i.correlation.reasons) ? i.correlation.reasons.filter((r) => typeof r === 'string') : [] }
      : null,
  };
}
