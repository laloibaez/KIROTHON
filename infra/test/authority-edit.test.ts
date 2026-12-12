/** Panel de autoridades: crear reporte, editar con historial, «Descartado» y clasificación que no pisa lo editado. */
const ddbSend = jest.fn();
jest.mock('../lambda/utils/dynamo', () => ({ ddb: { send: (c: unknown) => ddbSend(c) }, TABLE_NAME: 'reports-test' }));
const s3Send = jest.fn();
jest.mock('@aws-sdk/client-s3', () => {
  const actual = jest.requireActual('@aws-sdk/client-s3');
  return { ...actual, S3Client: jest.fn().mockImplementation(() => ({ send: (c: unknown) => s3Send(c) })) };
});
const lambdaSend = jest.fn().mockResolvedValue({});
jest.mock('@aws-sdk/client-lambda', () => {
  const actual = jest.requireActual('@aws-sdk/client-lambda');
  return { ...actual, LambdaClient: jest.fn().mockImplementation(() => ({ send: (c: unknown) => lambdaSend(c) })) };
});
process.env.PHOTO_HASH_TABLE_NAME = 'hashes-test';
process.env.PHOTOS_BUCKET = 'bucket-test';
process.env.CLASSIFY_FUNCTION_NAME = 'classify-test';
import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { GetCommand, PutCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { GetObjectCommand, DeleteObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { AlertaNinoStack } from '../lib/alertanino-stack';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { handler: update, parseEdit } = require('../lambda/handlers/updateReport') as typeof import('../lambda/handlers/updateReport');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { handler: create } = require('../lambda/handlers/createReport') as typeof import('../lambda/handlers/createReport');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { classificationUpdate } = require('../lambda/handlers/classifyReport') as typeof import('../lambda/handlers/classifyReport');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const jpeg = require('jpeg-js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const piexif = require('piexifjs');

const claims = (groups: string[] | null) => (groups === null ? {} : { requestContext: { authorizer: { jwt: { claims: { sub: 's1', 'cognito:username': '9f3c-uuid-interno', email: 'ana@muni.pe', ...(groups.length ? { 'cognito:groups': `[${groups.join(' ')}]` } : {}) } } } } });
const STAFF = ['trama-autoridad'], ADMIN = ['trama-admin'], CITIZEN: string[] = [];
const patch = async (groups: string[] | null, body: unknown, id = 'r1') => {
  const r = (await update({ ...claims(groups), pathParameters: { id }, body: JSON.stringify(body) } as never)) as { statusCode: number; body: string };
  return { status: r.statusCode, body: JSON.parse(r.body) };
};
const post = async (groups: string[] | null, body: unknown) => {
  const r = (await create({ ...claims(groups), routeKey: 'POST /authority/reports', body: JSON.stringify(body) } as never)) as { statusCode: number; body: string };
  return { status: r.statusCode, body: JSON.parse(r.body) };
};
const CURRENT = { reportId: 'r1', createdAt: 'c1', updatedAt: 'u0', status: 'classified', type: 'inundacion', urgency: 3, description: 'agua en la vía', authorId: 'cuenta-x' };
const sentOf = <T>(cls: new (...a: never[]) => T) => ddbSend.mock.calls.map(c => c[0]).filter(c => c instanceof cls) as (T & { input: Record<string, unknown> })[];

beforeEach(() => {
  ddbSend.mockReset().mockImplementation(async (c: unknown) => {
    if (c instanceof GetCommand) return { Item: { ...CURRENT } };
    if (c instanceof UpdateCommand) {
      const v = c.input.ExpressionAttributeValues as Record<string, unknown>;
      const n = (c.input.ExpressionAttributeNames ?? {}) as Record<string, string>;
      const out: Record<string, unknown> = { ...CURRENT, updatedAt: v[':u'], history: v[':h'], manualFields: v[':m'] };
      for (const [k, f] of Object.entries(n)) out[f] = v[k.replace('#', ':')];
      return { Attributes: out };
    }
    return {};
  });
  s3Send.mockReset().mockResolvedValue({});
  lambdaSend.mockClear();
});

describe('PATCH /reports/{id}: permisos (backend)', () => {
  it('sin sesión 401, ciudadano 403; autoridad y admin pueden', async () => {
    expect((await patch(null, { createdAt: 'c1', status: 'attended' })).status).toBe(401);
    expect((await patch(CITIZEN, { createdAt: 'c1', status: 'attended' })).status).toBe(403);
    expect(sentOf(UpdateCommand)).toHaveLength(0);
    expect((await patch(STAFF, { createdAt: 'c1', status: 'attended' })).status).toBe(200);
    expect((await patch(ADMIN, { createdAt: 'c1', status: 'attended' })).status).toBe(200);
  });
});

describe('editar un reporte', () => {
  it('valida cada campo', () => {
    expect(() => parseEdit({ status: 'borrado' }, CURRENT)).toThrow(/status/);
    expect(() => parseEdit({ type: 'tsunami' }, CURRENT)).toThrow(/type/);
    expect(() => parseEdit({ urgency: 7 }, CURRENT)).toThrow(/urgency/);
    expect(() => parseEdit({ urgency: 2.5 }, CURRENT)).toThrow(/urgency/);
    expect(() => parseEdit({ description: '' }, CURRENT)).toThrow(/description/);
    expect(parseEdit({ status: 'discarded', urgency: 3 }, CURRENT)).toEqual({ status: 'discarded' });
  });
  it('guarda historial (quién, cuándo, antes y después) y marca los campos manuales', async () => {
    const r = await patch(STAFF, { createdAt: 'c1', type: 'corte_vial', urgency: 5, description: 'calle cerrada por lodo' });
    expect(r.status).toBe(200);
    const u = sentOf(UpdateCommand)[0].input;
    const v = u.ExpressionAttributeValues as Record<string, unknown>;
    const h = (v[':h'] as { at: string; by: string; action: string; changes: Record<string, { from: unknown; to: unknown }> }[]).at(-1)!;
    expect(h.by).toBe('ana@muni.pe');
    expect(h.action).toBe('edit');
    expect(h.changes).toEqual({ type: { from: 'inundacion', to: 'corte_vial' }, urgency: { from: 3, to: 5 }, description: { from: 'agua en la vía', to: 'calle cerrada por lodo' } });
    expect(new Date(h.at).toString()).not.toBe('Invalid Date');
    expect(v[':m']).toEqual(['type', 'urgency', 'description']);
    expect(u.ConditionExpression).toMatch(/updatedAt = :prev/);
    expect(JSON.stringify(r.body)).not.toContain('cuenta-x');
  });
  it('«Descartado» cambia el estado sin borrar el reporte', async () => {
    const r = await patch(STAFF, { createdAt: 'c1', status: 'discarded' });
    expect(r.body.status).toBe('discarded');
    expect(ddbSend.mock.calls.some(c => c[0].constructor.name === 'DeleteCommand')).toBe(false);
  });
  it('409 si otra persona lo cambió (expectedUpdatedAt distinto)', async () => {
    expect((await patch(STAFF, { createdAt: 'c1', status: 'attended', expectedUpdatedAt: 'otra' })).status).toBe(409);
    expect(sentOf(UpdateCommand)).toHaveLength(0);
  });
  it('404 si no existe; 400 sin campos o sin createdAt', async () => {
    ddbSend.mockImplementationOnce(async () => ({}));
    expect((await patch(STAFF, { createdAt: 'c1', status: 'attended' })).status).toBe(404);
    expect((await patch(STAFF, { createdAt: 'c1' })).status).toBe(400);
    expect((await patch(STAFF, { status: 'attended' })).status).toBe(400);
  });
  it('sin cambios reales no escribe', async () => {
    expect((await patch(STAFF, { createdAt: 'c1', status: 'classified', urgency: 3 })).status).toBe(200);
    expect(sentOf(UpdateCommand)).toHaveLength(0);
  });
});

describe('la clasificación automática no pisa lo editado a mano', () => {
  const c = { type: 'otro' as const, urgency: 2, summary: 'x' };
  it('sin edición: escribe tipo, urgencia y pasa de new a classified', () => {
    const u = classificationUpdate({ status: 'new', updatedAt: 'u0' }, c, 'rules', 'now')!;
    expect(u.UpdateExpression).toMatch(/#t = :t/);
    expect(u.UpdateExpression).toMatch(/urgency = :u/);
    expect(u.UpdateExpression).toMatch(/#s = :s/);
    expect(u.ConditionExpression).toBe('updatedAt = :prev');
  });
  it('con tipo y urgencia editados no los toca; no reabre un reporte atendido o descartado', () => {
    const u = classificationUpdate({ status: 'new', manualFields: ['type'], updatedAt: 'u0' }, c, 'rules', 'now')!;
    expect(u.UpdateExpression).not.toMatch(/#t = :t/);
    expect(u.UpdateExpression).toMatch(/urgency = :u/);
    const v = classificationUpdate({ status: 'discarded', manualFields: ['urgency'], updatedAt: 'u0' }, c, 'rules', 'now')!;
    expect(v.UpdateExpression).not.toMatch(/#s = :s/);
    expect(classificationUpdate({ status: 'attended', manualFields: ['type', 'urgency'], updatedAt: 'u0' }, c, 'rules', 'now')).toBeNull();
  });
});

describe('POST /authority/reports: crear reporte desde el panel', () => {
  const body = { type: 'persona_en_riesgo', urgency: 5, description: 'familia en techo', latitude: -6.7714, longitude: -79.8409 };
  it('sin sesión 401, ciudadano 403 (validado en el backend)', async () => {
    expect((await post(null, body)).status).toBe(401);
    expect((await post(CITIZEN, body)).status).toBe(403);
    expect(sentOf(PutCommand)).toHaveLength(0);
  });
  it('exige tipo y urgencia válidos', async () => {
    expect((await post(STAFF, { ...body, type: 'x' })).status).toBe(400);
    expect((await post(STAFF, { ...body, urgency: 0 })).status).toBe(400);
  });
  it('crea por atender, con tipo y urgencia manuales, historial y zona, sin clasificación automática', async () => {
    const r = await post(ADMIN, body);
    expect(r.status).toBe(201);
    expect(r.body.status).toBe('classified');
    const item = sentOf(PutCommand).find(p => p.input.TableName === 'reports-test')!.input.Item as Record<string, unknown>;
    expect(item).toMatchObject({ type: 'persona_en_riesgo', urgency: 5, status: 'classified', classifiedBy: 'manual', source: 'autoridad', createdBy: 'ana@muni.pe', zoneDistrito: 'Chiclayo' });
    expect(item.manualFields).toEqual(['type', 'urgency', 'description']);
    expect((item.history as { action: string }[])[0].action).toBe('create');
    expect(item).not.toHaveProperty('authorId');
    expect(lambdaSend).not.toHaveBeenCalled();
  });
  it('una foto que la revisión rechaza se conserva (copia sin metadatos) para que la autoridad la vea', async () => {
    const base = Buffer.from(jpeg.encode({ data: Buffer.alloc(16 * 16 * 4, 90), width: 16, height: 16 }, 80).data);
    const exif = piexif.dump({ '0th': {}, Exif: { [piexif.ExifIFD.DateTimeOriginal]: '2020:01:01 10:00:00' }, GPS: {} });
    const old = Buffer.from(piexif.insert(exif, base.toString('binary')), 'binary');
    s3Send.mockImplementation(async (c: unknown) => (c instanceof GetObjectCommand ? { ContentLength: old.length, Body: { transformToByteArray: async () => new Uint8Array(old) } } : {}));
    const r = await post(STAFF, { ...body, photoKey: 'photos/0b9f0c1e-1111-2222-3333-aaaabbbbcccc.jpg' });
    expect(r.status).toBe(201);
    expect(r.body.photo.status).toBe('rechazada');
    expect(s3Send.mock.calls.some(c => c[0] instanceof DeleteObjectCommand)).toBe(false);
    expect(s3Send.mock.calls.some(c => c[0] instanceof PutObjectCommand)).toBe(true);
  });
});

describe('GET /reports (público)', () => {
  it('los descartados no se publican', async () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { handler: list } = require('../lambda/handlers/listReports') as typeof import('../lambda/handlers/listReports');
    ddbSend.mockImplementationOnce(async () => ({ Items: [
      { type: 'inundacion', urgency: 3, status: 'classified', createdAt: 'a', latitude: -6.77, longitude: -79.84 },
      { type: 'otro', urgency: 1, status: 'discarded', createdAt: 'b', latitude: -6.77, longitude: -79.84 },
    ] }));
    const r = (await list({ queryStringParameters: {} } as never)) as { body: string };
    const items = JSON.parse(r.body).items as { status: string }[];
    expect(items.map(i => i.status)).toEqual(['classified']);
  });
});

describe('stack: rutas del panel', () => {
  const t = Template.fromStack(new AlertaNinoStack(new cdk.App(), 'T3'));
  const routes = Object.values(t.findResources('AWS::ApiGatewayV2::Route')).map(r => r.Properties as { RouteKey: string; AuthorizationType: string });
  it('crear, listar y editar del panel exigen JWT', () => {
    for (const k of ['POST /authority/reports', 'GET /authority/reports', 'PATCH /reports/{id}']) {
      expect([k, routes.find(r => r.RouteKey === k)?.AuthorizationType]).toEqual([k, 'JWT']);
    }
  });
});
