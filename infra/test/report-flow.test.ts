/**
 * Reportes de punta a punta: aparecen en el mapa público al instante (estado «new», sin foto ni autor),
 * límite contra spam, «visto» por una autoridad y «Mis reportes» (cada cuenta ve solo lo suyo).
 */
import { BatchGetCommand, GetCommand, PutCommand, QueryCommand, ScanCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';

const send = jest.fn();
jest.mock('../lambda/utils/dynamo', () => ({ ddb: { send: (c: unknown) => send(c) }, TABLE_NAME: 'reports-test' }));
jest.mock('@aws-sdk/s3-request-presigner', () => ({ getSignedUrl: async (_c: unknown, cmd: { input: { Key: string } }) => `https://firmada.test/${cmd.input.Key}` }));
jest.mock('@aws-sdk/client-lambda', () => {
  const actual = jest.requireActual('@aws-sdk/client-lambda');
  return { ...actual, LambdaClient: jest.fn().mockImplementation(() => ({ send: jest.fn().mockResolvedValue({}) })) };
});
process.env.PHOTOS_BUCKET = 'bucket-test';
process.env.PHOTO_HASH_TABLE_NAME = 'hashes-test';

// require (no import) para que lean las variables de entorno definidas arriba
/* eslint-disable @typescript-eslint/no-var-requires */
const { handler: createReport } = require('../lambda/handlers/createReport') as typeof import('../lambda/handlers/createReport');
const { handler: publicList } = require('../lambda/handlers/listReports') as typeof import('../lambda/handlers/listReports');
const { handler: reportSeen } = require('../lambda/handlers/reportSeen') as typeof import('../lambda/handlers/reportSeen');
const { handler: myReports } = require('../lambda/handlers/myReports') as typeof import('../lambda/handlers/myReports');
const { takeSubmission, whoKey } = require('../lambda/utils/rateLimit') as typeof import('../lambda/utils/rateLimit');
/* eslint-enable @typescript-eslint/no-var-requires */

type Res = { statusCode: number; body: string };
const call = async (p: Promise<unknown>) => { const r = (await p) as Res; return { status: r.statusCode, body: JSON.parse(r.body) }; };
const jwt = (sub: string, groups?: string[]) => ({ requestContext: { authorizer: { jwt: { claims: { sub, ...(groups ? { 'cognito:groups': groups } : {}) } } } } });
const ID = '0b9f0c1e-1111-2222-3333-aaaabbbbcccc';
const AT = '2026-12-11T10:00:00.000Z';
const conditionalFail = () => Object.assign(new Error('x'), { name: 'ConditionalCheckFailedException' });
const puts = () => send.mock.calls.map(c => c[0]).filter(c => c instanceof PutCommand && c.input.TableName === 'reports-test');

beforeEach(() => send.mockReset().mockResolvedValue({}));

describe('límite contra spam', () => {
  it('takeSubmission cuenta por ventana y se niega al pasar el tope', async () => {
    expect(await takeSubmission('ip:a', [{ windowSec: 3600, max: 2 }], 'hashes-test', 1_000_000)).toBe(true);
    const cmd = send.mock.calls[0][0] as UpdateCommand;
    expect(cmd.input.TableName).toBe('hashes-test');
    expect((cmd.input.Key as { hash: string }).hash).toBe(`rl:ip:a:3600:${Math.floor(1_000_000 / 1000 / 3600)}`);
    expect(cmd.input.ConditionExpression).toContain('cnt < :max');
    send.mockRejectedValueOnce(conditionalFail());
    expect(await takeSubmission('ip:a', [{ windowSec: 3600, max: 2 }], 'hashes-test')).toBe(false);
  });
  it('la IP no se guarda en claro', () => {
    expect(whoKey('ip', '203.0.113.9')).toMatch(/^ip:[0-9a-f]{24}$/);
    expect(whoKey('ip', '203.0.113.9')).not.toContain('203');
  });
  it('sin cuenta: pasado el tope responde 429 y NO guarda el reporte', async () => {
    send.mockRejectedValueOnce(conditionalFail());
    const r = await call(createReport({ body: JSON.stringify({ description: 'agua', latitude: -6.77, longitude: -79.84 }), requestContext: { http: { sourceIp: '203.0.113.9' } } } as never));
    expect(r.status).toBe(429);
    expect(r.body.error).toMatch(/varios reportes/);
    expect(puts()).toHaveLength(0);
  });
  it('con cuenta usa el tope de la cuenta (no el de la IP) y guarda authorId y el seguimiento de «visto»', async () => {
    const r = await call(createReport({ body: JSON.stringify({ description: 'agua', latitude: -6.77, longitude: -79.84 }), ...jwt('cuenta-1') } as never));
    expect(r.status).toBe(201);
    const updates = send.mock.calls.map(c => c[0]).filter(c => c instanceof UpdateCommand) as UpdateCommand[];
    expect(updates.every(u => (u.input.Key as { hash: string }).hash.startsWith('rl:sub:'))).toBe(true);
    expect(puts()[0].input.Item).toMatchObject({ authorId: 'cuenta-1', trackSeen: true, status: 'new' });
  });
  it('sin cuenta: guarda trackSeen y ningún autor', async () => {
    await call(createReport({ body: JSON.stringify({ description: 'agua', latitude: -6.77, longitude: -79.84 }) } as never));
    const item = puts()[0].input.Item as Record<string, unknown>;
    expect(item.trackSeen).toBe(true);
    expect(item).not.toHaveProperty('authorId');
  });
  it('el personal no tiene tope', async () => {
    const r = await call(createReport({ routeKey: 'POST /authority/reports', body: JSON.stringify({ description: 'agua', latitude: -6.77, longitude: -79.84, type: 'otro', urgency: 2 }), ...jwt('p-1', ['trama-autoridad']) } as never));
    expect(r.status).toBe(201);
    expect(send.mock.calls.some(c => c[0] instanceof UpdateCommand)).toBe(false);
    expect(puts()[0].input.Item).not.toHaveProperty('trackSeen');
  });
});

describe('GET /reports: lo que ve el público', () => {
  const item = (o: Record<string, unknown>) => ({ reportId: ID, createdAt: AT, latitude: -6.7714, longitude: -79.8409, status: 'new', zoneUbigeo: '140101', ...o });
  it('un reporte recién enviado (new, sin tipo ni urgencia) sale de inmediato', async () => {
    send.mockResolvedValueOnce({ Items: [item({})] });
    const r = await call(publicList({ queryStringParameters: { limit: '100' } } as never));
    expect(r.body.items).toHaveLength(1);
    expect(r.body.items[0]).toMatchObject({ status: 'new', type: null, urgency: null, lat: -6.771, lng: -79.841, photoUrl: null });
  });
  it('los descartados no salen', async () => {
    send.mockResolvedValueOnce({ Items: [item({ status: 'discarded' }), item({ createdAt: '2026-12-11T11:00:00.000Z' })] });
    const r = await call(publicList({} as never));
    expect(r.body.items).toHaveLength(1);
    expect(r.body.items[0].createdAt).toBe('2026-12-11T11:00:00.000Z');
  });
  it('lee todas las páginas del Scan y ordena por fecha (el Scan aplica Limit antes de ordenar)', async () => {
    send.mockResolvedValueOnce({ Items: [item({ createdAt: '2026-12-10T00:00:00.000Z' })], LastEvaluatedKey: { reportId: ID, createdAt: AT } });
    send.mockResolvedValueOnce({ Items: [item({ createdAt: '2026-12-12T00:00:00.000Z' })] });
    const r = await call(publicList({ queryStringParameters: { limit: '100' } } as never));
    expect(send.mock.calls.filter(c => c[0] instanceof ScanCommand)).toHaveLength(2);
    expect(r.body.items.map((i: { createdAt: string }) => i.createdAt)).toEqual(['2026-12-12T00:00:00.000Z', '2026-12-10T00:00:00.000Z']);
  });
  it('la foto solo se publica si la revisión no halló alertas, y es la copia sin metadatos', async () => {
    send.mockResolvedValueOnce({ Items: [
      item({ createdAt: '2026-12-11T01:00:00.000Z', publicPhotoKey: 'public/a.jpg', photoCheck: { status: 'sin_alertas', sha256: 'zzz' } }),
      item({ createdAt: '2026-12-11T02:00:00.000Z', publicPhotoKey: 'public/b.jpg', photoCheck: { status: 'por_verificar' } }),
      item({ createdAt: '2026-12-11T03:00:00.000Z', publicPhotoKey: 'public/c.jpg', photoCheck: { status: 'sospechosa' } }),
      item({ createdAt: '2026-12-11T04:00:00.000Z', photoKey: 'photos/original.jpg', photoCheck: { status: 'sin_alertas' } }),
    ] });
    const r = await call(publicList({} as never));
    const byTime = Object.fromEntries(r.body.items.map((i: { createdAt: string; photoUrl: string | null }) => [i.createdAt.slice(11, 13), i.photoUrl]));
    expect(byTime['01']).toBe('https://firmada.test/public/a.jpg');
    expect(byTime['02']).toBeNull();
    expect(byTime['03']).toBeNull();
    expect(byTime['04']).toBeNull(); // sin copia pública no se publica el original
    expect(JSON.stringify(r.body)).not.toContain('zzz');
    expect(JSON.stringify(r.body)).not.toContain('photos/');
  });
});

describe('POST /authority/reports/{id}/seen', () => {
  const ev = (o: Record<string, unknown> = {}, groups: string[] | null = ['trama-autoridad']) => ({ pathParameters: { id: ID }, body: JSON.stringify({ createdAt: AT }), ...(groups ? jwt('staff-1', groups) : {}), ...o }) as never;
  it('sin sesión 401, ciudadana 403, datos inválidos 400', async () => {
    expect((await call(reportSeen(ev({}, null)))).status).toBe(401);
    expect((await call(reportSeen(ev({}, [])))).status).toBe(403);
    expect((await call(reportSeen(ev({ pathParameters: { id: '../x' } })))).status).toBe(400);
    expect((await call(reportSeen(ev({ body: JSON.stringify({ createdAt: 'ayer' }) })))).status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });
  it('la primera vez guarda firstSeenAt sin tocar updatedAt', async () => {
    const r = await call(reportSeen(ev()));
    expect(r.status).toBe(200);
    expect(r.body.alreadySeen).toBe(false);
    const u = send.mock.calls[0][0] as UpdateCommand;
    expect(u.input.UpdateExpression).toBe('SET firstSeenAt = :now, firstSeenBy = :by');
    expect(u.input.UpdateExpression).not.toContain('updatedAt');
    expect(u.input.ConditionExpression).toContain('attribute_not_exists(firstSeenAt)');
    expect(u.input.Key).toEqual({ reportId: ID, createdAt: AT });
  });
  it('las siguientes veces NO sobrescribe y devuelve la hora original', async () => {
    send.mockRejectedValueOnce(conditionalFail());
    send.mockResolvedValueOnce({ Item: { firstSeenAt: '2026-12-11T10:07:00.000Z' } });
    const r = await call(reportSeen(ev()));
    expect(r.body).toEqual({ reportId: ID, firstSeenAt: '2026-12-11T10:07:00.000Z', alreadySeen: true });
    expect(send.mock.calls[1][0]).toBeInstanceOf(GetCommand);
  });
  it('reporte inexistente → 404', async () => {
    send.mockRejectedValueOnce(conditionalFail());
    send.mockResolvedValueOnce({});
    expect((await call(reportSeen(ev()))).status).toBe(404);
  });
});

describe('GET /api/my-reports', () => {
  const row = (o: Record<string, unknown>) => ({ reportId: ID, createdAt: AT, authorId: 'cuenta-1', description: 'texto privado', latitude: -6.77141, longitude: -79.84091, status: 'classified', type: 'inundacion', zoneDistrito: 'Chiclayo', zoneProvincia: 'Chiclayo', zoneDepartamento: 'Lambayeque', trackSeen: true, ...o });
  it('sin sesión → 401', async () => { expect((await call(myReports({} as never))).status).toBe(401); });
  it('busca por el sub del TOKEN y devuelve solo lo propio, sin authorId', async () => {
    send.mockResolvedValueOnce({ Items: [{ reportId: ID, createdAt: AT }, { reportId: 'otro', createdAt: AT }] });
    send.mockResolvedValueOnce({ Responses: { 'reports-test': [
      row({}),
      row({ reportId: 'otro', authorId: 'cuenta-2' }), // jamás debería llegar, pero si llega se descarta
    ] } });
    const r = await call(myReports({ queryStringParameters: { authorId: 'cuenta-2' }, ...jwt('cuenta-1') } as never));
    const q = send.mock.calls[0][0] as QueryCommand;
    expect(q.input.IndexName).toBe('author-createdAt-index');
    expect(q.input.ExpressionAttributeValues).toEqual({ ':a': 'cuenta-1' });
    expect(send.mock.calls[1][0]).toBeInstanceOf(BatchGetCommand);
    expect(r.body.items).toHaveLength(1);
    expect(r.body.items[0]).toMatchObject({ reportId: ID, type: 'inundacion', status: 'classified', zone: { distrito: 'Chiclayo', provincia: 'Chiclayo', departamento: 'Lambayeque' }, lat: -6.771, lng: -79.841, hasPhoto: false, photoUrl: null, firstSeenAt: null, seenTracking: true });
    const json = JSON.stringify(r.body);
    for (const leak of ['cuenta-1', 'cuenta-2', 'texto privado', '6.77141']) expect(json).not.toContain(leak);
  });
  it('visto: devuelve firstSeenAt; reportes viejos: seenTracking false (la pantalla dice «Sin registro»)', async () => {
    send.mockResolvedValueOnce({ Items: [{ reportId: ID, createdAt: AT }, { reportId: 'viejo', createdAt: '2026-11-01T00:00:00.000Z' }] });
    send.mockResolvedValueOnce({ Responses: { 'reports-test': [
      row({ firstSeenAt: '2026-12-11T10:12:00.000Z' }),
      row({ reportId: 'viejo', createdAt: '2026-11-01T00:00:00.000Z', trackSeen: undefined }),
    ] } });
    const r = await call(myReports(jwt('cuenta-1') as never));
    expect(r.body.items[0]).toMatchObject({ reportId: ID, firstSeenAt: '2026-12-11T10:12:00.000Z' });
    expect(r.body.items[1]).toMatchObject({ reportId: 'viejo', firstSeenAt: null, seenTracking: false });
  });
  it('con foto: miniatura firmada; el original privado solo se firma para su dueño', async () => {
    send.mockResolvedValueOnce({ Items: [{ reportId: ID, createdAt: AT }] });
    send.mockResolvedValueOnce({ Responses: { 'reports-test': [row({ photoKey: 'photos/o.jpg', publicPhotoKey: 'public/p.jpg', photoCheck: { status: 'por_verificar' } })] } });
    const r = await call(myReports(jwt('cuenta-1') as never));
    expect(r.body.items[0]).toMatchObject({ hasPhoto: true, photoUrl: 'https://firmada.test/public/p.jpg', photoStatus: 'por_verificar' });
  });
  it('sin reportes → lista vacía y no lee la tabla', async () => {
    send.mockResolvedValueOnce({ Items: [] });
    const r = await call(myReports(jwt('cuenta-1') as never));
    expect(r.body).toEqual({ items: [], count: 0 });
    expect(send).toHaveBeenCalledTimes(1);
  });
});
