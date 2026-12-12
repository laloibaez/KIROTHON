/**
 * Consumidor de DynamoDB Streams de alertanino-reports.
 * Por cada reporte nuevo o modificado envía {"type":"report.upsert","report":{…}} a todas las
 * conexiones del personal. Las conexiones caídas (410) se borran.
 */
import type { DynamoDBStreamEvent } from 'aws-lambda';
import { ApiGatewayManagementApiClient, PostToConnectionCommand } from '@aws-sdk/client-apigatewaymanagementapi';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, ScanCommand, DeleteCommand } from '@aws-sdk/lib-dynamodb';
import { unmarshall } from '@aws-sdk/util-dynamodb';
import { toStaffReport } from './staffView';

const REGION = process.env.REGION || 'us-east-2';
const TABLE = process.env.CONNECTIONS_TABLE_NAME!;
const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({ region: REGION }));
let api: ApiGatewayManagementApiClient | null = null;
const getApi = () => (api ??= new ApiGatewayManagementApiClient({ region: REGION, endpoint: process.env.WS_CALLBACK_URL! }));

async function connections(): Promise<string[]> {
  const ids: string[] = [];
  let key: Record<string, unknown> | undefined;
  do {
    const r = await ddb.send(new ScanCommand({ TableName: TABLE, ProjectionExpression: 'connectionId', ExclusiveStartKey: key }));
    ids.push(...(r.Items ?? []).map(i => String(i.connectionId)));
    key = r.LastEvaluatedKey;
  } while (key);
  return ids;
}

export const handler = async (event: DynamoDBStreamEvent): Promise<void> => {
  const reports = event.Records
    .filter(r => (r.eventName === 'INSERT' || r.eventName === 'MODIFY') && r.dynamodb?.NewImage)
    .map(r => toStaffReport(unmarshall(r.dynamodb!.NewImage as never) as Record<string, unknown>));
  if (!reports.length) return;
  const ids = await connections();
  if (!ids.length) return;
  for (const report of reports) {
    const Data = Buffer.from(JSON.stringify({ type: 'report.upsert', report }));
    await Promise.all(ids.map(async ConnectionId => {
      try { await getApi().send(new PostToConnectionCommand({ ConnectionId, Data })); }
      catch (e) {
        const status = (e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
        if (status === 410) await ddb.send(new DeleteCommand({ TableName: TABLE, Key: { connectionId: ConnectionId } })).catch(() => undefined);
        else console.error('ws fanout error', (e as Error).name);
      }
    }));
  }
};
