import { DeleteCommand, GetCommand, PutCommand, ScanCommand } from '@aws-sdk/lib-dynamodb';
import { documentClient } from '../trama/dynamoRepos';
import type { LiveOverride, OverridesRepo } from './app';

const TTL_DAYS = 45;
/** Correcciones del administrador (tabla trama-live-overrides, clave alertId). Caducan solas a los 45 días. */
export class DynamoOverridesRepo implements OverridesRepo {
  constructor(private doc: ReturnType<typeof documentClient>, private table: string) {}
  async list(): Promise<LiveOverride[]> {
    const out: LiveOverride[] = []; let key: Record<string, unknown> | undefined;
    do {
      const r = await this.doc.send(new ScanCommand({ TableName: this.table, ExclusiveStartKey: key, Limit: 200 }));
      for (const it of r.Items ?? []) out.push(this.fromItem(it));
      key = r.LastEvaluatedKey;
    } while (key && out.length < 1000);
    return out;
  }
  async get(id: string) {
    const r = await this.doc.send(new GetCommand({ TableName: this.table, Key: { alertId: id } }));
    return r.Item ? this.fromItem(r.Item) : undefined;
  }
  async put(o: LiveOverride) {
    const { id, ...rest } = o;
    await this.doc.send(new PutCommand({ TableName: this.table, Item: { alertId: id, ...rest, expiresAt: Math.floor(Date.now() / 1000) + TTL_DAYS * 86400 } }));
  }
  async delete(id: string) { await this.doc.send(new DeleteCommand({ TableName: this.table, Key: { alertId: id } })); }
  private fromItem(it: Record<string, unknown>): LiveOverride {
    const { alertId, expiresAt: _e, ...rest } = it;
    return { id: String(alertId), ...rest } as LiveOverride;
  }
}
