/**
 * Límite de envíos contra spam: contadores atómicos por ventana de tiempo en la tabla de hashes
 * (clave `rl:<quién>:<ventana>`). Cada contador caduca solo (TTL `expiresAt`).
 * Sin datos personales: a las personas sin cuenta se las identifica por el hash de su IP.
 */
import { UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { createHash } from 'crypto';
import { ddb } from './dynamo';

const isConditionalFail = (e: unknown) => e instanceof Error && e.name === 'ConditionalCheckFailedException';

export interface Limit { windowSec: number; max: number }

/** Personas sin cuenta (por IP) y con cuenta (por usuario). */
export const GUEST_LIMITS: Limit[] = [{ windowSec: 3600, max: 4 }, { windowSec: 86400, max: 10 }];
export const ACCOUNT_LIMITS: Limit[] = [{ windowSec: 3600, max: 10 }, { windowSec: 86400, max: 40 }];

export const whoKey = (kind: 'ip' | 'sub', value: string) => `${kind}:${createHash('sha256').update(value).digest('hex').slice(0, 24)}`;

/** Consume un envío. false = se superó algún límite (no se guarda el reporte). */
export async function takeSubmission(who: string, limits: Limit[], table = process.env.PHOTO_HASH_TABLE_NAME!, nowMs = Date.now()): Promise<boolean> {
  for (const l of limits) {
    const win = Math.floor(nowMs / 1000 / l.windowSec);
    try {
      await ddb.send(new UpdateCommand({
        TableName: table,
        Key: { hash: `rl:${who}:${l.windowSec}:${win}` },
        UpdateExpression: 'SET cnt = if_not_exists(cnt, :zero) + :one, expiresAt = :exp',
        ConditionExpression: 'attribute_not_exists(cnt) OR cnt < :max',
        ExpressionAttributeValues: { ':zero': 0, ':one': 1, ':max': l.max, ':exp': (win + 2) * l.windowSec },
      }));
    } catch (e) {
      if (isConditionalFail(e)) return false;
      throw e;
    }
  }
  return true;
}

export const RATE_LIMIT_MESSAGE = 'Enviaste varios reportes seguidos. Espera unos minutos antes de enviar otro.';
