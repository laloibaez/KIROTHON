import { parseIgp, parseNewsRss, parseCoenListing } from '../lambda/live/sources';
import { putOverride, deleteOverride, listLive, resetLiveCache, LiveOverride } from '../lambda/live/app';
import type { APIGatewayProxyEventV2 } from 'aws-lambda';

const NOW = new Date('2026-12-11T15:00:00Z');
const ev = (groups: string | undefined, body?: unknown, id = 'usgs:abc123'): APIGatewayProxyEventV2 => ({
  body: body === undefined ? undefined : JSON.stringify(body), pathParameters: { id },
  requestContext: { authorizer: groups === undefined ? undefined : { jwt: { claims: { sub: 'u1', 'cognito:username': 'ana', 'cognito:groups': groups } } } },
} as unknown as APIGatewayProxyEventV2);
const mem = () => {
  const m = new Map<string, LiveOverride>();
  return { m, repo: { list: async () => [...m.values()], get: async (i: string) => m.get(i), put: async (o: LiveOverride) => { m.set(o.id, o); }, delete: async (i: string) => { m.delete(i); } } };
};
const clock = { now: () => NOW };
const snapshot = { kind: 'sismo', severity: 'neutral', title: 'Sismo M 4', source: 'USGS', lat: -6, lng: -79, precision: 'exacta' };

describe('lectores en vivo', () => {
  it('IGP: lee sismo reciente y descarta viejo', () => {
    const r = parseIgp([
      { codigo: 'A1', fecha_local: '2026-12-10', hora_local: '10:00:00', latitud: '-6.7', longitud: '-79.8', magnitud: '5.1', profundidad: '38', referencia: '10 km al N de Chiclayo' },
      { codigo: 'B2', fecha_local: '2026-11-01', hora_local: '10:00:00', latitud: '-6.7', longitud: '-79.8', magnitud: '5.1' },
    ], NOW);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ id: 'igp:A1', severity: 'amber', place: 'Lambayeque' });
  });
  it('prensa: ubica por nombre y marca aproximada', () => {
    const xml = '<rss><channel><item><title>Huaico bloquea vía en Piura - RPP</title><link>https://x.pe/a</link><pubDate>Fri, 11 Dec 2026 12:00:00 GMT</pubDate><source url="x">RPP</source></item><item><title>Fútbol hoy</title><link>https://x.pe/b</link></item></channel></rss>';
    const r = parseNewsRss(xml, NOW);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ title: 'Huaico bloquea vía en Piura', precision: 'aproximada', place: 'Piura' });
  });
  it('COEN: lee enlace con fecha y lugar', () => {
    const html = '<a href="https://portal.indeci.gob.pe/emergencias/reporte-preliminar-n-1222-7-12-2026-coen-indeci-1130-horas-lluvias-intensas-en-el-distrito-de-sana-lambayeque/">Lluvias intensas en el distrito de Saña, Lambayeque</a>';
    const r = parseCoenListing(html, NOW);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ kind: 'emergencia', place: 'Lambayeque' });
  });
});

describe('correcciones del administrador', () => {
  it('exige grupo admin', async () => {
    const { repo } = mem();
    await expect(putOverride({ repo, clock }, ev('citizen', { title: 'Nuevo título', snapshot }))).rejects.toMatchObject({ status: 403 });
    await expect(putOverride({ repo, clock }, ev(undefined, { title: 'Nuevo título', snapshot }))).rejects.toMatchObject({ status: 401 });
  });
  it('guarda, oculta con motivo y borra', async () => {
    const { repo, m } = mem();
    await putOverride({ repo, clock }, ev('trama-admin', { title: 'Sismo corregido', lat: -6.5, lng: -79.7, snapshot }));
    expect(m.get('usgs:abc123')).toMatchObject({ title: 'Sismo corregido', updatedBy: 'ana' });
    await expect(putOverride({ repo, clock }, ev('trama-admin', { retired: true }))).rejects.toMatchObject({ status: 400 });
    await putOverride({ repo, clock }, ev('trama-admin', { retired: true, reason: 'dato erróneo' }));
    expect(m.get('usgs:abc123')?.retired).toBe(true);
    await deleteOverride({ repo }, ev('trama-admin'));
    expect(m.size).toBe(0);
  });
  it('rechaza coordenadas inválidas y falta de snapshot', async () => {
    const { repo } = mem();
    await expect(putOverride({ repo, clock }, ev('trama-admin', { lat: 999, lng: 0, snapshot }))).rejects.toMatchObject({ status: 400 });
    await expect(putOverride({ repo, clock }, ev('trama-admin', { title: 'Sin base' }))).rejects.toMatchObject({ status: 400 });
  });
  it('lectura pública une alertas y correcciones, sin motivo interno', async () => {
    resetLiveCache();
    const { repo, m } = mem();
    m.set('x:1', { id: 'x:1', retired: true, reason: 'secreto', updatedAt: 'a', updatedBy: 'ana' });
    const r = await listLive({ repo, clock, fetchAll: async () => ({ items: [], sources: [] }) });
    expect(JSON.stringify(r.body)).not.toContain('secreto');
  });
});

import { listUsers, UsersPort } from '../lambda/live/users';
describe('usuarios registrados', () => {
  const port: UsersPort = {
    list: async () => ({ users: [{ username: 'a', email: 'a@x.pe', status: 'CONFIRMED', enabled: true, createdAt: null, lastModifiedAt: null }, { username: 'b', email: 'b@x.pe', status: 'CONFIRMED', enabled: true, createdAt: null, lastModifiedAt: null }] }),
    membersOf: async (g) => new Set(g === 'trama-admin' ? ['a'] : []),
  };
  it('solo admin', async () => {
    await expect(listUsers(port, ev('citizen'))).rejects.toMatchObject({ status: 403 });
  });
  it('marca rol de cada usuario', async () => {
    const r = await listUsers(port, ev('trama-admin'));
    expect((r.body as { items: { role: string }[] }).items.map((i) => i.role)).toEqual(['admin', 'ciudadano']);
  });
});
