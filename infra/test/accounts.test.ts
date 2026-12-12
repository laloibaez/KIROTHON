/** Cuentas: perfil, eliminación de la propia cuenta, alertas de la administración, usuarios registrados y zonas de destino. */
import * as cdk from 'aws-cdk-lib';
import { Template, Match } from 'aws-cdk-lib/assertions';
import { AlertaNinoStack } from '../lib/alertanino-stack';
import {
  alertImageUploadUrl, createAlert, deleteAlert, deleteMe, getMe, listAdminAlerts, listPublicAlerts, listUsers, photoUploadUrl, sniffImage, updateMe,
} from '../lambda/accounts/useCases';
import type { AccountDeps, AlertRecord, IdentityUser, Profile } from '../lambda/accounts/model';
import { zoneMatchesTargets, zonesOverlap, isZoneCode, zoneLabel } from '../lambda/zones/zones';

const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, ...new Array(40).fill(1)]);
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(40).fill(1)]);
const EXE = Uint8Array.from([0x4d, 0x5a, ...new Array(40).fill(1)]);
const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const ADM = '99999999-9999-4999-8999-999999999999';

function fakes() {
  const profiles = new Map<string, Profile>();
  const alerts = new Map<string, AlertRecord>();
  const files = new Map<string, { bytes: Uint8Array; size: number }>();
  const calls: string[] = [];
  const users: IdentityUser[] = [
    { userId: U1, username: U1, email: 'ana@correo.pe', createdAt: '2026-12-01T10:00:00Z', status: 'CONFIRMED', enabled: true },
    { userId: U2, username: U2, email: 'luis@correo.pe', createdAt: '2026-12-05T10:00:00Z', status: 'CONFIRMED', enabled: true },
    { userId: ADM, username: ADM, email: 'admin@correo.pe', createdAt: '2026-11-01T10:00:00Z', status: 'CONFIRMED', enabled: true },
  ];
  let n = 0;
  const deps: AccountDeps = {
    profiles: {
      get: async id => profiles.get(id), put: async p => { profiles.set(p.userId, p); },
      delete: async id => { calls.push(`profile.delete ${id}`); profiles.delete(id); },
      batchGet: async ids => ids.map(i => profiles.get(i)).filter((p): p is Profile => !!p),
    },
    alerts: {
      put: async a => { alerts.set(a.alertId, a); }, get: async id => alerts.get(id), delete: async id => { alerts.delete(id); },
      list: async () => [...alerts.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    },
    files: {
      head: async k => { const f = files.get(k); return f ? { size: f.size, contentType: 'image/jpeg' } : undefined; },
      readStart: async k => files.get(k)!.bytes,
      presignPut: async (k, t) => `https://s3.test/${k}?type=${t}`, presignGet: async k => `https://s3.test/get/${k}`,
      remove: async k => { calls.push(`file.remove ${k}`); files.delete(k); },
      removePrefix: async p => { calls.push(`file.removePrefix ${p}`); let c = 0; for (const k of [...files.keys()]) if (k.startsWith(p)) { files.delete(k); c++; } return c; },
    },
    identity: {
      email: async u => users.find(x => x.username === u)?.email ?? '', deleteUser: async u => { calls.push(`identity.delete ${u}`); },
      listUsers: async () => users,
      membersOf: async (g: string) => new Set(g === 'trama-admin' ? [ADM] : []),
    },
    anonymizer: {
      reports: async id => { calls.push(`anon.reports ${id}`); return 3; }, requests: async id => { calls.push(`anon.requests ${id}`); return 0; },
      connections: async id => { calls.push(`anon.connections ${id}`); return 1; },
    },
    now: () => new Date('2026-12-12T12:00:00Z'), newId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
  };
  return { deps, profiles, alerts, files, calls };
}

const ev = (sub: string | null, body?: unknown, extra: Record<string, unknown> = {}, groups: string[] = []) => ({
  requestContext: sub ? { authorizer: { jwt: { claims: { sub, username: sub, ...(groups.length ? { 'cognito:groups': `[${groups.join(' ')}]` } : {}) } } } } : {},
  body: body === undefined ? undefined : JSON.stringify(body), ...extra,
}) as never;
const admin = (body?: unknown, extra: Record<string, unknown> = {}) => ev(ADM, body, extra, ['trama-admin']);
const fails = async (p: Promise<unknown>, status: number, msg?: RegExp) => {
  await expect(p).rejects.toMatchObject({ status, ...(msg ? { message: expect.stringMatching(msg) } : {}) });
};

describe('zonas de destino', () => {
  it('códigos válidos: país, departamento, provincia y distrito', () => {
    expect([isZoneCode('00'), isZoneCode('14'), isZoneCode('1401'), isZoneCode('140101'), isZoneCode('99'), isZoneCode('14010'), isZoneCode(5)]).toEqual([true, true, true, true, false, false, false]);
    expect(zoneLabel('140101')).toBe('Chiclayo, Chiclayo');
    expect(zoneLabel('14')).toBe('Lambayeque');
  });
  it('una alerta llega a quien está dentro de la zona o la contiene', () => {
    expect(zonesOverlap('140101', '14')).toBe(true);
    expect(zonesOverlap('14', '140101')).toBe(true);
    expect(zonesOverlap('140101', '140102')).toBe(false);
    expect(zoneMatchesTargets('140101', ['140105'])).toBe(false);
    expect(zoneMatchesTargets('140101', ['1401'])).toBe(true);
    expect(zoneMatchesTargets(undefined, ['14'])).toBe(false);
    expect(zoneMatchesTargets(undefined, ['00'])).toBe(true);
    expect(zoneMatchesTargets('150101', ['14', '00'])).toBe(true);
  });
});

describe('imágenes', () => {
  it('formato real por los primeros bytes', () => {
    expect([sniffImage(JPEG), sniffImage(PNG), sniffImage(EXE)]).toEqual(['jpg', 'png', null]);
  });
});

describe('perfil propio', () => {
  it('sin sesión: 401', async () => {
    await fails(getMe(fakes().deps, ev(null)), 401);
  });
  it('GET crea el perfil con el correo de la cuenta', async () => {
    const f = fakes();
    const r = await getMe(f.deps, ev(U1));
    expect(r.body).toMatchObject({ userId: U1, email: 'ana@correo.pe', displayName: null, zoneUbigeo: null, photoUrl: null, isAdmin: false });
    expect(f.profiles.get(U1)).toBeDefined();
  });
  it('PUT guarda nombre y zona; rechaza nombre corto, zona inventada y «todo el Perú»', async () => {
    const f = fakes();
    const r = await updateMe(f.deps, ev(U1, { displayName: '  Ana   Pérez ', zoneUbigeo: '140101' }));
    expect(r.body).toMatchObject({ displayName: 'Ana Pérez', zoneUbigeo: '140101', zoneLabel: 'Chiclayo, Chiclayo' });
    await fails(updateMe(f.deps, ev(U1, { displayName: 'A' })), 400);
    await fails(updateMe(f.deps, ev(U1, { zoneUbigeo: '999999' })), 400);
    await fails(updateMe(f.deps, ev(U1, { zoneUbigeo: '00' })), 400);
    const cleared = await updateMe(f.deps, ev(U1, { zoneUbigeo: null }));
    expect(cleared.body).toMatchObject({ zoneUbigeo: null });
  });
  it('foto: pide URL solo para JPG, PNG o WebP y dentro de 2 MB', async () => {
    const f = fakes();
    const ok = await photoUploadUrl(f.deps, ev(U1, { contentType: 'image/png', size: 1000 }));
    expect((ok.body as { photoKey: string }).photoKey).toMatch(new RegExp(`^avatars/${U1}/[0-9a-f-]{36}\\.png$`));
    await fails(photoUploadUrl(f.deps, ev(U1, { contentType: 'application/pdf' })), 400, /Formato no permitido/);
    await fails(photoUploadUrl(f.deps, ev(U1, { contentType: 'image/gif' })), 400);
    await fails(photoUploadUrl(f.deps, ev(U1, { contentType: 'image/jpeg', size: 3 * 1024 * 1024 })), 400, /máximo/);
  });
  it('foto: confirma solo la propia, revisa tamaño y formato real y borra la anterior', async () => {
    const f = fakes();
    const mine = `avatars/${U1}/00000000-0000-4000-8000-000000000001.jpg`;
    const old = `avatars/${U1}/00000000-0000-4000-8000-000000000002.png`;
    f.files.set(old, { bytes: PNG, size: 500 });
    f.profiles.set(U1, { userId: U1, email: 'ana@correo.pe', photoKey: old, createdAt: 'x', updatedAt: 'x' });
    f.files.set(mine, { bytes: JPEG, size: 500 });
    const r = await updateMe(f.deps, ev(U1, { photoKey: mine }));
    expect((r.body as { photoUrl: string }).photoUrl).toContain(mine);
    expect(f.files.has(old)).toBe(false);
    // de otra persona
    await fails(updateMe(f.deps, ev(U1, { photoKey: `avatars/${U2}/00000000-0000-4000-8000-000000000003.jpg` })), 400);
    // demasiado grande: se borra
    const big = `avatars/${U1}/00000000-0000-4000-8000-000000000004.jpg`;
    f.files.set(big, { bytes: JPEG, size: 3 * 1024 * 1024 });
    await fails(updateMe(f.deps, ev(U1, { photoKey: big })), 400, /máximo/);
    expect(f.files.has(big)).toBe(false);
    // dice ser .jpg pero es otro formato: se borra
    const fake = `avatars/${U1}/00000000-0000-4000-8000-000000000005.jpg`;
    f.files.set(fake, { bytes: EXE, size: 500 });
    await fails(updateMe(f.deps, ev(U1, { photoKey: fake })), 400, /Formato/);
    expect(f.files.has(fake)).toBe(false);
  });
});

describe('eliminar la propia cuenta', () => {
  it('exige escribir CONFIRMAR', async () => {
    const f = fakes();
    await fails(deleteMe(f.deps, ev(U1, { confirm: 'confirmar' })), 400, /CONFIRMAR/);
    await fails(deleteMe(f.deps, ev(U1, {})), 400);
    await fails(deleteMe(f.deps, ev(null, { confirm: 'CONFIRMAR' })), 401);
    expect(f.calls).toEqual([]);
  });
  it('borra solo la cuenta del token: reportes sin autor, foto, perfil y cuenta', async () => {
    const f = fakes();
    f.profiles.set(U1, { userId: U1, email: 'ana@correo.pe', photoKey: `avatars/${U1}/a.jpg`, createdAt: 'x', updatedAt: 'x' });
    f.profiles.set(U2, { userId: U2, email: 'luis@correo.pe', createdAt: 'x', updatedAt: 'x' });
    f.files.set(`avatars/${U1}/a.jpg`, { bytes: JPEG, size: 100 });
    f.files.set(`avatars/${U2}/b.jpg`, { bytes: JPEG, size: 100 });
    // El cuerpo intenta apuntar a otra persona: se ignora; manda el token.
    const r = await deleteMe(f.deps, ev(U1, { confirm: 'CONFIRMAR', userId: U2, username: U2 }));
    expect(r.body).toEqual({ deleted: true, reportsKeptWithoutAuthor: 3 });
    expect(f.calls).toEqual([
      `anon.reports ${U1}`, `anon.requests ${U1}`, `anon.connections ${U1}`,
      `file.removePrefix avatars/${U1}/`, `profile.delete ${U1}`, `identity.delete ${U1}`,
    ]);
    expect(f.profiles.has(U1)).toBe(false);
    expect(f.profiles.has(U2)).toBe(true);
    expect(f.files.has(`avatars/${U1}/a.jpg`)).toBe(false);
    expect(f.files.has(`avatars/${U2}/b.jpg`)).toBe(true);
  });
});

describe('alertas de la administración', () => {
  const body = { title: 'Lluvia fuerte', message: 'Evite cruzar acequias esta noche.', level: 'high', zones: ['140101', '140105'] };
  it('solo el grupo trama-admin: ciudadanos y autoridades reciben 403, sin sesión 401', async () => {
    const f = fakes();
    await fails(createAlert(f.deps, ev(U1, body)), 403);
    await fails(createAlert(f.deps, ev(U1, body, {}, ['trama-autoridad'])), 403);
    await fails(createAlert(f.deps, ev(null, body)), 401);
    await fails(listAdminAlerts(f.deps, ev(U1)), 403);
    await fails(alertImageUploadUrl(f.deps, ev(U1, { contentType: 'image/png' })), 403);
    await fails(deleteAlert(f.deps, ev(U1, undefined, { pathParameters: { id: U1 } })), 403);
    expect(f.alerts.size).toBe(0);
  });
  it('valida título, mensaje, nivel y zonas', async () => {
    const f = fakes();
    await fails(createAlert(f.deps, admin({ ...body, title: 'ab' })), 400);
    await fails(createAlert(f.deps, admin({ ...body, message: '' })), 400);
    await fails(createAlert(f.deps, admin({ ...body, level: 'rojo' })), 400);
    await fails(createAlert(f.deps, admin({ ...body, zones: [] })), 400);
    await fails(createAlert(f.deps, admin({ ...body, zones: ['1234'] })), 400);
  });
  it('crea, no publica quién la envió y «todo el Perú» sustituye al resto', async () => {
    const f = fakes();
    const r = await createAlert(f.deps, admin({ ...body, zones: ['140101', '00'] }));
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ title: 'Lluvia fuerte', level: 'high', zones: ['00'], zoneLabels: ['Todo el Perú'], source: 'Autoridades' });
    expect(JSON.stringify(r.body)).not.toContain(ADM);
    expect([...f.alerts.values()][0].createdBy).toBe(ADM);
  });
  it('imagen: solo de la carpeta alerts/, con formato real y hasta 3 MB', async () => {
    const f = fakes();
    const up = await alertImageUploadUrl(f.deps, admin({ contentType: 'image/jpeg' }));
    const key = (up.body as { imageKey: string }).imageKey;
    expect(key).toMatch(/^alerts\/[0-9a-f-]{36}\.jpg$/);
    f.files.set(key, { bytes: JPEG, size: 1000 });
    const r = await createAlert(f.deps, admin({ ...body, imageKey: key }));
    expect((r.body as { imageUrl: string }).imageUrl).toContain(key);
    await fails(createAlert(f.deps, admin({ ...body, imageKey: `avatars/${U1}/x.jpg` })), 400);
    const exe = 'alerts/00000000-0000-4000-8000-0000000000aa.jpg';
    f.files.set(exe, { bytes: EXE, size: 100 });
    await fails(createAlert(f.deps, admin({ ...body, imageKey: exe })), 400, /Formato/);
    expect(f.files.has(exe)).toBe(false);
    await fails(alertImageUploadUrl(f.deps, admin({ contentType: 'text/html' })), 400);
  });
  it('la lista pública filtra por zona (incluye provincia, departamento y todo el Perú)', async () => {
    const f = fakes();
    await createAlert(f.deps, admin({ ...body, title: 'Solo JLO', zones: ['140105'] }));
    await createAlert(f.deps, admin({ ...body, title: 'Todo Lambayeque', zones: ['14'] }));
    await createAlert(f.deps, admin({ ...body, title: 'Nacional', zones: ['00'] }));
    await createAlert(f.deps, admin({ ...body, title: 'Lima', zones: ['150101'] }));
    const titles = async (zone?: string) => ((await listPublicAlerts(f.deps, ev(null, undefined, { queryStringParameters: zone ? { zone } : {} }))).body as { items: { title: string }[] }).items.map(i => i.title).sort();
    expect(await titles()).toEqual(['Lima', 'Nacional', 'Solo JLO', 'Todo Lambayeque']);
    expect(await titles('140105')).toEqual(['Nacional', 'Solo JLO', 'Todo Lambayeque']);
    expect(await titles('140101')).toEqual(['Nacional', 'Todo Lambayeque']);
    expect(await titles('1401')).toEqual(['Nacional', 'Solo JLO', 'Todo Lambayeque']);
    expect(await titles('150101')).toEqual(['Lima', 'Nacional']);
    await fails(listPublicAlerts(f.deps, ev(null, undefined, { queryStringParameters: { zone: 'zzz' } })), 400);
  });
  it('borrar: solo admin, borra también la imagen y 404 si no existe', async () => {
    const f = fakes();
    const key = 'alerts/00000000-0000-4000-8000-0000000000bb.png';
    f.files.set(key, { bytes: PNG, size: 100 });
    const a = (await createAlert(f.deps, admin({ ...body, imageKey: key }))).body as { alertId: string };
    await deleteAlert(f.deps, admin(undefined, { pathParameters: { id: a.alertId } }));
    expect(f.alerts.size).toBe(0);
    expect(f.files.has(key)).toBe(false);
    await fails(deleteAlert(f.deps, admin(undefined, { pathParameters: { id: a.alertId } })), 404);
    await fails(deleteAlert(f.deps, admin(undefined, { pathParameters: { id: 'no-es-un-id' } })), 400);
  });
});

describe('usuarios registrados', () => {
  const q = (qs: Record<string, string> = {}) => admin(undefined, { queryStringParameters: qs });
  it('solo trama-admin', async () => {
    const f = fakes();
    await fails(listUsers(f.deps, ev(U1, undefined, { queryStringParameters: {} })), 403);
    await fails(listUsers(f.deps, ev(U1, undefined, { queryStringParameters: {} }, ['trama-autoridad'])), 403);
    await fails(listUsers(f.deps, ev(null)), 401);
  });
  it('total, lista (más recientes primero), búsqueda y filtro por zona', async () => {
    const f = fakes();
    f.profiles.set(U1, { userId: U1, email: 'ana@correo.pe', displayName: 'Ana Pérez', zoneUbigeo: '140101', createdAt: 'x', updatedAt: 'x' });
    f.profiles.set(U2, { userId: U2, email: 'luis@correo.pe', displayName: 'Luis', zoneUbigeo: '150101', createdAt: 'x', updatedAt: 'x' });
    const all = (await listUsers(f.deps, q())).body as { total: number; matched: number; items: { email: string; zoneLabel: string | null }[] };
    expect(all.total).toBe(3);
    expect(all.items.map(i => i.email)).toEqual(['luis@correo.pe', 'ana@correo.pe', 'admin@correo.pe']);
    expect(all.items[1].zoneLabel).toBe('Chiclayo, Chiclayo');
    const byName = (await listUsers(f.deps, q({ q: 'perez' }))).body as { matched: number; items: { email: string }[] };
    expect([byName.matched, byName.items[0].email]).toEqual([1, 'ana@correo.pe']);
    const byZone = (await listUsers(f.deps, q({ zone: '14' }))).body as { matched: number; total: number };
    expect([byZone.matched, byZone.total]).toEqual([1, 3]);
    const page = (await listUsers(f.deps, q({ limit: '1', offset: '1' }))).body as { items: { email: string }[] };
    expect(page.items.map(i => i.email)).toEqual(['ana@correo.pe']);
    await fails(listUsers(f.deps, q({ zone: 'xx' })), 400);
  });
  it('rol desde los grupos de Cognito, conteo por rol y filtro por rol', async () => {
    const f = fakes();
    const all = (await listUsers(f.deps, q())).body as { byRole: Record<string, number>; items: { email: string; role: string }[] };
    expect(all.byRole).toEqual({ admin: 1, autoridad: 0, ciudadano: 2 });
    expect(all.items.find(i => i.email === 'admin@correo.pe')!.role).toBe('admin');
    const admins = (await listUsers(f.deps, q({ role: 'admin' }))).body as { matched: number };
    expect(admins.matched).toBe(1);
    await fails(listUsers(f.deps, q({ role: 'jefe' })), 400);
  });
  it('no devuelve claves de S3 ni datos que no se piden', async () => {
    const f = fakes();
    f.profiles.set(U1, { userId: U1, email: 'ana@correo.pe', photoKey: `avatars/${U1}/a.jpg`, createdAt: 'x', updatedAt: 'x' });
    const s = JSON.stringify((await listUsers(f.deps, q())).body);
    expect(s).not.toMatch(/avatars|photoKey/);
  });
});

describe('anonimizador (DynamoDB)', () => {
  /** Palabras reservadas de DynamoDB que usamos como atributos: deben ir siempre por ExpressionAttributeNames. */
  const RESERVED = /(^|[^#:\w])(sub|role|status|type|name|zone|owner)\s*(=|<|>)/i;
  it('quita authorId, ownerSub y las conexiones de esa cuenta con expresiones válidas', async () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { DynamoAnonymizer } = require('../lambda/accounts/aws') as typeof import('../lambda/accounts/aws');
    const sent: { name: string; input: Record<string, unknown> }[] = [];
    const doc = {
      send: async (c: { constructor: { name: string }; input: Record<string, unknown> }) => {
        sent.push({ name: c.constructor.name, input: c.input });
        if (c.constructor.name === 'QueryCommand') return { Items: [{ reportId: 'r1', createdAt: 'c1', requestId: 'q1' }] };
        if (c.constructor.name === 'ScanCommand') return { Items: [{ connectionId: 'x=' }] };
        return {};
      },
    };
    const an = new DynamoAnonymizer(doc as never, { reports: 'rep', requests: 'req', connections: 'con' });
    expect(await an.reports(U1)).toBe(1);
    expect(await an.requests(U1)).toBe(1);
    expect(await an.connections(U1)).toBe(1);
    const q = sent.filter(s => s.name === 'QueryCommand');
    expect(q.map(s => s.input.IndexName)).toEqual(['author-createdAt-index', 'owner-createdAt-index']);
    expect(sent.find(s => s.name === 'UpdateCommand' && s.input.TableName === 'rep')!.input).toMatchObject({ UpdateExpression: 'REMOVE authorId' });
    expect(sent.find(s => s.name === 'UpdateCommand' && s.input.TableName === 'req')!.input.UpdateExpression).toBe('REMOVE ownerSub SET ownerName = :n');
    const scan = sent.find(s => s.name === 'ScanCommand')!.input;
    expect(scan.FilterExpression).toBe('#sub = :a');
    expect(scan.ExpressionAttributeNames).toEqual({ '#sub': 'sub' });
    for (const s of sent) for (const k of ['FilterExpression', 'KeyConditionExpression', 'UpdateExpression', 'ProjectionExpression'] as const) {
      const expr = s.input[k];
      if (typeof expr === 'string' && k !== 'UpdateExpression') expect(expr).not.toMatch(RESERVED);
    }
  });
});

describe('stack: cuentas', () => {
  const t = Template.fromStack(new AlertaNinoStack(new cdk.App(), 'T2'));
  const routes = Object.values(t.findResources('AWS::ApiGatewayV2::Route')).map(r => r.Properties as { RouteKey: string; AuthorizationType: string });
  const auth = (k: string) => routes.find(r => r.RouteKey === k)?.AuthorizationType;
  it('perfil, administración y reporte con sesión exigen JWT; las alertas públicas no', () => {
    for (const k of ['GET /api/me', 'PUT /api/me', 'DELETE /api/me', 'POST /api/me/photo-upload', 'POST /api/reports',
      'GET /api/admin/alerts', 'POST /api/admin/alerts', 'DELETE /api/admin/alerts/{id}', 'POST /api/admin/alerts/upload-url', 'GET /api/admin/users']) {
      expect([k, auth(k)]).toEqual([k, 'JWT']);
    }
    expect(auth('GET /api/alerts')).toBe('NONE');
    expect(auth('POST /reports')).toBe('NONE');
  });
  it('la tabla de reportes tiene índice por autor (solo claves) y las tablas nuevas conservan los datos', () => {
    t.hasResourceProperties('AWS::DynamoDB::Table', {
      TableName: 'alertanino-reports',
      GlobalSecondaryIndexes: Match.arrayWith([Match.objectLike({ IndexName: 'author-createdAt-index', Projection: { ProjectionType: 'KEYS_ONLY' } })]),
    });
    for (const name of ['trama-profiles', 'trama-alerts']) {
      const tbl = Object.values(t.findResources('AWS::DynamoDB::Table', { Properties: { TableName: name } }))[0];
      expect(tbl.DeletionPolicy).toBe('Retain');
    }
  });
  it('solo la Lambda de usuarios puede listar cuentas y solo la de perfil puede borrarlas', () => {
    const pol = JSON.stringify(t.findResources('AWS::IAM::Policy'));
    expect((pol.match(/cognito-idp:ListUsers"/g) ?? []).length).toBe(1);
    expect((pol.match(/cognito-idp:ListUsersInGroup"/g) ?? []).length).toBe(1);
    expect((pol.match(/cognito-idp:AdminDeleteUser/g) ?? []).length).toBe(1);
  });
});
