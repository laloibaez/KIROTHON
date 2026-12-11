/**
 * Upsert idempotente y versionado de un incidente consolidado.
 *
 *   no existe            → Put con attribute_not_exists(incidentId), version = 1   → 'created'
 *   mismo contenido      → no escribe                                              → 'unchanged'
 *   contenido distinto   → Put con #version = :expected, version + 1              → 'updated'
 *
 * "Contenido" = todo menos los campos de control (version, contentHash, fechas de carga).
 * Campos inmutables que se conservan SIEMPRE del registro existente:
 *   incidentId, slug, coenUrl, firstLoadedAt y la URL original de cada fuente (por id).
 *
 * Bloqueo optimista: si otra carga cambió la versión entre la lectura y la escritura,
 * se vuelve a leer y se reintenta una vez; si vuelve a chocar, lanza VersionConflict.
 */
import { createHash } from 'crypto';
import { GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb';

export interface PutGetClient {
  send(cmd: PutCommand | GetCommand): Promise<unknown>;
}

export type UpsertResult = { outcome: 'created' | 'unchanged' | 'updated'; version: number };

export class VersionConflict extends Error {
  constructor(id: string) { super(`Conflicto de versión al actualizar ${id}`); this.name = 'VersionConflict'; }
}

type Rec = Record<string, unknown>;
const CONTROL_FIELDS = ['version', 'contentHash', 'firstLoadedAt', 'updatedAt', 'loadedAt'];
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);

/** JSON con claves ordenadas: el mismo contenido da siempre el mismo hash. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (isRec(v)) return `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
  return JSON.stringify(v);
}

export function contentHash(item: Rec): string {
  const body: Rec = {};
  for (const [k, v] of Object.entries(item)) if (!CONTROL_FIELDS.includes(k)) body[k] = v;
  return createHash('sha256').update(stable(body)).digest('hex');
}

const isConditionalFail = (e: unknown) =>
  isRec(e) && e.name === 'ConditionalCheckFailedException';

/** Aplica los campos inmutables del registro existente sobre el nuevo contenido. */
function keepImmutable(next: Rec, prev: Rec): Rec {
  const out: Rec = { ...next, incidentId: prev.incidentId, slug: prev.slug ?? next.slug };
  if (typeof prev.coenUrl === 'string') out.coenUrl = prev.coenUrl;
  if (Array.isArray(prev.sources) && Array.isArray(next.sources)) {
    const original = new Map<string, unknown>();
    for (const s of prev.sources) if (isRec(s) && typeof s.id === 'string') original.set(s.id, s.url);
    out.sources = next.sources.map(s =>
      isRec(s) && typeof s.id === 'string' && typeof original.get(s.id) === 'string' ? { ...s, url: original.get(s.id) } : s);
  }
  return out;
}

export async function upsertIncident(
  client: PutGetClient, table: string, input: Rec, now: () => string = () => new Date().toISOString(),
): Promise<UpsertResult> {
  const id = input.incidentId;
  if (typeof id !== 'string' || id.length === 0) throw new Error('incidentId requerido');

  for (let attempt = 0; attempt < 2; attempt++) {
    const got = (await client.send(new GetCommand({ TableName: table, Key: { incidentId: id }, ConsistentRead: true }))) as { Item?: Rec };
    const prev = got.Item;

    if (!prev) {
      const ts = now();
      const item: Rec = { ...input, version: 1, firstLoadedAt: ts, updatedAt: ts };
      item.contentHash = contentHash(item);
      try {
        await client.send(new PutCommand({ TableName: table, Item: item, ConditionExpression: 'attribute_not_exists(incidentId)' }));
        return { outcome: 'created', version: 1 };
      } catch (e) {
        if (isConditionalFail(e)) continue; // otra carga lo creó: releer y comparar
        throw e;
      }
    }

    const merged = keepImmutable(input, prev);
    const hash = contentHash(merged);
    const prevVersion = typeof prev.version === 'number' ? prev.version : 0;
    if (hash === prev.contentHash) return { outcome: 'unchanged', version: prevVersion };

    const item = { ...merged, version: prevVersion + 1, contentHash: hash, firstLoadedAt: prev.firstLoadedAt ?? now(), updatedAt: now() };
    try {
      await client.send(new PutCommand({
        TableName: table,
        Item: item,
        // Registros antiguos sin "version" se tratan como versión 0.
        ConditionExpression: prevVersion === 0
          ? 'attribute_exists(incidentId) AND attribute_not_exists(#v)'
          : '#v = :expected',
        ExpressionAttributeNames: { '#v': 'version' },
        ExpressionAttributeValues: prevVersion === 0 ? undefined : { ':expected': prevVersion },
      }));
      return { outcome: 'updated', version: prevVersion + 1 };
    } catch (e) {
      if (isConditionalFail(e)) continue;
      throw e;
    }
  }
  throw new VersionConflict(id);
}
