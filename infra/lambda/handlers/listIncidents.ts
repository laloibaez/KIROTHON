/**
 * GET /api/incidents
 * Lista pública y paginada de incidentes consolidados.
 *
 * Query params:
 *   dept        – departamento (ej. "Lambayeque"). Usa el GSI dept-eventDate-index.
 *   category    – emergencia | aviso | pendiente
 *   limit       – 1..100 (default 50). Por encima de 100 se recorta a 100.
 *   nextToken   – cursor opaco devuelto por la página anterior (mismos filtros).
 *
 * Respuesta 200: { items: IncidentSummary[], count: number, nextToken: string | null }
 * Respuesta 400: { error } para filtros o cursores inválidos.
 *
 * Nota: con category, DynamoDB aplica el filtro después de leer `limit` ítems,
 * así que una página puede traer menos de `limit` y aun así tener nextToken.
 */
import { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { ScanCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { ddb, INCIDENTS_TABLE } from '../utils/incidentsDynamo';
import { ok, error } from '../utils/response';
import { BadRequest, parseListQuery, encodeCursor, toPublicSummary } from '../utils/incidentPublic';

export const handler = async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> => {
  let q;
  try {
    q = parseListQuery(event.queryStringParameters);
  } catch (e) {
    if (e instanceof BadRequest) return error(e.message, 400);
    throw e;
  }

  const names: Record<string, string> = {};
  const values: Record<string, unknown> = {};
  let filter = 'attribute_not_exists(retiredAt)';
  if (q.category) {
    names['#cat'] = 'category';
    values[':cat'] = q.category;
    filter = `#cat = :cat AND ${filter}`;
  }
  const hasNames = Object.keys(names).length > 0;
  const hasValues = Object.keys(values).length > 0;

  try {
    const result = q.dept
      ? await ddb.send(new QueryCommand({
          TableName: INCIDENTS_TABLE,
          IndexName: 'dept-eventDate-index',
          KeyConditionExpression: '#dept = :dept',
          FilterExpression: filter,
          ExpressionAttributeNames: { ...names, '#dept': 'departamento' },
          ExpressionAttributeValues: { ...values, ':dept': q.dept },
          ScanIndexForward: false,
          Limit: q.limit,
          ExclusiveStartKey: q.startKey,
        }))
      : await ddb.send(new ScanCommand({
          TableName: INCIDENTS_TABLE,
          FilterExpression: filter,
          ExpressionAttributeNames: hasNames ? names : undefined,
          ExpressionAttributeValues: hasValues ? values : undefined,
          Limit: q.limit,
          ExclusiveStartKey: q.startKey,
        }));

    const items = (result.Items ?? [])
      .map(i => toPublicSummary(i as Record<string, unknown>))
      .sort((a, b) => String(b.eventDate ?? '').localeCompare(String(a.eventDate ?? '')));

    return ok({ items, count: items.length, nextToken: encodeCursor(result.LastEvaluatedKey) });
  } catch (err) {
    // Un cursor con forma válida pero que no corresponde a la tabla/índice.
    if (err instanceof Error && err.name === 'ValidationException' && q.startKey) {
      return error('nextToken inválido: usa el valor devuelto por la página anterior con los mismos filtros.', 400);
    }
    console.error('listIncidents error:', err instanceof Error ? err.name : 'unknown');
    return error('Error interno del servidor', 500);
  }
};
