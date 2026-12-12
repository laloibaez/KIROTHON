/**
 * Almacén de la ingesta con una sola interfaz y dos implementaciones:
 *   JsonFileStore → archivo JSON local (sin credenciales de AWS)
 *   DynamoStore   → DynamoDB (tablas trama-incidents y trama-source-records)
 *
 * upsert es idempotente por contenido, con el mismo criterio que el upsert versionado
 * de lambda/utils/incidentUpsert.ts (origin/main): mismo contenido → no escribe;
 * contenido distinto → version + 1 con escritura condicional. Los campos de control
 * no cuentan como contenido.
 */
import { createHash } from 'crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs';
import * as path from 'path';

export type Table = 'incidents' | 'sourceRecords';
export type Outcome = 'created' | 'unchanged' | 'updated';
type Rec = Record<string, unknown>;

export const KEY_FIELD: Record<Table, string> = { incidents: 'incidentId', sourceRecords: 'sourceKey' };

const CONTROL = new Set(['version', 'contentHash', 'firstSeenAt', 'updatedAt', 'firstLoadedAt', 'loadedAt',
  // Fechas de consulta: cambian en cada ejecución sin que cambie el contenido de la fuente
  'retrievedAt', 'lastAttemptAt', 'lastSuccessAt']);
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);

/** JSON estable sin campos de control (en todos los niveles: también sources[].retrievedAt). */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (isRec(v)) {
    return `{${Object.keys(v).filter((k) => !CONTROL.has(k)).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
  }
  return JSON.stringify(v ?? null);
}

export const contentHash = (item: Rec) => createHash('sha256').update(stable(item)).digest('hex');

export interface RecordStore {
  get(table: Table, key: string): Promise<Rec | undefined>;
  /** Inserta o actualiza si el contenido cambió. Devuelve qué hizo. */
  upsert(table: Table, item: Rec, now?: string): Promise<Outcome>;
  list(table: Table): Promise<Rec[]>;
}

function prepare(prev: Rec | undefined, item: Rec, now: string): { outcome: Outcome; next?: Rec } {
  const hash = contentHash(item);
  if (prev && prev.contentHash === hash) {
    // Sin cambios de contenido: se guardan las fechas de consulta nuevas sin cambiar la versión.
    return { outcome: 'unchanged', next: { ...item, contentHash: hash, version: prev.version, firstSeenAt: prev.firstSeenAt, updatedAt: prev.updatedAt } };
  }
  const version = prev && typeof prev.version === 'number' ? prev.version + 1 : 1;
  return {
    outcome: prev ? 'updated' : 'created',
    next: { ...item, contentHash: hash, version, firstSeenAt: prev?.firstSeenAt ?? now, updatedAt: now },
  };
}

// ─── JSON local ───────────────────────────────────────────────────────────────
export class JsonFileStore implements RecordStore {
  constructor(private file: string) {}

  private read(): Record<Table, Record<string, Rec>> {
    if (!existsSync(this.file)) return { incidents: {}, sourceRecords: {} };
    const data = JSON.parse(readFileSync(this.file, 'utf8'));
    return { incidents: data.incidents ?? {}, sourceRecords: data.sourceRecords ?? {} };
  }

  private write(data: Record<Table, Record<string, Rec>>) {
    mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
    renameSync(tmp, this.file); // escritura atómica
  }

  async get(table: Table, key: string) { return this.read()[table][key]; }

  async upsert(table: Table, item: Rec, now = new Date().toISOString()): Promise<Outcome> {
    const key = item[KEY_FIELD[table]];
    if (typeof key !== 'string' || !key) throw new Error(`Falta ${KEY_FIELD[table]}`);
    const data = this.read();
    const prev = data[table][key];
    const { outcome, next } = prepare(prev, item, now);
    // Las fechas de consulta se guardan aunque el contenido no cambie
    if (next && (outcome !== 'unchanged' || JSON.stringify(next) !== JSON.stringify(prev))) {
      data[table][key] = next;
      this.write(data);
    }
    return outcome;
  }

  async list(table: Table) { return Object.values(this.read()[table]); }
}

// ─── DynamoDB ─────────────────────────────────────────────────────────────────
interface DocClient { send(cmd: unknown): Promise<unknown> }

export class DynamoStore implements RecordStore {
  constructor(
    private doc: DocClient,
    private tables: Record<Table, string>,
    private cmds: {
      Get: new (i: Rec) => unknown; Put: new (i: Rec) => unknown; Scan: new (i: Rec) => unknown;
    },
  ) {}

  async get(table: Table, key: string) {
    const r = (await this.doc.send(new this.cmds.Get({ TableName: this.tables[table], Key: { [KEY_FIELD[table]]: key }, ConsistentRead: true }))) as { Item?: Rec };
    return r.Item;
  }

  async upsert(table: Table, item: Rec, now = new Date().toISOString()): Promise<Outcome> {
    const keyField = KEY_FIELD[table];
    for (let attempt = 0; attempt < 2; attempt++) {
      const prev = await this.get(table, String(item[keyField]));
      const { outcome, next } = prepare(prev, item, now);
      if (!next) return outcome;
      if (outcome === 'unchanged' && JSON.stringify(next) === JSON.stringify(prev)) return outcome;
      const cond = !prev
        ? { ConditionExpression: `attribute_not_exists(${keyField})` }
        : typeof prev.version === 'number'
          ? { ConditionExpression: '#v = :v', ExpressionAttributeNames: { '#v': 'version' }, ExpressionAttributeValues: { ':v': prev.version } }
          : { ConditionExpression: `attribute_exists(${keyField}) AND attribute_not_exists(#v)`, ExpressionAttributeNames: { '#v': 'version' } };
      try {
        await this.doc.send(new this.cmds.Put({ TableName: this.tables[table], Item: next, ...cond }));
        return outcome;
      } catch (e) {
        if (isRec(e) && e.name === 'ConditionalCheckFailedException') continue; // otra carga escribió: releer
        throw e;
      }
    }
    throw new Error(`Conflicto de versión en ${table}/${String(item[keyField])}`);
  }

  async list(table: Table) {
    const out: Rec[] = [];
    let start: Rec | undefined;
    do {
      const r = (await this.doc.send(new this.cmds.Scan({ TableName: this.tables[table], ExclusiveStartKey: start }))) as { Items?: Rec[]; LastEvaluatedKey?: Rec };
      out.push(...(r.Items ?? []));
      start = r.LastEvaluatedKey;
    } while (start);
    return out;
  }
}
