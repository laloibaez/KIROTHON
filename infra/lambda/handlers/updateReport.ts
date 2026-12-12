import { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { ddb, TABLE_NAME } from '../utils/dynamo';
import { ok, error } from '../utils/response';
import { getCaller } from '../trama/auth';

const VALID_STATUSES = ['attended', 'resolved'];

export const handler = async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> => {
  try {
    // Con cuentas ciudadanas en el mismo User Pool, el autorizador JWT ya no basta:
    // esta ruta heredada de autoridades queda limitada al grupo de administración.
    const caller = getCaller(event);
    if (!caller) return error('Necesitas iniciar sesión.', 401);
    if (!caller.isAdmin) return error('Tu cuenta no tiene permisos para esta acción.', 403);

    const reportId = event.pathParameters?.id;
    if (!reportId) return error('reportId es requerido', 400);

    let body: Record<string, unknown>;
    try {
      body = JSON.parse(event.body || '{}');
    } catch {
      return error('Body JSON inválido', 400);
    }

    const { status, createdAt } = body as { status?: string; createdAt?: string };

    if (!status || !VALID_STATUSES.includes(status)) {
      return error(`status debe ser uno de: ${VALID_STATUSES.join(', ')}`, 400);
    }

    // createdAt es el Sort Key de DynamoDB — es obligatorio para identificar el ítem
    if (!createdAt || typeof createdAt !== 'string') {
      return error('createdAt es requerido para identificar el reporte', 400);
    }

    const now = new Date().toISOString();

    const result = await ddb.send(new UpdateCommand({
      TableName: TABLE_NAME,
      Key: { reportId, createdAt },
      // Verificar que el ítem existe antes de actualizar
      ConditionExpression: 'attribute_exists(reportId)',
      UpdateExpression: 'SET #s = :s, updatedAt = :u',
      ExpressionAttributeNames: { '#s': 'status' },
      ExpressionAttributeValues: { ':s': status, ':u': now },
      ReturnValues: 'ALL_NEW',
    }));

    return ok(result.Attributes);
  } catch (err: unknown) {
    // ConditionalCheckFailedException = el reporte no existe
    if (err instanceof Error && err.name === 'ConditionalCheckFailedException') {
      return error('Reporte no encontrado', 404);
    }
    console.error('updateReport error:', err);
    return error('Error interno del servidor', 500);
  }
};
