import { PutCommand, GetCommand, QueryCommand, ScanCommand } from '@aws-sdk/lib-dynamodb';

const send = jest.fn();
jest.mock('../lambda/utils/incidentsDynamo', () => ({ ddb: { send: (c: unknown) => send(c) }, INCIDENTS_TABLE: 'trama-incidents-test' }));

import { handler as listHandler } from '../lambda/handlers/listIncidents';
import { handler as getHandler } from '../lambda/handlers/getIncident';
import { parseListQuery, decodeCursor, encodeCursor, toPublicDetail, MAX_LIMIT, BadRequest } from '../lambda/utils/incidentPublic';
import { parseSinpadResponse } from '../lambda/utils/sinpad';
import { incident as sana, INCIDENT_ID } from '../scripts/loadSanaIncident';
import { upsertIncident, PutGetClient, VersionConflict, contentHash } from '../lambda/utils/incidentUpsert';

type Res = { statusCode: number; body: string };
const ev = (qs?: Record<string, string>, id?: string) =>
  ({ queryStringParameters: qs, pathParameters: id === undefined ? undefined : { id } }) as never;
const run = async (p: Promise<unknown>) => { const r = (await p) as Res; return { status: r.statusCode, body: JSON.parse(r.body) }; };

beforeEach(() => send.mockReset());

describe('GET /api/incidents — validación', () => {
  it.each([
    [{ category: 'incendio' }, 'category inválida'],
    [{ limit: 'abc' }, 'limit inválido'],
    [{ limit: '0' }, 'limit inválido'],
    [{ limit: '-5' }, 'limit inválido'],
    [{ dept: '<script>' }, 'dept inválido'],
    [{ nextToken: '%%%' }, 'nextToken inválido'],
    [{ nextToken: Buffer.from('no es json').toString('base64url') }, 'nextToken inválido'],
    [{ nextToken: encodeCursor({ incidentId: 'x', extra: 'y' })! }, 'nextToken inválido'],
    // cursor del scan general usado en la consulta por departamento
    [{ dept: 'Lambayeque', nextToken: encodeCursor({ incidentId: 'x' })! }, 'nextToken inválido'],
  ])('%j → 400 sin consultar DynamoDB', async (qs, msg) => {
    const r = await run(listHandler(ev(qs)));
    expect(r.status).toBe(400);
    expect(r.body.error).toContain(msg);
    expect(send).not.toHaveBeenCalled();
  });

  it(`limit por encima de ${MAX_LIMIT} se recorta`, () => {
    expect(parseListQuery({ limit: '5000' }).limit).toBe(MAX_LIMIT);
    expect(parseListQuery({}).limit).toBe(50);
  });

  it('cursor válido ida y vuelta', () => {
    const key = { departamento: 'Lambayeque', eventDate: '2026-12-07', incidentId: 'sana-2026-12-07' };
    expect(decodeCursor(encodeCursor(key)!, true)).toEqual(key);
    expect(() => decodeCursor(encodeCursor(key)!, false)).toThrow(BadRequest);
  });

  it('cursor bien formado pero rechazado por DynamoDB → 400, no 500', async () => {
    send.mockRejectedValueOnce(Object.assign(new Error('bad key'), { name: 'ValidationException' }));
    const r = await run(listHandler(ev({ nextToken: encodeCursor({ incidentId: 'zzz' })! })));
    expect(r.status).toBe(400);
  });
});

describe('GET /api/incidents — contrato', () => {
  it('devuelve { items, count, nextToken } con campos públicos', async () => {
    send.mockResolvedValueOnce({ Items: [{ ...sana, _ip: '1.2.3.4', _deviceId: 'd1' }], LastEvaluatedKey: { incidentId: INCIDENT_ID } });
    const r = await run(listHandler(ev({ dept: 'Lambayeque', category: 'emergencia', limit: '10' })));
    expect(r.status).toBe(200);
    expect(Object.keys(r.body).sort()).toEqual(['count', 'items', 'nextToken']);
    expect(r.body.count).toBe(1);
    expect(typeof r.body.nextToken).toBe('string');
    const it0 = r.body.items[0];
    expect(it0.incidentId).toBe(INCIDENT_ID);
    expect(it0.slug).toBe(INCIDENT_ID);
    for (const k of ['_ip', '_deviceId', 'sources', 'citizenObservations', 'history', 'loadedAt', 'loadScript']) expect(it0).not.toHaveProperty(k);

    const cmd = send.mock.calls[0][0];
    expect(cmd).toBeInstanceOf(QueryCommand);
    expect(cmd.input.IndexName).toBe('dept-eventDate-index');
    expect(cmd.input.Limit).toBe(10);
    expect(cmd.input.FilterExpression).toBe('#cat = :cat AND attribute_not_exists(retiredAt)');
  });

  it('sin dept usa Scan y nextToken null al final', async () => {
    send.mockResolvedValueOnce({ Items: [] });
    const r = await run(listHandler(ev()));
    expect(r.body).toEqual({ items: [], count: 0, nextToken: null });
    expect(send.mock.calls[0][0]).toBeInstanceOf(ScanCommand);
  });
});

describe('GET /api/incidents/{id}', () => {
  it('id mal formado → 400', async () => {
    expect((await run(getHandler(ev(undefined, '%E0%A4%A')))).status).toBe(400);
    expect((await run(getHandler(ev(undefined, 'a b/c')))).status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });

  it('no existe ni por id ni por slug → 404', async () => {
    send.mockResolvedValueOnce({}).mockResolvedValueOnce({ Items: [] });
    const r = await run(getHandler(ev(undefined, 'no-existe')));
    expect(r.status).toBe(404);
    expect(send.mock.calls[0][0]).toBeInstanceOf(GetCommand);
    expect(send.mock.calls[1][0]).toBeInstanceOf(QueryCommand);
  });

  it('ficha pública: sin datos privados, sin metadatos de imagen, sin GPS exacto', async () => {
    const stored = {
      ...sana,
      lat: -6.897712345, lng: -79.594598765,
      _privateNotes: 'interno', _ip: '1.2.3.4', _deviceId: 'abc',
      citizenObservations: [
        ...sana.citizenObservations,
        { id: 'obs-real', date: '2026-12-09T10:00:00-05:00', text: 'Agua en la vía', isSimulated: false,
          author: 'Juan Pérez', email: 'juan@x.pe', lat: -6.8977123, lng: -79.5945987,
          photoKey: 'photos/abc.jpg', exif: { GPSLatitude: -6.8977123, Make: 'Phone' } },
      ],
    };
    send.mockResolvedValueOnce({ Item: stored });
    const r = await run(getHandler(ev(undefined, INCIDENT_ID)));
    expect(r.status).toBe(200);
    const json = JSON.stringify(r.body);
    for (const leak of ['interno', '1.2.3.4', 'abc', 'Juan Pérez', 'juan@x.pe', 'photos/abc.jpg', 'GPSLatitude', '6.8977123', 'loadScript', 'Vecino A']) {
      expect(json).not.toContain(leak);
    }
    expect(r.body.lat).toBe(-6.898);
    expect(r.body.lng).toBe(-79.595);
    const real = r.body.citizenObservations.find((o: { id: string }) => o.id === 'obs-real');
    expect(Object.keys(real).sort()).toEqual(['date', 'id', 'isSimulated', 'label', 'text']);
    expect(real.label).toBe('Aporte ciudadano');
  });
});

/** Tabla en memoria que evalúa las condiciones que usa el upsert, como DynamoDB. */
class MemoryTable implements PutGetClient {
  rows = new Map<string, Record<string, unknown>>();
  puts = 0;
  /** Simula otra carga que cambia la versión justo antes del próximo Put. */
  interfere?: () => void;
  async send(cmd: PutCommand | GetCommand) {
    if (cmd instanceof GetCommand) {
      const row = this.rows.get((cmd.input.Key as { incidentId: string }).incidentId);
      return { Item: row ? structuredClone(row) : undefined };
    }
    const hook = this.interfere; this.interfere = undefined; hook?.();
    const item = cmd.input.Item as Record<string, unknown>;
    const id = String(item.incidentId);
    const cur = this.rows.get(id);
    const cond = cmd.input.ConditionExpression;
    const fail = () => { throw Object.assign(new Error('The conditional request failed'), { name: 'ConditionalCheckFailedException' }); };
    if (cond === 'attribute_not_exists(incidentId)' && cur) fail();
    if (cond === '#v = :expected' && (!cur || cur.version !== (cmd.input.ExpressionAttributeValues as { ':expected': number })[':expected'])) fail();
    if (cond === 'attribute_exists(incidentId) AND attribute_not_exists(#v)' && (!cur || cur.version !== undefined)) fail();
    this.rows.set(id, structuredClone(item));
    this.puts++;
    return {};
  }
}

const COEN = 'https://portal.indeci.gob.pe/emergencias/reporte-preliminar-n-1222-7-12-2026-coen-indeci-1130-horas-lluvias-intensas-en-el-distrito-de-sana-lambayeque/';
const base = sana as unknown as Record<string, unknown>;

describe('Carga versionada del reporte COEN de Saña', () => {
  it('dos cargas con el mismo contenido: un solo incidente, sin cambios', async () => {
    const t = new MemoryTable();
    expect(await upsertIncident(t, 'trama-incidents', base)).toEqual({ outcome: 'created', version: 1 });
    const first = structuredClone(t.rows.get(INCIDENT_ID));
    expect(await upsertIncident(t, 'trama-incidents', structuredClone(base))).toEqual({ outcome: 'unchanged', version: 1 });
    expect(t.rows.size).toBe(1);
    expect(t.puts).toBe(1);                         // la segunda carga no escribió
    expect(t.rows.get(INCIDENT_ID)).toEqual(first); // ni un campo cambió
    const row = t.rows.get(INCIDENT_ID)!;
    expect(row.coenUrl).toBe(COEN);
    expect((row.sources as { url: string }[])[0].url).toBe(COEN);
  });

  it('estado y retrievedAt cambiados: actualiza con versión + 1 y conserva id, slug y enlace', async () => {
    const t = new MemoryTable();
    await upsertIncident(t, 'trama-incidents', base);
    const firstLoadedAt = t.rows.get(INCIDENT_ID)!.firstLoadedAt;
    const changed = { ...structuredClone(base), status: 'en_descenso', retrievedAt: '2026-12-12T08:00:00-05:00' };
    expect(await upsertIncident(t, 'trama-incidents', changed)).toEqual({ outcome: 'updated', version: 2 });
    const row = t.rows.get(INCIDENT_ID)!;
    expect(t.rows.size).toBe(1);
    expect(row.status).toBe('en_descenso');
    expect(row.retrievedAt).toBe('2026-12-12T08:00:00-05:00');
    expect(row.version).toBe(2);
    expect(row.incidentId).toBe(INCIDENT_ID);
    expect(row.slug).toBe(INCIDENT_ID);
    expect(row.coenUrl).toBe(COEN);
    expect(row.firstLoadedAt).toBe(firstLoadedAt);
    expect(row.contentHash).toBe(contentHash(row));
    // y cargar otra vez el contenido nuevo ya no cambia nada
    expect(await upsertIncident(t, 'trama-incidents', structuredClone(changed))).toEqual({ outcome: 'unchanged', version: 2 });
  });

  it('no deja reemplazar el enlace original ni el slug', async () => {
    const t = new MemoryTable();
    await upsertIncident(t, 'trama-incidents', base);
    const evil = structuredClone(base);
    evil.coenUrl = 'https://otro.example/falso';
    evil.slug = 'otro-slug';
    (evil.sources as { url: string }[])[0].url = 'https://otro.example/falso';
    evil.status = 'activo';
    await upsertIncident(t, 'trama-incidents', evil);
    const row = t.rows.get(INCIDENT_ID)!;
    expect(row.status).toBe('activo');
    expect(row.coenUrl).toBe(COEN);
    expect(row.slug).toBe(INCIDENT_ID);
    expect((row.sources as { url: string }[])[0].url).toBe(COEN);
  });

  it('bloqueo optimista: una versión vieja no pisa una carga concurrente', async () => {
    const t = new MemoryTable();
    await upsertIncident(t, 'trama-incidents', base);
    // Otra carga sube la versión en cada intento: tras un reintento se rinde.
    const bump = () => { const r = t.rows.get(INCIDENT_ID)!; r.version = (r.version as number) + 1; t.interfere = bump; };
    t.interfere = bump;
    await expect(upsertIncident(t, 'trama-incidents', { ...structuredClone(base), status: 'activo' })).rejects.toBeInstanceOf(VersionConflict);
    expect(t.rows.get(INCIDENT_ID)!.status).toBe('sin_datos');
  });

  it('registro antiguo sin "version" se actualiza a versión 1', async () => {
    const t = new MemoryTable();
    t.rows.set(INCIDENT_ID, structuredClone(base)); // como lo dejaba el script v1
    expect(await upsertIncident(t, 'trama-incidents', base)).toEqual({ outcome: 'updated', version: 1 });
  });

  it('distingue observaciones simuladas ("Ejemplo") de la fuente oficial', async () => {
    const t = new MemoryTable();
    await upsertIncident(t, 'trama-incidents', base);
    const d = toPublicDetail(t.rows.get(INCIDENT_ID)!);
    const obs = d.citizenObservations as { isSimulated: boolean; label: string }[];
    expect(obs.length).toBe(2);
    expect(obs.every(o => o.isSimulated && o.label === 'Ejemplo')).toBe(true);
    const src = (d.sources as { isSimulated: boolean; label?: string; recordType: string }[])[0];
    expect(src.isSimulated).toBe(false);
    expect(src.label).toBeUndefined();
    expect(src.recordType).toBe('oficial_archivado');
    for (const k of ['version', 'contentHash', 'firstLoadedAt', 'updatedAt', 'loadScript']) expect(d).not.toHaveProperty(k);
  });
});
describe('Validación de la respuesta SINPAD', () => {
  it('acepta la forma ArcGIS esperada', () => {
    const r = parseSinpadResponse({ fields: [{ name: 'DISTRITO' }], features: [{ attributes: { DISTRITO: 'SAÑA', N: 1, X: null } }] });
    expect(r.kind).toBe('features');
  });
  it.each([
    [null, 'invalid'],
    ['texto', 'invalid'],
    [{ features: 'no' }, 'invalid'],
    [{ features: [{ attributes: { A: { anidado: 1 } } }] }, 'invalid'],
    [{ features: [{}] }, 'invalid'],
    [{ error: { code: 400, message: 'Invalid field', details: ['DEPARTAMENTO'] } }, 'error'],
  ])('%j → %s', (body, kind) => {
    expect(parseSinpadResponse(body).kind).toBe(kind);
  });
});

