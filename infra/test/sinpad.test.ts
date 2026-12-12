import { GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb';
import { normalizeSinpad, titleCase, sinpadDate, sinpadCoords, sourceUrl } from '../lambda/utils/sinpadIngest';
import { toPublicDetail } from '../lambda/utils/incidentPublic';
import { toPublicStatus } from '../lambda/handlers/getSourceStatus';

const probe = jest.fn();
jest.mock('../lambda/utils/sinpad', () => ({ ...jest.requireActual('../lambda/utils/sinpad'), probeSinpad: (...a: unknown[]) => probe(...a) }));

/** Tabla en memoria (dos tablas por nombre) que evalúa las condiciones del upsert. */
const tables = new Map<string, Map<string, Record<string, unknown>>>();
const keyOf = (t: string, k: Record<string, unknown>) => String(k.incidentId ?? k.sourceId);
const send = jest.fn(async (cmd: unknown) => {
  if (cmd instanceof GetCommand) {
    const t = tables.get(cmd.input.TableName!) ?? new Map();
    const row = t.get(keyOf(cmd.input.TableName!, cmd.input.Key as Record<string, unknown>));
    return { Item: row ? structuredClone(row) : undefined };
  }
  if (cmd instanceof PutCommand) {
    const name = cmd.input.TableName!;
    if (!tables.has(name)) tables.set(name, new Map());
    const t = tables.get(name)!;
    const item = cmd.input.Item as Record<string, unknown>;
    const id = keyOf(name, item);
    const cur = t.get(id);
    const cond = cmd.input.ConditionExpression;
    const fail = () => { throw Object.assign(new Error('cond'), { name: 'ConditionalCheckFailedException' }); };
    if (cond === 'attribute_not_exists(incidentId)' && cur) fail();
    if (cond === '#v = :expected' && cur?.version !== (cmd.input.ExpressionAttributeValues as Record<string, unknown>)[':expected']) fail();
    t.set(id, structuredClone(item));
    return {};
  }
  return {};
});
jest.mock('@aws-sdk/lib-dynamodb', () => {
  const actual = jest.requireActual('@aws-sdk/lib-dynamodb');
  return { ...actual, DynamoDBDocumentClient: { from: () => ({ send: (c: unknown) => send(c) }) } };
});

process.env.INCIDENTS_TABLE_NAME = 'inc';
process.env.SOURCE_STATUS_TABLE_NAME = 'status';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { handler } = require('../lambda/handlers/probeSinpad') as typeof import('../lambda/handlers/probeSinpad');

const RECORD = {
  OBJECTID: 1, IDE_SINPAD: 201234, FECHA: Date.parse('2026-12-08T15:00:00Z'), DEPARTAMENTO: 'LAMBAYEQUE', PROVINCIA: 'CHICLAYO',
  DISTRITO: 'SAÑA', FENOMENO: 'LLUVIA INTENSA', DES_GRUPAL_FENOMENO: 'HIDROMETEOROLOGICO', SAFECTA: 120, SDAMNI: 15, SFALLE: 0,
  NUM_POSX: -79.5945, NUM_POSY: -6.8977, FLG_SITUACION: 'A',
};
const ok = (sample: unknown[]) => ({ outcome: 'ok', message: 'OK', httpStatus: 200, elapsedMs: 900, recordCount: sample.length, startedAt: '2026-12-11T20:00:00Z', fieldNames: [], url: 'x', contentType: 'application/json', sample });

beforeEach(() => { tables.clear(); send.mockClear(); probe.mockReset(); });

describe('Normalización SINPAD', () => {
  it('registro → incidente oficial con enlace original y sin "Ejemplo"', () => {
    const i = normalizeSinpad(RECORD)!;
    expect(i.incidentId).toBe('sinpad-201234');
    expect(i.slug).toBe('sinpad-201234');
    expect(i.title).toBe('Lluvia Intensa — Saña');
    expect(i.lat).toBe(-6.8977);
    expect(i.lng).toBe(-79.5945);
    expect(i.eventDate).toBe('2026-12-08T15:00:00.000Z');
    const src = (i.sources as Record<string, unknown>[])[0];
    expect(src.institution).toBe('Oficial (SINPAD)');
    expect(src.isSimulated).toBe(false);
    expect(String(src.url)).toContain('EMERGENCIAS_SINPAD/MapServer/0/query');
    expect(String(src.url)).toContain('IDE_SINPAD%3D201234');
    const pub = toPublicDetail(i);
    expect(JSON.stringify(pub)).not.toContain('Ejemplo');
    expect(pub.isDemo).toBe(false);
  });
  it('expediente CERRADO en SINPAD: estado propio, no "resuelto"', () => {
    const i = normalizeSinpad({ ...RECORD, FLG_SITUACION: 'CERRADO' })!;
    expect(i.status).toBe('cerrado_en_fuente');
    expect(String(i.whatIsHappening)).toContain('no garantiza que el riesgo haya terminado');
    expect(normalizeSinpad({ ...RECORD, FLG_SITUACION: null })!.status).toBe('sin_datos');
  });
  it('sin IDE_SINPAD → se descarta', () => { expect(normalizeSinpad({ ...RECORD, IDE_SINPAD: null })).toBeNull(); });
  it('coordenadas invertidas o fuera del Perú', () => {
    expect(sinpadCoords({ NUM_POSX: -6.8, NUM_POSY: -79.5 })).toEqual({ lat: -6.8, lng: -79.5 });
    expect(sinpadCoords({ NUM_POSX: 10, NUM_POSY: 10 })).toBeNull();
  });
  it('fechas y nombres', () => {
    expect(sinpadDate('08/12/2026')).toBe('2026-12-08T17:00:00.000Z');
    expect(sinpadDate(null)).toBeNull();
    expect(titleCase('SAN JOSÉ DE MORO')).toBe('San José De Moro');
    expect(sourceUrl("1'; DROP")).not.toContain("';");
  });
});

describe('Ingesta (handler)', () => {
  it('dos corridas con los mismos datos: un incidente, sin versiones nuevas', async () => {
    probe.mockResolvedValue(ok([RECORD]));
    const r1 = await handler({});
    const r2 = await handler({});
    expect(r1.created).toBe(1);
    expect(r2.unchanged).toBe(1);
    const inc = tables.get('inc')!;
    expect(inc.size).toBe(1);
    expect(inc.get('sinpad-201234')!.version).toBe(1);
    const st = tables.get('status')!.get('sinpad')!;
    expect(st.outcome).toBe('ok');
    expect(st.lastSuccessAt).toBe(st.lastAttemptAt);
  });

  it('si el registro cambia en la fuente, se actualiza la misma ficha (versión 2)', async () => {
    probe.mockResolvedValue(ok([RECORD]));
    await handler({});
    probe.mockResolvedValue(ok([{ ...RECORD, SAFECTA: 300 }]));
    const r = await handler({});
    expect(r.updated).toBe(1);
    const row = tables.get('inc')!.get('sinpad-201234')!;
    expect(row.version).toBe(2);
    expect(String(row.summary)).toContain('300 personas afectadas');
  });

  it('fuente caída: no borra nada, guarda el fallo, conserva lastSuccessAt y lanza error (alarma)', async () => {
    probe.mockResolvedValue(ok([RECORD]));
    await handler({});
    const firstSuccess = tables.get('status')!.get('sinpad')!.lastSuccessAt;
    probe.mockResolvedValue({ ...ok([]), outcome: 'timeout', message: 'Sin respuesta', httpStatus: null, recordCount: null });
    await expect(handler({})).rejects.toThrow('SINPAD no respondió');
    expect(tables.get('inc')!.size).toBe(1);
    const st = tables.get('status')!.get('sinpad')!;
    expect(st.outcome).toBe('timeout');
    expect(st.lastSuccessAt).toBe(firstSuccess);
  });

  it('dryRun no escribe nada', async () => {
    probe.mockResolvedValue(ok([RECORD]));
    const r = await handler({ dryRun: true }) as { normalized: unknown[] };
    expect(r.normalized).toHaveLength(1);
    expect(tables.size).toBe(0);
  });
});

describe('GET /api/sources/status', () => {
  it('solo campos públicos y mensaje genérico', () => {
    const p = toPublicStatus({ sourceId: 'sinpad', label: 'SINPAD (INDECI)', lastAttemptAt: 'a', lastSuccessAt: 'b', outcome: 'network_error', message: 'Error de red (ECONNRESET) 10.0.0.1', httpStatus: null, elapsedMs: 1, recordCount: 3, upserted: 2 });
    expect(p.message).toBe('No se pudo conectar con la fuente');
    expect(JSON.stringify(p)).not.toContain('10.0.0.1');
    expect(Object.keys(p).sort()).toEqual(['label', 'lastAttemptAt', 'lastSuccessAt', 'message', 'outcome', 'recordCount', 'sourceId', 'upserted']);
  });
});
