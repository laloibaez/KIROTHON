/**
 * GET /api/incidents/{id}
 * Ficha pública de un incidente. {id} puede ser incidentId o slug.
 *
 * Respuesta 200: ficha con campos públicos (lista blanca en utils/incidentPublic.ts).
 *   - Observaciones simuladas llevan isSimulated=true y label="Ejemplo".
 *   - No se devuelven autor, IP, deviceId, notas privadas, metadatos de carga,
 *     metadatos de imagen ni GPS exacto (coordenadas redondeadas a ~110 m).
 * Respuesta 400: id mal formado.
 * Respuesta 404: no existe.
 */
import { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { GetCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { ddb, INCIDENTS_TABLE } from '../utils/incidentsDynamo';
import { ok, error } from '../utils/response';
import { BadRequest, parseIncidentId, toPublicDetail, toRetiredNotice } from '../utils/incidentPublic';

export const handler = async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> => {
  let id: string;
  try {
    id = parseIncidentId(event.pathParameters?.id);
  } catch (e) {
    if (e instanceof BadRequest) return error(e.message, 400);
    throw e;
  }

  try {
    const direct = await ddb.send(new GetCommand({ TableName: INCIDENTS_TABLE, Key: { incidentId: id } }));
    let item = direct.Item as Record<string, unknown> | undefined;

    if (!item) {
      const bySlug = await ddb.send(new QueryCommand({
        TableName: INCIDENTS_TABLE,
        IndexName: 'slug-index',
        KeyConditionExpression: 'slug = :slug',
        ExpressionAttributeValues: { ':slug': id },
        Limit: 1,
      }));
      item = bySlug.Items?.[0] as Record<string, unknown> | undefined;
    }

    if (!item) return error('Incidente no encontrado', 404);
    if (item.retiredAt) return ok(toRetiredNotice(item), 410);
    return ok(toPublicDetail(item));
  } catch (err) {
    console.error('getIncident error:', err instanceof Error ? err.name : 'unknown');
    return error('Error interno del servidor', 500);
  }
};
