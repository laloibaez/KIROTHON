/**
 * Ingesta manual en AWS (sin Scheduler): invocar a mano la Lambda trama-ingestSinpad.
 *   aws lambda invoke --function-name trama-ingestSinpad --region us-east-2 out.json
 *
 * Escribe en DynamoDB con la misma lógica que el almacén local (lambda/ingest).
 * Sin copias archivadas en Lambda: si una fuente falla se conserva lo ya guardado.
 * Variables: INCIDENTS_TABLE_NAME, SOURCE_RECORDS_TABLE_NAME, REGION, TRAMA_SINPAD_DAYS.
 */
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand, ScanCommand } from '@aws-sdk/lib-dynamodb';
import { DynamoStore } from '../ingest/store';
import { runIngest } from '../ingest/ingest';

const doc = DynamoDBDocumentClient.from(new DynamoDBClient({ region: process.env.REGION || 'us-east-2' }), {
  marshallOptions: { removeUndefinedValues: true },
});

export const handler = async () => {
  const store = new DynamoStore(doc, {
    incidents: process.env.INCIDENTS_TABLE_NAME!,
    sourceRecords: process.env.SOURCE_RECORDS_TABLE_NAME!,
  }, { Get: GetCommand as never, Put: PutCommand as never, Scan: ScanCommand as never });
  const report = await runIngest({ store });
  // Solo conteos y resultados en CloudWatch: sin contenido de los registros.
  console.log(JSON.stringify({ msg: 'ingesta terminada', window: report.window, sinpad: { outcome: report.sinpad.outcome, accepted: report.sinpad.accepted, message: report.sinpad.message }, coen: report.coen, sourceRecords: report.sourceRecords, incidents: { ...report.incidents, ids: undefined } }));
  return report;
};
