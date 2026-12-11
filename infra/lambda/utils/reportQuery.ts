/** Consulta compartida de reportes (pública y privada) sobre la tabla alertanino-reports. */
import { QueryCommand, ScanCommand } from '@aws-sdk/lib-dynamodb';
import { ddb, TABLE_NAME } from './dynamo';
import { ReportQuery } from './reportPublic';

type Rec = Record<string, unknown>;

export interface QueryOpts {
  /** ProjectionExpression; si falta se leen todos los atributos. */
  projection?: string[];
  names?: Record<string, string>;
  startKey?: Rec;
}

export async function queryReports(q: ReportQuery, o: QueryOpts = {}): Promise<{ items: Rec[]; lastKey?: Rec }> {
  const names: Record<string, string> = { ...(o.names ?? {}) };
  const values: Rec = {};
  const filters: string[] = [];
  if (q.type) { names['#ft'] = 'type'; values[':ft'] = q.type; filters.push('#ft = :ft'); }
  const projection = o.projection?.join(', ');

  if (q.status) {
    names['#qs'] = 'status';
    values[':qs'] = q.status;
    const r = await ddb.send(new QueryCommand({
      TableName: TABLE_NAME,
      IndexName: 'status-createdAt-index',
      KeyConditionExpression: '#qs = :qs',
      FilterExpression: filters.join(' AND ') || undefined,
      ProjectionExpression: projection,
      ExpressionAttributeNames: names,
      ExpressionAttributeValues: values,
      ScanIndexForward: false,
      Limit: q.limit,
      ExclusiveStartKey: o.startKey,
    }));
    return { items: (r.Items ?? []) as Rec[], lastKey: r.LastEvaluatedKey };
  }

  if (q.urgencyMin) {
    const all: Rec[] = [];
    for (let u = q.urgencyMin; u <= 5; u++) {
      const r = await ddb.send(new QueryCommand({
        TableName: TABLE_NAME,
        IndexName: 'urgency-createdAt-index',
        KeyConditionExpression: 'urgency = :u',
        FilterExpression: filters.join(' AND ') || undefined,
        ProjectionExpression: projection,
        ExpressionAttributeNames: Object.keys(names).length ? names : undefined,
        ExpressionAttributeValues: { ...values, ':u': u },
        ScanIndexForward: false,
        Limit: q.limit,
      }));
      all.push(...((r.Items ?? []) as Rec[]));
    }
    return { items: all.slice(0, q.limit) };
  }

  const r = await ddb.send(new ScanCommand({
    TableName: TABLE_NAME,
    FilterExpression: filters.join(' AND ') || undefined,
    ProjectionExpression: projection,
    ExpressionAttributeNames: Object.keys(names).length ? names : undefined,
    ExpressionAttributeValues: Object.keys(values).length ? values : undefined,
    Limit: q.limit,
    ExclusiveStartKey: o.startKey,
  }));
  return { items: (r.Items ?? []) as Rec[], lastKey: r.LastEvaluatedKey };
}
