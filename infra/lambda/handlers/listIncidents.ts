/**
 * GET /api/incidents
 * Lista pública y paginada de incidentes consolidados.
 *
 * Query params:
 *   dept        – filtra por departamento (ej. "Lambayeque")
 *   category    – filtra por categoría: emergencia | aviso | pendiente
 *   limit       – max ítems por página (1–100, default 50)
 *   nextToken   – token de paginación opaco (base64 de LastEvaluatedKey)
 *
 * Respuesta:
 *   { items: IncidentSummary[], count: number, nextToken: string | null }
 *
 * Proyección: solo campos de resumen, sin fuentes ni historial detallado.
 * Excluye incidentes retirados (retiredAt). Como DynamoDB filtra después de aplicar
 * Limit, una página puede traer menos ítems; seguir nextToken hasta que sea null.
 */
import { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { ScanCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { ddb, INCIDENTS_TABLE } from '../utils/incidentsDynamo';
import { ok, error } from '../utils/response';

// Proyección para la lista (sin fuentes completas ni historial)
const SUMMARY_PROJECTION = [
  'incidentId', 'slug', 'category', 'title',
  'district', 'province', 'departamento',
  '#lat', '#lng', 'locationLabel',
  '#status', 'backing', 'summary',
  'eventDate', 'publishedAt', 'retrievedAt',
].join(', ');

const SUMMARY_EXPR_NAMES: Record<string, string> = {
  '#lat': 'lat',
  '#lng': 'lng',
  '#status': 'status',
};

export const handler = async (
  event: APIGatewayProxyEventV2
): Promise<APIGatewayProxyResultV2> => {
  try {
    const qs = event.queryStringParameters ?? {};
    const dept       = qs.dept;
    const category   = qs.category;
    const limit      = Math.min(parseInt(qs.limit ?? '50', 10) || 50, 100);
    const nextToken  = qs.nextToken;

    const exclusiveStartKey = nextToken
      ? JSON.parse(Buffer.from(nextToken, 'base64url').toString('utf8'))
      : undefined;

    let items: Record<string, unknown>[] = [];
    let lastKey: Record<string, unknown> | undefined;

    if (dept) {
      // Query por GSI dept-eventDate-index
      const result = await ddb.send(new QueryCommand({
        TableName: INCIDENTS_TABLE,
        IndexName: 'dept-eventDate-index',
        KeyConditionExpression: 'departamento = :dept',
        ExpressionAttributeValues: { ':dept': dept },
        ScanIndexForward: false,
        Limit: limit,
        ExclusiveStartKey: exclusiveStartKey,
        // Los incidentes retirados no aparecen en el mapa ni en el monitor
        FilterExpression: 'attribute_not_exists(retiredAt)',
        ProjectionExpression: SUMMARY_PROJECTION,
        ExpressionAttributeNames: SUMMARY_EXPR_NAMES,
      }));
      items = (result.Items ?? []) as Record<string, unknown>[];
      lastKey = result.LastEvaluatedKey;
    } else {
      // Scan general — aceptable para datos de demo / conjunto pequeño
      const result = await ddb.send(new ScanCommand({
        TableName: INCIDENTS_TABLE,
        Limit: limit,
        ExclusiveStartKey: exclusiveStartKey,
        // Los incidentes retirados no aparecen en el mapa ni en el monitor
        FilterExpression: 'attribute_not_exists(retiredAt)',
        ProjectionExpression: SUMMARY_PROJECTION,
        ExpressionAttributeNames: SUMMARY_EXPR_NAMES,
      }));
      items = (result.Items ?? []) as Record<string, unknown>[];
      lastKey = result.LastEvaluatedKey;
    }

    // Filtro post-query por categoría
    if (category) {
      items = items.filter((i) => i.category === category);
    }

    // Orden: eventDate DESC
    items.sort((a, b) =>
      String(b.eventDate ?? '').localeCompare(String(a.eventDate ?? ''))
    );

    const responseNextToken = lastKey
      ? Buffer.from(JSON.stringify(lastKey), 'utf8').toString('base64url')
      : null;

    return ok({ items, count: items.length, nextToken: responseNextToken });
  } catch (err) {
    console.error('listIncidents error:', err);
    return error('Error interno del servidor', 500);
  }
};
