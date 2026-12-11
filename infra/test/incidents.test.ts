import { PutCommand, GetCommand, QueryCommand, ScanCommand } from '@aws-sdk/lib-dynamodb';

const send = jest.fn();
jest.mock('../lambda/utils/incidentsDynamo', () => ({ ddb: { send: (c: unknown) => send(c) }, INCIDENTS_TABLE: 'trama-incidents-test' }));

import { handler as listHandler } from '../lambda/handlers/listIncidents';
import { handler as getHandler } from '../lambda/handlers/getIncident';
import { parseListQuery, decodeCursor, encodeCursor, toPublicDetail, MAX_LIMIT, BadRequest } from '../lambda/utils/incidentPublic';
import { parseSinpadResponse } from '../lambda/utils/sinpad';
import { incident as sana, INCIDENT_ID, loadIncidentOnce, PutGetClient } from '../scripts/loadSanaIncident';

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
    expect(cmd.input.FilterExpression).toBe('#cat = :cat');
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

/** Tabla en memoria que respeta attribute_not_exists(incidentId), como DynamoDB. */
class MemoryTable implements PutGetClient {
  rows = new Map<string, Record<string, unknown>>();
  async send(cmd: PutCommand | GetCommand) {
    if (cmd instanceof PutCommand) {
      const item = cmd.input.Item as Record<string, unknown>;
      const id = String(item.incidentId);
      if (cmd.input.ConditionExpression === 'attribute_not_exists(incidentId)' && this.rows.has(id)) {
        throw Object.assign(new Error('The conditional request failed'), { name: 'ConditionalCheckFailedException' });
      }
      this.rows.set(id, structuredClone(item));
      return {};
    }
    const key = cmd.input.Key as { incidentId: string };
    return { Item: this.rows.get(key.incidentId) };
  }
}

describe('Carga del reporte COEN de Saña', () => {
  it('cargar dos veces deja un solo incidente y conserva el enlace original', async () => {
    const t = new MemoryTable();
    expect(await loadIncidentOnce(t, 'trama-incidents', sana)).toBe('created');
    expect(await loadIncidentOnce(t, 'trama-incidents', { ...sana, loadedAt: 'otra-fecha' })).toBe('exists');
    expect(t.rows.size).toBe(1);
    const row = t.rows.get(INCIDENT_ID)!;
    expect(row.loadedAt).toBe(sana.loadedAt); // la segunda carga no sobrescribió
    const coen = 'https://portal.indeci.gob.pe/emergencias/reporte-preliminar-n-1222-7-12-2026-coen-indeci-1130-horas-lluvias-intensas-en-el-distrito-de-sana-lambayeque/';
    expect(row.coenUrl).toBe(coen);
    expect((row.sources as { url: string }[])[0].url).toBe(coen);
  });

  it('distingue observaciones simuladas ("Ejemplo") de la fuente oficial', () => {
    const d = toPublicDetail(sana as unknown as Record<string, unknown>);
    const obs = d.citizenObservations as { isSimulated: boolean; label: string }[];
    expect(obs.length).toBe(2);
    expect(obs.every(o => o.isSimulated && o.label === 'Ejemplo')).toBe(true);
    const src = (d.sources as { isSimulated: boolean; label?: string; recordType: string }[])[0];
    expect(src.isSimulated).toBe(false);
    expect(src.label).toBeUndefined();
    expect(src.recordType).toBe('oficial_archivado');
    expect(d.isDemo).toBe(true);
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
