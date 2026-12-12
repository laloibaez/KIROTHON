/**
 * Consumidor de DynamoDB Streams. Dos orígenes:
 *  - alertanino-reports (alta o cambio) → {"type":"report.upsert","report":{…}} solo a conexiones `staff`.
 *  - trama-alerts (alta)                → {"type":"alert.new","alert":{…}} a las conexiones cuya zona coincide
 *                                         con alguna zona destino de la alerta (o a todas si es «Todo el Perú»).
 * Las conexiones caídas (410) se borran.
 */
import type { DynamoDBStreamEvent } from 'aws-lambda';
import { ApiGatewayManagementApiClient, PostToConnectionCommand } from '@aws-sdk/client-apigatewaymanagementapi';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, ScanCommand, DeleteCommand } from '@aws-sdk/lib-dynamodb';
import { unmarshall } from '@aws-sdk/util-dynamodb';
import { toStaffReport } from './staffView';
import { alertView } from '../accounts/useCases';
import { S3Files } from '../accounts/aws';
import { zoneMatchesTargets } from '../zones/zones';
import type { AlertRecord } from '../accounts/model';

const REGION = process.env.REGION || 'us-east-2';
const TABLE = process.env.CONNECTIONS_TABLE_NAME!;
const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({ region: REGION }));
let api: ApiGatewayManagementApiClient | null = null;
const getApi = () => (api ??= new ApiGatewayManagementApiClient({ region: REGION, endpoint: process.env.WS_CALLBACK_URL! }));

interface Conn { connectionId: string; role: 'staff' | 'user'; zone?: string }
async function connections(): Promise<Conn[]> {
  const out: Conn[] = [];
  let key: Record<string, unknown> | undefined;
  do {
    const r = await ddb.send(new ScanCommand({ TableName: TABLE, ProjectionExpression: 'connectionId, #r, #z', ExpressionAttributeNames: { '#r': 'role', '#z': 'zone' }, ExclusiveStartKey: key }));
    out.push(...((r.Items ?? []) as Conn[]));
    key = r.LastEvaluatedKey;
  } while (key);
  return out;
}

async function send(ids: string[], payload: unknown) {
  const Data = Buffer.from(JSON.stringify(payload));
  await Promise.all(ids.map(async ConnectionId => {
    try { await getApi().send(new PostToConnectionCommand({ ConnectionId, Data })); }
    catch (e) {
      const status = (e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
      if (status === 410) await ddb.send(new DeleteCommand({ TableName: TABLE, Key: { connectionId: ConnectionId } })).catch(() => undefined);
      else console.error('ws fanout error', (e as Error).name);
    }
  }));
}

export const handler = async (event: DynamoDBStreamEvent): Promise<void> => {
  const records = event.Records.filter(r => r.dynamodb?.NewImage);
  if (!records.length) return;
  const conns = await connections();
  if (!conns.length) return;

  for (const r of records) {
    const item = unmarshall(r.dynamodb!.NewImage as never) as Record<string, unknown>;
    if (String(r.eventSourceARN).includes(':table/trama-alerts/')) {
      if (r.eventName !== 'INSERT') continue;
      const a = item as unknown as AlertRecord;
      const files = new S3Files(process.env.PHOTOS_BUCKET!, REGION);
      const to = conns.filter(c => zoneMatchesTargets(c.zone, a.zones)).map(c => c.connectionId);
      if (to.length) await send(to, { type: 'alert.new', alert: await alertView(files, a) });
    } else if (r.eventName === 'INSERT' || r.eventName === 'MODIFY') {
      const staff = conns.filter(c => c.role === 'staff').map(c => c.connectionId);
      if (staff.length) await send(staff, { type: 'report.upsert', report: toStaffReport(item) });
    }
  }
};
