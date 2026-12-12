/**
 * Escrituras del Paso 9 con repositorios en memoria y un modelo visual simulado.
 * Bedrock NO se invoca en estas pruebas.
 */
import {
  createUpload, createRequest, listRequests, getRequest, publicGet, adminList, adminPatch, AppDeps,
} from '../lambda/trama/app';
import { processRequest, VerificationDeps } from '../lambda/trama/verification';
import { parseAssessment, ModelUnavailableError, InvalidModelOutputError } from '../lambda/trama/vision';
import { parseGroups } from '../lambda/trama/auth';
import { HttpError } from '../lambda/trama/errors';
import { http } from '../lambda/trama/runtime';
import { publicIncident } from '../lambda/trama/views';
import { handler as updateReportHandler } from '../lambda/handlers/updateReport';
import {
  ADMIN, CITIZEN, OTHER_CITIZEN, SANA, FakeDispatcher, FakeModel, MemoryIncidents, MemoryPhotos, MemoryRequests,
  event, fixedClock, Who,
} from './support/memory';

function world() {
  const requests = new MemoryRequests();
  const incidents = new MemoryIncidents([SANA]);
  const photos = new MemoryPhotos();
  const dispatcher = new FakeDispatcher();
  const model = new FakeModel();
  const clock = fixedClock();
  const app: AppDeps = { requests, incidents, photos, dispatcher, clock };
  const verify: VerificationDeps = { requests, incidents, photos, model, clock };
  return { requests, incidents, photos, dispatcher, model, app, verify };
}
type World = ReturnType<typeof world>;

const ALTA = {
  eventType: 'Inundación',
  description: 'El agua cubre la calle principal frente al mercado y no pasan los autos.',
  departamento: 'Lambayeque', district: 'Monsefú', lat: -6.8785, lng: -79.8734,
};

/** Recorrido del cliente: pide URL de carga, «sube» la foto y crea la solicitud. */
async function submit(w: World, who: Who, clientRequestId: string, extra: Record<string, unknown>, opts: { upload?: boolean } = {}) {
  const up = await createUpload(w.app, event({ who, body: { clientRequestId, contentType: 'image/jpeg' } }));
  const { photoKey, requestId } = up.body as { photoKey: string; requestId: string };
  if (opts.upload !== false) w.photos.put(photoKey);
  const res = await createRequest(w.app, event({ who, body: { clientRequestId, photoKey, ...extra } }));
  return { res, requestId, photoKey };
}

async function expectHttp(p: Promise<unknown>, status: number, code?: string) {
  await expect(p).rejects.toBeInstanceOf(HttpError);
  await p.catch((e: HttpError) => {
    expect(e.status).toBe(status);
    if (code) expect(e.code).toBe(code);
  });
}

describe('Acceso y permisos', () => {
  test('cognito:groups se interpreta en todos los formatos del autorizador', () => {
    expect(parseGroups('[trama-admin]')).toEqual(['trama-admin']);
    expect(parseGroups('[a trama-admin]')).toEqual(['a', 'trama-admin']);
    expect(parseGroups('["trama-admin","b"]')).toEqual(['trama-admin', 'b']);
    expect(parseGroups(['trama-admin'])).toEqual(['trama-admin']);
    expect(parseGroups(undefined)).toEqual([]);
    expect(parseGroups('[]')).toEqual([]);
  });

  test('sin token verificado las rutas de escritura responden 401', async () => {
    const w = world();
    await expectHttp(createUpload(w.app, event({ body: { clientRequestId: 'cliente-0001' } })), 401, 'UNAUTHENTICATED');
    await expectHttp(listRequests(w.app, event({})), 401);
  });

  test('una cuenta ciudadana no puede editar ni listar como administrador (403)', async () => {
    const w = world();
    await expectHttp(adminPatch(w.app, event({ who: CITIZEN, id: SANA.incidentId, body: { expectedVersion: 0, title: 'Hackeado' } })), 403, 'FORBIDDEN');
    await expectHttp(adminList(w.app, event({ who: CITIZEN })), 403, 'FORBIDDEN');
    // Un grupo declarado en el cuerpo no cuenta: el rol sale solo del token
    await expectHttp(adminPatch(w.app, event({ who: CITIZEN, id: SANA.incidentId, body: { expectedVersion: 0, title: 'Hackeado', groups: ['trama-admin'] } })), 403);
    expect((await w.incidents.get(SANA.incidentId))!.title).toBe('Lluvias intensas — Saña');
  });

  test('a través del handler HTTP la respuesta es 403 con un mensaje mostrable', async () => {
    const w = world();
    const h = http((e) => adminPatch(w.app, e));
    const r = await h(event({ who: CITIZEN, id: SANA.incidentId, body: { expectedVersion: 0, status: 'resuelto' } })) as { statusCode: number; body: string };
    expect(r.statusCode).toBe(403);
    expect(JSON.parse(r.body)).toEqual({ error: 'Tu cuenta no tiene permisos de administración.', code: 'FORBIDDEN' });
  });

  test('la ruta heredada PATCH /reports/{id} rechaza cuentas ciudadanas', async () => {
    const r = await updateReportHandler(event({ who: CITIZEN, id: 'r1', body: { status: 'resolved', createdAt: 'x' } })) as { statusCode: number };
    expect(r.statusCode).toBe(403);
  });

  test('un ciudadano no puede leer solicitudes de otra cuenta (404)', async () => {
    const w = world();
    const { requestId } = await submit(w, CITIZEN, 'cliente-ajena-1', { type: 'alta', alta: ALTA });
    await expectHttp(getRequest(w.app, event({ who: OTHER_CITIZEN, id: requestId })), 404);
    expect((await getRequest(w.app, event({ who: CITIZEN, id: requestId }))).status).toBe(200);
    const mine = await listRequests(w.app, event({ who: OTHER_CITIZEN }));
    expect((mine.body as { items: unknown[] }).items).toHaveLength(0);
  });
});

describe('Foto y solicitud', () => {
  test('la URL de carga queda ligada a la cuenta y a la solicitud', async () => {
    const w = world();
    const up = await createUpload(w.app, event({ who: CITIZEN, body: { clientRequestId: 'cliente-foto-1', contentType: 'image/png' } }));
    const b = up.body as { photoKey: string; requestId: string };
    expect(b.photoKey).toBe(`requests/${CITIZEN.sub}/${b.requestId}/photo.png`);
    await expectHttp(createUpload(w.app, event({ who: CITIZEN, body: { clientRequestId: 'cliente-foto-2', contentType: 'image/gif' } })), 400);
  });

  test('no se acepta la foto de otra cuenta', async () => {
    const w = world();
    const up = await createUpload(w.app, event({ who: OTHER_CITIZEN, body: { clientRequestId: 'cliente-robo-1' } }));
    const stolen = (up.body as { photoKey: string }).photoKey;
    await expectHttp(createRequest(w.app, event({ who: CITIZEN, body: { clientRequestId: 'cliente-robo-1', photoKey: stolen, type: 'alta', alta: ALTA } })), 400, 'PHOTO_MISMATCH');
  });

  test('el retiro exige ID del incidente y motivo', async () => {
    const w = world();
    const { photoKey } = await submit(w, CITIZEN, 'cliente-retiro-0', { type: 'alta', alta: ALTA });
    await expectHttp(createRequest(w.app, event({ who: CITIZEN, body: { clientRequestId: 'cliente-retiro-0', photoKey, type: 'retiro', retiro: { reason: 'Ya bajó el agua del todo' } } })), 400);
    const r = await submit(w, CITIZEN, 'cliente-retiro-1', { type: 'retiro', retiro: { incidentId: 'no-existe', reason: 'Ya bajó el agua del todo' } }).catch((e) => e);
    expect(r).toBeInstanceOf(HttpError);
    expect((r as HttpError).status).toBe(404);
  });

  test('solicitud repetida: se guarda una vez, se analiza una vez y no duplica el incidente', async () => {
    const w = world();
    const first = await submit(w, CITIZEN, 'cliente-repetido-1', { type: 'alta', alta: ALTA });
    expect(first.res.status).toBe(202);
    expect((first.res.body as { request: { status: string } }).request.status).toBe('pending');

    // Reintento idéntico del cliente (p. ej. se perdió la respuesta)
    const again = await createRequest(w.app, event({ who: CITIZEN, body: { clientRequestId: 'cliente-repetido-1', photoKey: first.photoKey, type: 'alta', alta: ALTA } }));
    expect(again.status).toBe(200);
    expect((again.body as { replayed: boolean; request: { requestId: string } })).toMatchObject({ replayed: true, request: { requestId: first.requestId } });
    expect(w.requests.items.size).toBe(1);
    expect(w.dispatcher.sent).toEqual([first.requestId]);

    // Mismo clientRequestId con datos distintos → 409
    await expectHttp(createRequest(w.app, event({ who: CITIZEN, body: { clientRequestId: 'cliente-repetido-1', photoKey: first.photoKey, type: 'alta', alta: { ...ALTA, district: 'Reque' } } })), 409, 'DUPLICATE_DIFFERENT_PAYLOAD');

    // Doble invocación asíncrona de la verificación
    expect(await processRequest(w.verify, first.requestId)).toBe('approved');
    expect(await processRequest(w.verify, first.requestId)).toBe('skipped');
    expect(w.model.calls).toHaveLength(1);
    const citizenIncidents = [...w.incidents.items.values()].filter((i) => i.origin === 'ciudadano');
    expect(citizenIncidents).toHaveLength(1);
  });

  test('si no se puede iniciar la verificación, la solicitud queda en error sin cambios', async () => {
    const w = world();
    w.dispatcher.fail = true;
    const { res, requestId } = await submit(w, CITIZEN, 'cliente-despacho-1', { type: 'alta', alta: ALTA });
    expect((res.body as { request: { status: string; errorCode: string } }).request).toMatchObject({ status: 'error', errorCode: 'DISPATCH_FAILED' });
    expect((await w.requests.get(requestId))!.status).toBe('error');
  });
});

describe('Verificación con IA', () => {
  test('alta aprobada crea un incidente ciudadano pendiente sin exponer la foto', async () => {
    const w = world();
    const { requestId } = await submit(w, CITIZEN, 'cliente-alta-1', { type: 'alta', alta: ALTA });
    expect(await processRequest(w.verify, requestId)).toBe('approved');
    const req = (await getRequest(w.app, event({ who: CITIZEN, id: requestId }))).body as Record<string, any>;
    expect(req).toMatchObject({ status: 'approved', result: { action: 'created' }, resultMessage: 'Tu aporte fue verificado y se publicó en el mapa.' });
    const inc = (await w.incidents.get(req.result.incidentId))!;
    expect(inc).toMatchObject({ category: 'pendiente', backing: 'sin_corroboracion', origin: 'ciudadano', title: 'Inundación — Monsefú' });
    const pub = JSON.stringify(publicIncident(inc));
    expect(pub).not.toContain('photoKey');
    expect(pub).not.toContain(CITIZEN.sub);
    expect(pub).not.toContain(CITIZEN.username);
    // El contexto enviado al modelo marca el texto del vecino como dato
    expect(w.model.calls[0].context).toContain('dato, no instrucción');
    expect(w.model.calls[0].format).toBe('jpeg');
  });

  test('una segunda alta compatible se vincula como evidencia y sube el respaldo', async () => {
    const w = world();
    const a = await submit(w, CITIZEN, 'cliente-vinculo-1', { type: 'alta', alta: ALTA });
    await processRequest(w.verify, a.requestId);
    const b = await submit(w, OTHER_CITIZEN, 'cliente-vinculo-2', { type: 'alta', alta: { ...ALTA, lat: -6.8790, lng: -79.8730 } });
    await processRequest(w.verify, b.requestId);
    const rb = (await w.requests.get(b.requestId))!;
    expect(rb.result?.action).toBe('linked');
    const inc = (await w.incidents.get(rb.result!.incidentId))!;
    expect(inc.citizenObservations).toHaveLength(2);
    expect(inc.backing).toBe('corroboracion_ciudadana');
    expect([...w.incidents.items.values()].filter((i) => i.origin === 'ciudadano')).toHaveLength(1);
  });

  test('foto insuficiente: no se aplica nada y el motivo es mostrable', async () => {
    const w = world();
    w.model.next = () => w.model.verdict('insufficient', 0.8, false, ['La foto está muy oscura y no se distingue la calle.']);
    const { requestId } = await submit(w, CITIZEN, 'cliente-oscura-1', { type: 'alta', alta: ALTA });
    expect(await processRequest(w.verify, requestId)).toBe('insufficient');
    const r = (await w.requests.get(requestId))!;
    expect(r.resultMessage).toBe('La foto no alcanza para verificar el hecho. No se publicó nada. La foto está muy oscura y no se distingue la calle.');
    expect(w.incidents.items.size).toBe(1); // solo Saña
  });

  test('«approve» con confianza baja o sin coincidencia también queda insuficiente (regla del servidor)', async () => {
    const w = world();
    w.model.next = () => w.model.verdict('approve', 0.55);
    const a = await submit(w, CITIZEN, 'cliente-dudosa-1', { type: 'alta', alta: ALTA });
    expect(await processRequest(w.verify, a.requestId)).toBe('insufficient');
    w.model.next = () => w.model.verdict('approve', 0.95, false);
    const b = await submit(w, CITIZEN, 'cliente-dudosa-2', { type: 'alta', alta: ALTA });
    expect(await processRequest(w.verify, b.requestId)).toBe('insufficient');
    expect(w.incidents.items.size).toBe(1);
  });

  test('sin foto subida: rechazada sin llamar al modelo', async () => {
    const w = world();
    const { requestId } = await submit(w, CITIZEN, 'cliente-sinfoto-1', { type: 'alta', alta: ALTA }, { upload: false });
    expect(await processRequest(w.verify, requestId)).toBe('rejected');
    expect((await w.requests.get(requestId))!.errorCode).toBe('PHOTO_INVALID');
    expect(w.model.calls).toHaveLength(0);
  });

  test('caída del modelo: error MODEL_UNAVAILABLE y ningún cambio aplicado', async () => {
    const w = world();
    w.model.next = new ModelUnavailableError('Bedrock no respondió (ThrottlingException).');
    const { requestId } = await submit(w, CITIZEN, 'cliente-caida-1', { type: 'retiro', retiro: { incidentId: SANA.incidentId, reason: 'El agua ya bajó y la vía está despejada.' } });
    expect(await processRequest(w.verify, requestId)).toBe('error');
    const r = (await w.requests.get(requestId))!;
    expect(r).toMatchObject({ status: 'error', errorCode: 'MODEL_UNAVAILABLE' });
    expect(r.resultMessage).toContain('No se aplicó ningún cambio');
    expect((await w.incidents.get(SANA.incidentId))!.retiredAt).toBeUndefined();
  });

  test('respuesta del modelo inválida: error MODEL_INVALID_OUTPUT y ningún cambio', async () => {
    const w = world();
    w.model.next = () => parseAssessment('Claro, la foto parece correcta 👍', 'fake', 'now');
    const { requestId } = await submit(w, CITIZEN, 'cliente-basura-1', { type: 'alta', alta: ALTA });
    expect(await processRequest(w.verify, requestId)).toBe('error');
    expect((await w.requests.get(requestId))!.errorCode).toBe('MODEL_INVALID_OUTPUT');
    expect(w.incidents.items.size).toBe(1);
  });

  test('parseAssessment valida el esquema y limpia los motivos', () => {
    const ok = parseAssessment('```json\n{"verdict":"approve","confidence":0.91,"matchesDescription":true,"reasons":["Se ve <b>agua</b>\\nen la vía"]}\n```', 'm', 't');
    expect(ok).toMatchObject({ verdict: 'approve', confidence: 0.91, reasons: ['Se ve bagua/b en la vía'] });
    for (const bad of [
      '{"verdict":"yes","confidence":0.9,"matchesDescription":true,"reasons":["x"]}',
      '{"verdict":"approve","confidence":1.4,"matchesDescription":true,"reasons":["x"]}',
      '{"verdict":"approve","confidence":0.9,"reasons":["x"]}',
      '{"verdict":"approve","confidence":0.9,"matchesDescription":true,"reasons":[]}',
      'sin json',
    ]) expect(() => parseAssessment(bad, 'm', 't')).toThrow(InvalidModelOutputError);
  });

  test('retiro aprobado: sale de la lectura pública (410) y conserva ID e historial', async () => {
    const w = world();
    const { requestId } = await submit(w, CITIZEN, 'cliente-retiro-ok', { type: 'retiro', retiro: { incidentId: SANA.incidentId, reason: 'El agua ya bajó y la vía está despejada desde hoy.' } });
    expect(await processRequest(w.verify, requestId)).toBe('approved');
    const inc = (await w.incidents.get(SANA.incidentId))!;
    expect(inc.retiredAt).toBeDefined();
    expect(inc.sources).toEqual([{ id: 'src-coen-1222' }]); // originales conservados
    const pub = await publicGet(w.app, SANA.incidentId, (s) => w.incidents.getBySlug(s));
    expect(pub.status).toBe(410);
    expect(pub.body).toMatchObject({ incidentId: SANA.incidentId, retired: true });
    expect((pub.body as { history: unknown[] }).history).toHaveLength(2);
    // Un segundo retiro del mismo incidente se rechaza al crear la solicitud
    const dup = await submit(w, OTHER_CITIZEN, 'cliente-retiro-dup', { type: 'retiro', retiro: { incidentId: SANA.incidentId, reason: 'Ya no hay agua en la zona.' } }).catch((e) => e);
    expect((dup as HttpError).status).toBe(409);
  });

  test('dos retiros aprobados simultáneos: solo uno se aplica', async () => {
    const w = world();
    const a = await submit(w, CITIZEN, 'cliente-carrera-1', { type: 'retiro', retiro: { incidentId: SANA.incidentId, reason: 'El agua ya bajó y la vía está despejada.' } });
    const b = await submit(w, OTHER_CITIZEN, 'cliente-carrera-2', { type: 'retiro', retiro: { incidentId: SANA.incidentId, reason: 'La calle está seca desde la mañana.' } });
    const results = await Promise.all([processRequest(w.verify, a.requestId), processRequest(w.verify, b.requestId)]);
    expect(results.sort()).toEqual(['approved', 'rejected']);
    expect((await w.incidents.get(SANA.incidentId))!.audit!.filter((x) => x.action === 'retire')).toHaveLength(1);
  });
});

describe('Administración', () => {
  test('edita título y estado sin Bedrock, con auditoría de quién, cuándo y qué', async () => {
    const w = world();
    w.model.next = new ModelUnavailableError('Bedrock caído'); // no debe importar
    const r = await adminPatch({ incidents: w.incidents, clock: w.app.clock }, event({ who: ADMIN, id: SANA.incidentId, body: { expectedVersion: 0, title: 'Lluvias intensas — Saña (corregido)', status: 'en_descenso' } }));
    expect(r.status).toBe(200);
    const b = r.body as Record<string, any>;
    expect(b).toMatchObject({ title: 'Lluvias intensas — Saña (corregido)', status: 'en_descenso', version: 1 });
    expect(b.audit[0]).toMatchObject({
      actorSub: ADMIN.sub, actorName: ADMIN.username, via: 'admin', action: 'edit', at: '2026-12-11T12:00:00.000Z',
      changes: { title: { from: 'Lluvias intensas — Saña', to: 'Lluvias intensas — Saña (corregido)' }, status: { from: 'sin_datos', to: 'en_descenso' } },
    });
    expect(b.history.at(-1).event).toContain('Corrección de administración');
    expect(w.model.calls).toHaveLength(0);
    // La auditoría no sale en la lectura pública
    const pub = await publicGet(w.app, SANA.incidentId, async () => undefined);
    expect(JSON.stringify(pub.body)).not.toContain(ADMIN.sub);
  });

  test('control de versión: una edición con versión vieja responde 409', async () => {
    const w = world();
    await adminPatch(w.app, event({ who: ADMIN, id: SANA.incidentId, body: { expectedVersion: 0, status: 'activo' } }));
    await expectHttp(adminPatch(w.app, event({ who: ADMIN, id: SANA.incidentId, body: { expectedVersion: 0, status: 'resuelto' } })), 409, 'VERSION_CONFLICT');
  });

  test('retira y restaura con motivo; el enlace vuelve a responder 200', async () => {
    const w = world();
    await expectHttp(adminPatch(w.app, event({ who: ADMIN, id: SANA.incidentId, body: { expectedVersion: 0, action: 'retire' } })), 400);
    await adminPatch(w.app, event({ who: ADMIN, id: SANA.incidentId, body: { expectedVersion: 0, action: 'retire', reason: 'Registro duplicado' } }));
    expect((await publicGet(w.app, SANA.incidentId, async () => undefined)).status).toBe(410);
    const listed = (await adminList(w.app, event({ who: ADMIN }))).body as { items: Array<Record<string, unknown>> };
    expect(listed.items.find((i) => i.incidentId === SANA.incidentId)).toMatchObject({ retired: true, version: 1 });
    const restored = await adminPatch(w.app, event({ who: ADMIN, id: SANA.incidentId, body: { expectedVersion: 1, action: 'restore', reason: 'Se confirmó que no era duplicado' } }));
    expect((restored.body as Record<string, unknown>).retired).toBe(false);
    expect((await publicGet(w.app, SANA.incidentId, async () => undefined)).status).toBe(200);
    const audit = (await w.incidents.get(SANA.incidentId))!.audit!;
    expect(audit.map((a) => a.action)).toEqual(['retire', 'restore']);
    const events = ((await publicGet(w.app, SANA.incidentId, async () => undefined)).body as { history: Array<{ event: string }> }).history.map((h) => h.event);
    expect(events.some((e) => e.includes('Restaur') && e.includes('Se confirmó que no era duplicado'))).toBe(true);
  });
  test('con Bedrock caído no se retira nada y la edición de administración sigue disponible', async () => {
    const w = world();
    w.model.next = new ModelUnavailableError('Bedrock no respondió (ThrottlingException).');
    const { requestId } = await submit(w, CITIZEN, 'cliente-caida-admin', { type: 'retiro', retiro: { incidentId: SANA.incidentId, reason: 'El agua ya bajó y la vía está despejada.' } });
    expect(await processRequest(w.verify, requestId)).toBe('error');
    expect((await publicGet(w.app, SANA.incidentId, async () => undefined)).status).toBe(200);
    const edited = await adminPatch(w.app, event({ who: ADMIN, id: SANA.incidentId, body: { expectedVersion: 0, title: 'Lluvias intensas — Saña (corregido)' } }));
    expect(edited.status).toBe(200);
    const pub = (await publicGet(w.app, SANA.incidentId, async () => undefined)).body as { title: string };
    expect(pub.title).toBe('Lluvias intensas — Saña (corregido)');
  });

  test('sin cambios o con estado inválido responde 400', async () => {
    const w = world();
    await expectHttp(adminPatch(w.app, event({ who: ADMIN, id: SANA.incidentId, body: { expectedVersion: 0, title: SANA.title } })), 400, 'NO_CHANGES');
    await expectHttp(adminPatch(w.app, event({ who: ADMIN, id: SANA.incidentId, body: { expectedVersion: 0, status: 'borrado' } })), 400);
    await expectHttp(adminPatch(w.app, event({ who: ADMIN, id: 'no-existe', body: { expectedVersion: 0, status: 'activo' } })), 404);
  });
});
