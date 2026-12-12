/**
 * POST /authority/reports/{id}/seen — PRIVADO (JWT + trama-autoridad o trama-admin, comprobado aquí).
 * Cuerpo: { createdAt } (la clave de ordenación del reporte).
 * Guarda `firstSeenAt` la PRIMERA vez que una autoridad abre el detalle. No cambia `updatedAt`
 * (la clasificación automática usa ese campo para no pisar ediciones) y nunca se sobrescribe.
 * Respuesta: { reportId, firstSeenAt, alreadySeen }
 */
import { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { GetCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { ddb, TABLE_NAME } from '../utils/dynamo';
import { ok, error } from '../utils/response';
import { getCaller, isStaff, callerName } from '../trama/auth';

const ID_RE = /^[0-9a-f-]{36}$/i;
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;

export const handler = async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> => {
  const caller = getCaller(event);
  if (!caller) return error('Necesitas iniciar sesión.', 401);
  if (!isStaff(caller)) return error('Tu cuenta no tiene permisos para esta acción.', 403);
  const reportId = event.pathParameters?.id ?? '';
  let createdAt = '';
  try { createdAt = String((JSON.parse(event.body || '{}') as { createdAt?: unknown }).createdAt ?? ''); } catch { return error('El cuerpo no es JSON válido', 400); }
  if (!ID_RE.test(reportId) || !ISO_RE.test(createdAt)) return error('Falta el id del reporte o su createdAt', 400);
  const now = new Date().toISOString();
  try {
    await ddb.send(new UpdateCommand({
      TableName: TABLE_NAME,
      Key: { reportId, createdAt },
      UpdateExpression: 'SET firstSeenAt = :now, firstSeenBy = :by',
      ConditionExpression: 'attribute_exists(reportId) AND attribute_not_exists(firstSeenAt)',
      ExpressionAttributeValues: { ':now': now, ':by': callerName(event, caller) },
    }));
    return ok({ reportId, firstSeenAt: now, alreadySeen: false });
  } catch (e) {
    if (!(e instanceof Error && e.name === 'ConditionalCheckFailedException')) {
      console.error('reportSeen error:', e instanceof Error ? e.name : 'unknown');
      return error('Error interno del servidor', 500);
    }
  }
  // La condición falló: o no existe el reporte, o ya estaba visto.
  try {
    const cur = (await ddb.send(new GetCommand({ TableName: TABLE_NAME, Key: { reportId, createdAt }, ProjectionExpression: 'firstSeenAt' }))).Item as { firstSeenAt?: string } | undefined;
    if (!cur) return error('No existe ese reporte', 404);
    return ok({ reportId, firstSeenAt: cur.firstSeenAt ?? null, alreadySeen: true });
  } catch {
    return error('Error interno del servidor', 500);
  }
};
