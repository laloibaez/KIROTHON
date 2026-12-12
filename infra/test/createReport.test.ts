/** createReport: no escribe claves de índice en null y descarta solo la foto rechazada. */
// eslint-disable-next-line @typescript-eslint/no-var-requires
const jpeg = require('jpeg-js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const piexif = require('piexifjs');

const ddbSend = jest.fn();
const s3Send = jest.fn();
jest.mock('../lambda/utils/dynamo', () => ({ ddb: { send: (c: unknown) => ddbSend(c) }, TABLE_NAME: 'reports-test' }));
jest.mock('@aws-sdk/client-s3', () => {
  const actual = jest.requireActual('@aws-sdk/client-s3');
  return { ...actual, S3Client: jest.fn().mockImplementation(() => ({ send: (c: unknown) => s3Send(c) })) };
});
jest.mock('@aws-sdk/client-lambda', () => {
  const actual = jest.requireActual('@aws-sdk/client-lambda');
  return { ...actual, LambdaClient: jest.fn().mockImplementation(() => ({ send: jest.fn().mockResolvedValue({}) })) };
});

process.env.PHOTO_HASH_TABLE_NAME = 'hashes-test';
process.env.PHOTOS_BUCKET = 'bucket-test';

import { PutCommand } from '@aws-sdk/lib-dynamodb';
import { GetObjectCommand, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
// require (no import) para que lea las variables de entorno definidas arriba
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { handler } = require('../lambda/handlers/createReport') as typeof import('../lambda/handlers/createReport');

const KEY = 'photos/0b9f0c1e-1111-2222-3333-aaaabbbbcccc.jpg';
const ev = (body: unknown) => ({ body: JSON.stringify(body) }) as never;
const run = async (b: unknown) => { const r = (await handler(ev(b))) as { statusCode: number; body: string }; return { status: r.statusCode, body: JSON.parse(r.body) }; };

function jpg(taken?: string) {
  const base = Buffer.from(jpeg.encode({ data: Buffer.alloc(16 * 16 * 4, 90), width: 16, height: 16 }, 80).data);
  if (!taken) return base;
  const bytes = piexif.dump({ '0th': {}, Exif: { [piexif.ExifIFD.DateTimeOriginal]: taken }, GPS: {} });
  return Buffer.from(piexif.insert(bytes, base.toString('binary')), 'binary');
}
const objectWith = (b: Buffer) => ({ ContentLength: b.length, Body: { transformToByteArray: async () => new Uint8Array(b) } });
const reportPut = () => ddbSend.mock.calls.map(c => c[0]).find(c => c instanceof PutCommand && c.input.TableName === 'reports-test');

beforeEach(() => { ddbSend.mockReset().mockResolvedValue({}); s3Send.mockReset().mockResolvedValue({}); });

describe('POST /reports', () => {
  it('sin foto: no escribe urgency/type/summary en null (causa del 500)', async () => {
    const r = await run({ description: '[Calle inundada] agua en la vía', latitude: -6.77, longitude: -79.84 });
    expect(r.status).toBe(201);
    const item = reportPut()!.input.Item as Record<string, unknown>;
    for (const k of ['urgency', 'type', 'summary', 'photoKey']) expect(item).not.toHaveProperty(k);
    expect(Object.values(item).some(v => v === null)).toBe(false);
    expect(r.body.photo).toBeNull();
  });

  it('guarda la zona (distrito) según las coordenadas y la devuelve; fuera del Perú queda «sin zona»', async () => {
    const r = await run({ description: 'agua', latitude: -6.7714, longitude: -79.8409 });
    expect(r.body.zone).toEqual({ distrito: 'Chiclayo', provincia: 'Chiclayo', departamento: 'Lambayeque' });
    expect(reportPut()!.input.Item).toMatchObject({ zoneUbigeo: '140101', zoneDistrito: 'Chiclayo', zoneStatus: 'estimada' });
    ddbSend.mockClear();
    const off = await run({ description: 'agua', latitude: -6.83, longitude: -79.943 });
    expect(off.status).toBe(201);
    expect(off.body.zone).toBeNull();
    expect(reportPut()!.input.Item).toMatchObject({ zoneStatus: 'sin_zona' });
    expect(reportPut()!.input.Item).not.toHaveProperty('zoneUbigeo');
  });
  it('sin sesión no guarda autor; con sesión (ruta JWT) guarda authorId, que no vuelve en la respuesta', async () => {
    await run({ description: 'agua', latitude: -6.77, longitude: -79.84 });
    expect(reportPut()!.input.Item).not.toHaveProperty('authorId');
    ddbSend.mockClear();
    const withSession = { body: JSON.stringify({ description: 'agua', latitude: -6.77, longitude: -79.84 }), requestContext: { authorizer: { jwt: { claims: { sub: 'cuenta-1', username: 'cuenta-1' } } } } } as never;
    const r = (await handler(withSession)) as { statusCode: number; body: string };
    expect(r.statusCode).toBe(201);
    expect(reportPut()!.input.Item).toMatchObject({ authorId: 'cuenta-1' });
    expect(r.body).not.toContain('cuenta-1');
  });
  it('foto vieja: el reporte se guarda SIN la foto y el original se borra', async () => {
    const b = jpg('2020:01:01 10:00:00');
    s3Send.mockImplementation(async (c: unknown) => (c instanceof GetObjectCommand ? objectWith(b) : {}));
    const r = await run({ description: 'x', latitude: -6.77, longitude: -79.84, photoKey: KEY });
    expect(r.status).toBe(201);
    expect(r.body.photo.status).toBe('rechazada');
    const item = reportPut()!.input.Item as Record<string, unknown>;
    expect(item).not.toHaveProperty('photoKey');
    expect(item).not.toHaveProperty('publicPhotoKey');
    expect(s3Send.mock.calls.some(c => c[0] instanceof DeleteObjectCommand)).toBe(true);
    expect(s3Send.mock.calls.some(c => c[0] instanceof PutObjectCommand)).toBe(false);
  });

  it('foto sin metadatos: por_verificar, con copia pública limpia en public/', async () => {
    const b = jpg();
    s3Send.mockImplementation(async (c: unknown) => (c instanceof GetObjectCommand ? objectWith(b) : {}));
    const r = await run({ description: 'x', latitude: -6.77, longitude: -79.84, photoKey: KEY });
    expect(r.body.photo.status).toBe('por_verificar');
    const put = s3Send.mock.calls.map(c => c[0]).find(c => c instanceof PutObjectCommand)!;
    expect(put.input.Key).toMatch(/^public\/.+\.jpg$/);
    const item = reportPut()!.input.Item as Record<string, unknown>;
    expect(item.photoKey).toBe(KEY);
    expect((item.photoCheck as { status: string }).status).toBe('por_verificar');
  });

  it('foto repetida (hash ya registrado): sospechosa, no bloquea', async () => {
    const b = jpg();
    s3Send.mockImplementation(async (c: unknown) => (c instanceof GetObjectCommand ? objectWith(b) : {}));
    ddbSend.mockImplementation(async (c: { input: { TableName: string } }) => {
      if (c.input.TableName === 'hashes-test' && c instanceof PutCommand) throw Object.assign(new Error('dup'), { name: 'ConditionalCheckFailedException' });
      return {};
    });
    const r = await run({ description: 'x', latitude: -6.77, longitude: -79.84, photoKey: KEY });
    expect(r.status).toBe(201);
    expect(r.body.photo.status).toBe('sospechosa');
    expect(r.body.photo.reasons).toContain('foto_repetida');
  });

  it.each([
    [{ description: '', latitude: 1, longitude: 1 }, 'description'],
    [{ description: 'x', latitude: 'a', longitude: 1 }, 'latitude'],
    [{ description: 'x', latitude: 1, longitude: 1, photoKey: '../otro/secreto.jpg' }, 'photoKey'],
  ])('%j → 400', async (b, msg) => {
    const r = await run(b);
    expect(r.status).toBe(400);
    expect(r.body.error).toContain(msg);
  });

  it('JSON inválido → 400', async () => {
    const r = (await handler({ body: '{no' } as never)) as { statusCode: number };
    expect(r.statusCode).toBe(400);
  });
});

describe('POST /reports · punto de origen (A) además del lugar del incidente (B)', () => {
  it('guarda el origen redondeado a ~110 m y la precisión', async () => {
    const r = await run({ description: 'x', latitude: -6.77, longitude: -79.84, reporterLatitude: -6.80123456, reporterLongitude: -79.91987654, reporterAccuracy: 18.6 });
    expect(r.status).toBe(201);
    const item = reportPut()!.input.Item as Record<string, unknown>;
    expect(item.latitude).toBe(-6.77);
    expect(item.reporterLatitude).toBe(-6.801);
    expect(item.reporterLongitude).toBe(-79.92);
    expect(item.reporterAccuracy).toBe(19);
  });

  it('sin origen: no escribe atributos reporter*', async () => {
    const r = await run({ description: 'x', latitude: -6.77, longitude: -79.84 });
    expect(r.status).toBe(201);
    const item = reportPut()!.input.Item as Record<string, unknown>;
    for (const k of ['reporterLatitude', 'reporterLongitude', 'reporterAccuracy']) expect(item).not.toHaveProperty(k);
  });

  it('rechaza un origen incompleto o fuera de rango', async () => {
    expect((await run({ description: 'x', latitude: -6.77, longitude: -79.84, reporterLatitude: -6.8 })).status).toBe(400);
    expect((await run({ description: 'x', latitude: -6.77, longitude: -79.84, reporterLatitude: 95, reporterLongitude: -79.9 })).status).toBe(400);
  });

  it('el origen no se expone en la proyección pública', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { toPublicReport } = require('../lambda/utils/reportPublic') as typeof import('../lambda/utils/reportPublic');
    const pub = toPublicReport({ latitude: -6.77, longitude: -79.84, reporterLatitude: -6.801, reporterLongitude: -79.92, status: 'new', createdAt: 'x' });
    expect(JSON.stringify(pub)).not.toContain('reporter');
  });
});
