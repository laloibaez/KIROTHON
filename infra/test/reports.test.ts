import { QueryCommand, ScanCommand } from '@aws-sdk/lib-dynamodb';

const send = jest.fn();
jest.mock('../lambda/utils/dynamo', () => ({ ddb: { send: (c: unknown) => send(c) }, TABLE_NAME: 'reports-test' }));

import { handler as publicList } from '../lambda/handlers/listReports';
import { handler as authorityList } from '../lambda/handlers/authorityListReports';
import { toPublicReport } from '../lambda/utils/reportPublic';
import { encodeCursor } from '../lambda/utils/incidentPublic';

type Res = { statusCode: number; body: string };
const claims = (groups?: string[]) => ({ requestContext: { authorizer: { jwt: { claims: { sub: 'u-1', ...(groups ? { 'cognito:groups': groups } : {}) } } } } });
const ev = (qs?: Record<string, string>, groups: string[] = ['trama-autoridad']) => ({ queryStringParameters: qs, ...claims(groups) }) as never;
const run = async (p: Promise<unknown>) => { const r = (await p) as Res; return { status: r.statusCode, body: JSON.parse(r.body) }; };

const FULL = {
  reportId: '0b9f0c1e-1111-2222-3333-aaaabbbbcccc',
  createdAt: '2026-12-11T10:00:00.000Z',
  updatedAt: '2026-12-11T10:05:00.000Z',
  description: 'Familia atrapada en Av. Bolognesi 345, llamar al 999888777',
  latitude: -6.771412345,
  longitude: -79.840912345,
  photoKey: 'photos/abc.jpg',
  photoCheck: { status: 'sospechosa', reasons: ['software_edicion'] },
  status: 'classified', type: 'persona_en_riesgo', urgency: 5,
  summary: 'Familia atrapada', classifiedBy: 'rules',
  ip: '1.2.3.4', deviceId: 'dev-1', author: 'Juan',
};

beforeEach(() => send.mockReset());

describe('GET /reports (público)', () => {
  it('solo devuelve tipo, urgencia, estado, fecha y coordenadas redondeadas', async () => {
    send.mockResolvedValueOnce({ Items: [FULL], LastEvaluatedKey: { reportId: FULL.reportId, createdAt: FULL.createdAt } });
    send.mockResolvedValueOnce({ Items: [] }); // segunda página del Scan
    const r = await run(publicList(ev()));
    expect(r.status).toBe(200);
    expect(r.body.nextToken).toBeNull(); // el cursor llevaría reportId
    const it0 = r.body.items[0];
    expect(Object.keys(it0).sort()).toEqual(['createdAt', 'lat', 'lng', 'photoUrl', 'status', 'type', 'urgency', 'zoneUbigeo']);
    expect(it0.photoUrl).toBeNull(); // la foto está «sospechosa»: no se publica
    expect(it0.lat).toBe(-6.771);
    expect(it0.lng).toBe(-79.841);
    const json = JSON.stringify(r.body);
    for (const leak of [FULL.reportId, 'Bolognesi', '999888777', 'photos/abc.jpg', 'sospechosa', '1.2.3.4', 'dev-1', 'Juan', '6.771412345', 'Familia atrapada']) {
      expect(json).not.toContain(leak);
    }
  });

  it('pide a DynamoDB solo los atributos públicos', async () => {
    send.mockResolvedValueOnce({ Items: [] });
    await run(publicList(ev()));
    const cmd = send.mock.calls[0][0];
    expect(cmd).toBeInstanceOf(ScanCommand);
    expect(cmd.input.ProjectionExpression).toBe('#t, urgency, #s, createdAt, latitude, longitude, zoneUbigeo, publicPhotoKey, photoCheck');
  });

  it('filtro por estado usa el índice y la proyección pública', async () => {
    send.mockResolvedValueOnce({ Items: [] });
    await run(publicList(ev({ status: 'new', type: 'inundacion', limit: '500' })));
    const cmd = send.mock.calls[0][0];
    expect(cmd).toBeInstanceOf(QueryCommand);
    expect(cmd.input.IndexName).toBe('status-createdAt-index');
    expect(cmd.input.Limit).toBe(100);
    expect(cmd.input.ProjectionExpression).toContain('latitude');
    expect(cmd.input.ProjectionExpression).not.toContain('description');
  });

  it.each([
    [{ status: 'borrado' }, 'status inválido'],
    [{ type: 'incendio' }, 'type inválido'],
    [{ urgencyMin: '9' }, 'urgencyMin inválido'],
    [{ limit: 'mucho' }, 'limit inválido'],
  ])('%j → 400', async (qs, msg) => {
    const r = await run(publicList(ev(qs)));
    expect(r.status).toBe(400);
    expect(r.body.error).toContain(msg);
    expect(send).not.toHaveBeenCalled();
  });

  it('toPublicReport descarta cualquier campo desconocido', () => {
    expect(Object.keys(toPublicReport({ ...FULL, nuevoCampoPrivado: 'x' })).sort())
      .toEqual(['createdAt', 'lat', 'lng', 'photoUrl', 'status', 'type', 'urgency', 'zoneUbigeo']);
  });
});

describe('GET /authority/reports (privado)', () => {
  it('devuelve el detalle completo y un cursor', async () => {
    send.mockResolvedValueOnce({ Items: [FULL], LastEvaluatedKey: { reportId: FULL.reportId, createdAt: FULL.createdAt } });
    const r = await run(authorityList(ev({ limit: '10' })));
    expect(r.status).toBe(200);
    expect(r.body.items[0].description).toBe(FULL.description);
    expect(r.body.items[0].latitude).toBe(FULL.latitude);
    expect(r.body.items[0].photoKey).toBe(FULL.photoKey);
    expect(typeof r.body.nextToken).toBe('string');
    expect(send.mock.calls[0][0].input.ProjectionExpression).toBeUndefined();
  });

  it('sin sesión → 401; ciudadana → 403; admin → 200', async () => {
    expect((await run(authorityList({ queryStringParameters: {} } as never))).status).toBe(401);
    expect((await run(authorityList(ev({}, [])))).status).toBe(403);
    expect(send).not.toHaveBeenCalled();
    send.mockResolvedValueOnce({ Items: [FULL] });
    expect((await run(authorityList(ev({}, ['trama-admin'])))).status).toBe(200);
  });

  it.each([
    ['%%%'],
    [Buffer.from('nada').toString('base64url')],
    [encodeCursor({ incidentId: 'x' })!],
    [encodeCursor({ reportId: 'x', createdAt: 'y', extra: 'z' })!],
  ])('cursor inválido %s → 400', async (tok) => {
    const r = await run(authorityList(ev({ nextToken: tok })));
    expect(r.status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });
});
