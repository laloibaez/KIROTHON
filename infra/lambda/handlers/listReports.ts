import { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { QueryCommand, ScanCommand } from '@aws-sdk/lib-dynamodb';
import { ddb, TABLE_NAME } from '../utils/dynamo';
import { ok, error } from '../utils/response';

export const handler = async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> => {
  try {
    const qs = event.queryStringParameters || {};
    const { status, type, urgencyMin, limit = '50', lastKey } = qs;

    const parsedLimit = Math.min(parseInt(limit) || 50, 200);
    const exclusiveStartKey = lastKey
      ? JSON.parse(Buffer.from(lastKey, 'base64').toString())
      : undefined;

    let items: Record<string, unknown>[] = [];

    if (status) {
      // Query por GSI status-createdAt-index — más eficiente
      const result = await ddb.send(new QueryCommand({
        TableName: TABLE_NAME,
        IndexName: 'status-createdAt-index',
        KeyConditionExpression: '#s = :s',
        ExpressionAttributeNames: { '#s': 'status' },
        ExpressionAttributeValues: { ':s': status },
        ScanIndexForward: false,
        Limit: parsedLimit,
        ExclusiveStartKey: exclusiveStartKey,
      }));
      items = (result.Items || []) as Record<string, unknown>[];

    } else if (urgencyMin) {
      // Query por GSI urgency-createdAt-index para cada urgencia >= urgencyMin
      const minUrgency = Math.max(1, Math.min(5, parseInt(urgencyMin)));
      const promises: Promise<{ Items?: Record<string, unknown>[] }>[] = [];

      for (let u = minUrgency; u <= 5; u++) {
        promises.push(
          ddb.send(new QueryCommand({
            TableName: TABLE_NAME,
            IndexName: 'urgency-createdAt-index',
            KeyConditionExpression: 'urgency = :u',
            ExpressionAttributeValues: { ':u': u },
            ScanIndexForward: false,
            Limit: parsedLimit,
          })) as Promise<{ Items?: Record<string, unknown>[] }>
        );
      }

      const results = await Promise.all(promises);
      items = results.flatMap(r => (r.Items || []) as Record<string, unknown>[]);

    } else {
      // Scan general — para MVP con pocos datos es aceptable
      const result = await ddb.send(new ScanCommand({
        TableName: TABLE_NAME,
        Limit: parsedLimit,
        ExclusiveStartKey: exclusiveStartKey,
      }));
      items = (result.Items || []) as Record<string, unknown>[];
    }

    // Filtro post-query por tipo
    if (type) {
      items = items.filter(i => i.type === type);
    }

    // Ordenar: primero urgencia DESC (null/undefined al final), luego createdAt DESC
    items.sort((a, b) => {
      const ua = typeof a.urgency === 'number' ? a.urgency : 0;
      const ub = typeof b.urgency === 'number' ? b.urgency : 0;
      if (ub !== ua) return ub - ua;
      return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    });

    return ok({ items, count: items.length, lastKey: null });
  } catch (err) {
    console.error('listReports error:', err);
    return error('Error interno del servidor', 500);
  }
};
