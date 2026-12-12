/**
 * trama-probeSinpad — ingesta de SINPAD (la invoca EventBridge Scheduler cada 30 min).
 *
 * 1) UNA consulta pequeña a SINPAD (Lambayeque, 20 registros más recientes).
 * 2) Cada registro pasa por normalizeSinpad y por el upsert versionado:
 *    id estable "sinpad-<IDE_SINPAD>", sin duplicados, fuente "Oficial (SINPAD)" con enlace original.
 * 3) Guarda el estado de la fuente en trama-source-status (lo lee GET /api/sources/status).
 * 4) Si la fuente falla: se conserva la última información válida (no se borra nada),
 *    se registra el fallo y la Lambda termina con error para disparar la alarma.
 *
 * Evento { dryRun: true } → no escribe nada; devuelve los registros normalizados.
 * Logs: solo metadatos y conteos.
 */
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb';
import { probeSinpad } from '../utils/sinpad';
import { normalizeSinpad } from '../utils/sinpadIngest';
import { upsertIncident, contentHash } from '../utils/incidentUpsert';

const region = process.env.REGION || 'us-east-2';
const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({ region }));
const INCIDENTS = process.env.INCIDENTS_TABLE_NAME ?? '';
const STATUS = process.env.SOURCE_STATUS_TABLE_NAME ?? '';
const MAX_RECORDS = 20;

type Rec = Record<string, unknown>;

export const handler = async (event: { dryRun?: boolean } = {}) => {
  const dryRun = event?.dryRun === true;
  let r = await probeSinpad(15_000, MAX_RECORDS, true);
  // Si la capa no admite ordenar, una segunda consulta sin orden (mismo tamaño).
  if (r.outcome === 'sinpad_error' && /order/i.test(r.message)) r = await probeSinpad(15_000, MAX_RECORDS, false);
  const now = new Date().toISOString();

  const counts = { created: 0, updated: 0, unchanged: 0, skipped: 0 };
  const normalized: Rec[] = [];
  if (r.outcome === 'ok') {
    for (const attrs of r.sample) {
      const item = normalizeSinpad(attrs);
      if (!item) { counts.skipped++; continue; }
      normalized.push(item);
      if (dryRun) continue;
      // retrievedAt solo cambia cuando cambia el contenido: así una consulta repetida no crea versiones.
      const prev = (await ddb.send(new GetCommand({ TableName: INCIDENTS, Key: { incidentId: item.incidentId } }))) as { Item?: Rec };
      item.retrievedAt = typeof prev.Item?.retrievedAt === 'string' ? prev.Item.retrievedAt : now;
      if (prev.Item && contentHash(item) !== prev.Item.contentHash) item.retrievedAt = now;
      const u = await upsertIncident(ddb, INCIDENTS, item);
      counts[u.outcome]++;
    }
  }

  const summary = {
    source: 'SINPAD', startedAt: r.startedAt, httpStatus: r.httpStatus, elapsedMs: r.elapsedMs,
    outcome: r.outcome, message: r.message, recordCount: r.recordCount, ...counts, dryRun,
  };
  console.log(JSON.stringify(summary));

  if (!dryRun) {
    const prev = (await ddb.send(new GetCommand({ TableName: STATUS, Key: { sourceId: 'sinpad' } }))) as { Item?: Rec };
    await ddb.send(new PutCommand({
      TableName: STATUS,
      Item: {
        sourceId: 'sinpad',
        label: 'SINPAD (INDECI)',
        lastAttemptAt: now,
        lastSuccessAt: r.outcome === 'ok' ? now : (prev.Item?.lastSuccessAt ?? null),
        outcome: r.outcome,
        message: r.message,
        httpStatus: r.httpStatus,
        elapsedMs: r.elapsedMs,
        recordCount: r.recordCount,
        upserted: counts.created + counts.updated,
      },
    }));
  }

  if (r.outcome !== 'ok' && !dryRun) throw new Error(`SINPAD no respondió: ${r.outcome}`);
  return dryRun ? { ...summary, normalized, rawFirst: r.sample[0] ?? null } : summary;
};
