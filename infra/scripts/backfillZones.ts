/**
 * Asigna zona (distrito) a los reportes que aún no la tienen, según sus coordenadas.
 * Los que caen fuera de todo distrito quedan con zoneStatus = "sin_zona" (no se ocultan).
 * Idempotente: no toca los que ya tienen zoneStatus.
 *
 * Uso: npx tsx scripts/backfillZones.ts [--dry]
 */
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, ScanCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { zoneAttributes } from '../lambda/zones/zones';

const TABLE = process.env.TABLE_NAME || 'alertanino-reports';
const dry = process.argv.includes('--dry');
const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({ region: process.env.REGION || 'us-east-2' }));

async function main() {
  let key: Record<string, unknown> | undefined;
  const tally: Record<string, number> = {};
  let updated = 0;
  do {
    const r = await ddb.send(new ScanCommand({ TableName: TABLE, ExclusiveStartKey: key, FilterExpression: 'attribute_not_exists(zoneStatus)' }));
    for (const it of r.Items ?? []) {
      const z = zoneAttributes(Number(it.latitude), Number(it.longitude));
      const label = z.zoneDistrito ? `${z.zoneDepartamento} / ${z.zoneProvincia} / ${z.zoneDistrito}` : 'sin zona';
      tally[label] = (tally[label] ?? 0) + 1;
      if (dry) continue;
      const names: Record<string, string> = {}; const values: Record<string, unknown> = {}; const sets: string[] = [];
      Object.entries(z).forEach(([k, v], i) => { names[`#k${i}`] = k; values[`:v${i}`] = v; sets.push(`#k${i} = :v${i}`); });
      await ddb.send(new UpdateCommand({
        TableName: TABLE, Key: { reportId: it.reportId, createdAt: it.createdAt },
        UpdateExpression: `SET ${sets.join(', ')}`, ConditionExpression: 'attribute_not_exists(zoneStatus)',
        ExpressionAttributeNames: names, ExpressionAttributeValues: values,
      }));
      updated++;
    }
    key = r.LastEvaluatedKey;
  } while (key);
  console.log(dry ? 'Simulación (no se escribió nada):' : `Actualizados: ${updated}`);
  console.table(tally);
}
main().catch(e => { console.error(e); process.exit(1); });
