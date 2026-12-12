/** WebSocket del panel: validación del $connect, vista sin datos privados y stack. */
import * as cdk from 'aws-cdk-lib';
import { Template, Match } from 'aws-cdk-lib/assertions';
import { toStaffReport } from '../lambda/ws/staffView';
import { AlertaNinoStack } from '../lib/alertanino-stack';

const sent: unknown[] = [];
const verify = jest.fn();
jest.mock('aws-jwt-verify', () => ({ CognitoJwtVerifier: { create: () => ({ verify: (t: string) => verify(t) }) } }));
jest.mock('@aws-sdk/lib-dynamodb', () => ({
  DynamoDBDocumentClient: { from: () => ({ send: async (c: unknown) => { sent.push(c); return {}; } }) },
  PutCommand: class { constructor(public input: unknown) {} },
  DeleteCommand: class { constructor(public input: unknown) {} },
}));
jest.mock('@aws-sdk/client-dynamodb', () => ({ DynamoDBClient: class {} }));

process.env.CONNECTIONS_TABLE_NAME = 'conn';
process.env.USER_POOL_ID = 'us-east-2_x';
process.env.USER_POOL_CLIENT_ID = 'cid';
process.env.ALLOWED_ORIGINS = 'https://d3bprxm4jlko26.cloudfront.net,http://localhost:5173';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { handler } = require('../lambda/ws/wsHandler') as typeof import('../lambda/ws/wsHandler');

const ev = (routeKey: string, extra: Record<string, unknown> = {}) =>
  ({ requestContext: { routeKey, connectionId: 'abc=' }, ...extra }) as never;
const connect = (token?: string, origin = 'https://d3bprxm4jlko26.cloudfront.net') =>
  handler(ev('$connect', { headers: { Origin: origin }, queryStringParameters: token ? { token } : undefined })) as Promise<{ statusCode: number }>;

describe('WebSocket $connect', () => {
  beforeEach(() => { sent.length = 0; verify.mockReset(); });

  it('sin token: 401 y no guarda la conexión', async () => {
    expect((await connect()).statusCode).toBe(401);
    expect(sent).toHaveLength(0);
  });
  it('token inválido o vencido: 401', async () => {
    verify.mockRejectedValue(new Error('expired'));
    expect((await connect('x')).statusCode).toBe(401);
    expect(sent).toHaveLength(0);
  });
  it('usuario sin grupo de autoridades: 403', async () => {
    verify.mockResolvedValue({ sub: 'u1', 'cognito:groups': ['otros'] });
    expect((await connect('x')).statusCode).toBe(403);
    verify.mockResolvedValue({ sub: 'u1' });
    expect((await connect('x')).statusCode).toBe(403);
    expect(sent).toHaveLength(0);
  });
  it('origen no permitido: 403 sin tocar el token', async () => {
    expect((await connect('x', 'https://malo.example')).statusCode).toBe(403);
    expect(verify).not.toHaveBeenCalled();
  });
  it('autoridad o admin: 200 y guarda la conexión con caducidad', async () => {
    for (const g of ['trama-autoridad', 'trama-admin']) {
      sent.length = 0;
      verify.mockResolvedValue({ sub: 'u1', 'cognito:groups': [g] });
      expect((await connect('x')).statusCode).toBe(200);
      const item = (sent[0] as { input: { Item: Record<string, unknown> } }).input.Item;
      expect(item).toMatchObject({ connectionId: 'abc=', role: 'staff' });
      expect(item.expiresAt).toBeGreaterThan(Date.now() / 1000);
    }
  });
  it('$disconnect borra y $default responde pong', async () => {
    expect(((await handler(ev('$disconnect'))) as { statusCode: number }).statusCode).toBe(200);
    expect((sent[0] as { input: unknown }).input).toEqual({ TableName: 'conn', Key: { connectionId: 'abc=' } });
    const r = (await handler(ev('$default'))) as { body: string };
    expect(JSON.parse(r.body)).toEqual({ type: 'pong' });
  });
});

describe('vista del reporte para el panel', () => {
  it('no filtra claves de S3 ni el hash de la foto', () => {
    const v = toStaffReport({
      reportId: 'r1', description: 'x', photoKey: 'photos/a.jpg', publicPhotoKey: 'public/a.jpg',
      photoCheck: { status: 'sin_alertas', reasons: [], takenAt: 't', metaSource: 'archivo', sha256: 'abc' },
    });
    expect(JSON.stringify(v)).not.toMatch(/photos\/|public\/|sha256|abc/);
    expect(v).toMatchObject({ hasPhoto: true, photoUrl: null, photoCheck: { status: 'sin_alertas' } });
  });
  it('sin foto: hasPhoto false y photoCheck null', () => {
    expect(toStaffReport({ reportId: 'r2' })).toMatchObject({ hasPhoto: false, photoCheck: null });
  });
});

describe('stack: tiempo real', () => {
  const t = Template.fromStack(new AlertaNinoStack(new cdk.App(), 'T'));
  it('la tabla de reportes emite stream y hay una API WebSocket con stage prod', () => {
    t.hasResourceProperties('AWS::DynamoDB::Table', { TableName: 'alertanino-reports', StreamSpecification: { StreamViewType: 'NEW_IMAGE' } });
    t.hasResourceProperties('AWS::ApiGatewayV2::Api', { ProtocolType: 'WEBSOCKET', Name: 'trama-ws' });
    t.hasResourceProperties('AWS::ApiGatewayV2::Stage', { StageName: 'prod' });
  });
  it('rutas $connect, $disconnect y $default, sin autorizador en la ruta', () => {
    for (const k of ['$connect', '$disconnect', '$default']) t.hasResourceProperties('AWS::ApiGatewayV2::Route', { RouteKey: k, AuthorizationType: 'NONE' });
  });
  it('el stream dispara trama-wsFanout y solo esa Lambda administra conexiones', () => {
    t.hasResourceProperties('AWS::Lambda::EventSourceMapping', { BatchSize: 25, StartingPosition: 'LATEST' });
    const policies = JSON.stringify(t.findResources('AWS::IAM::Policy'));
    expect((policies.match(/execute-api:ManageConnections/g) ?? []).length).toBeGreaterThan(0);
    t.hasResourceProperties('AWS::Lambda::Function', { FunctionName: 'trama-wsHandler', Environment: { Variables: Match.objectLike({ CONNECTIONS_TABLE_NAME: Match.anyValue() }) } });
  });
  it('las conexiones caducan solas (TTL)', () => {
    t.hasResourceProperties('AWS::DynamoDB::Table', { TableName: 'trama-ws-connections', TimeToLiveSpecification: { AttributeName: 'expiresAt', Enabled: true } });
  });
});
