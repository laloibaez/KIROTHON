/**
 * GET /api/incidents/{id}
 * Ficha pública completa de un incidente.
 *
 * {id} puede ser incidentId o slug.
 *
 * Respuesta:
 *   El incidente completo con sources, citizenObservations (publicables) e history.
 *   Las observaciones con isSimulated=true se etiquetan pero se incluyen.
 *   Los campos privados (IP, deviceId, etc.) no se devuelven.
 */
import { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { GetCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { ddb, INCIDENTS_TABLE } from '../utils/incidentsDynamo';
import { ok, error } from '../utils/response';

export const handler = async (
  event: APIGatewayProxyEventV2
): Promise<APIGatewayProxyResultV2> => {
  try {
    const id = event.pathParameters?.id;
    if (!id) return error('ID requerido', 400);

    const decoded = decodeURIComponent(id);

    // Intentar por clave primaria directa (incidentId)
    let item: Record<string, unknown> | undefined;
    const direct = await ddb.send(new GetCommand({
      TableName: INCIDENTS_TABLE,
      Key: { incidentId: decoded },
    }));

    if (direct.Item) {
      item = direct.Item as Record<string, unknown>;
    } else {
      // Fallback: buscar por slug usando GSI slug-index
      const bySlug = await ddb.send(new QueryCommand({
        TableName: INCIDENTS_TABLE,
        IndexName: 'slug-index',
        KeyConditionExpression: 'slug = :slug',
        ExpressionAttributeValues: { ':slug': decoded },
        Limit: 1,
      }));
      item = (bySlug.Items?.[0]) as Record<string, unknown> | undefined;
    }

    if (!item) return error('Incidente no encontrado', 404);

    // Filtrar campos privados antes de devolver
    const { _privateNotes, _deviceId, _ip, ...publicItem } = item as {
      _privateNotes?: unknown;
      _deviceId?: unknown;
      _ip?: unknown;
      [key: string]: unknown;
    };

    return ok(publicItem);
  } catch (err) {
    console.error('getIncident error:', err);
    return error('Error interno del servidor', 500);
  }
};
