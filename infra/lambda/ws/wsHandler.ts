/**
 * WebSocket del panel de autoridades (API Gateway WebSocket). Una sola Lambda para las rutas:
 *   $connect     valida el token de Cognito (query ?token=), el grupo y el origen; guarda la conexión.
 *   $disconnect  borra la conexión.
 *   $default     responde "pong" a los "ping" del cliente (mantiene viva la conexión).
 *
 * Responder distinto de 2xx en $connect hace que API Gateway rechace la conexión.
 * El token viaja en la URL porque el navegador no puede poner cabeceras en un WebSocket;
 * el ID token dura 1 h y esta API no registra la URL.
 */
import type { APIGatewayProxyWebsocketEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { CognitoJwtVerifier } from 'aws-jwt-verify';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand, DeleteCommand } from '@aws-sdk/lib-dynamodb';
import { parseGroups } from '../trama/auth';

const REGION = process.env.REGION || 'us-east-2';
const TABLE = process.env.CONNECTIONS_TABLE_NAME!;
const ADMIN_GROUP = process.env.ADMIN_GROUP || 'trama-admin';
const AUTHORITY_GROUP = process.env.AUTHORITY_GROUP || 'trama-autoridad';
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
const CONNECTION_TTL_S = 2 * 60 * 60;

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({ region: REGION }));
let verifier: ReturnType<typeof CognitoJwtVerifier.create> | null = null;
const getVerifier = () => (verifier ??= CognitoJwtVerifier.create({
  userPoolId: process.env.USER_POOL_ID!, tokenUse: 'id', clientId: process.env.USER_POOL_CLIENT_ID!,
}));

const res = (statusCode: number, body = ''): APIGatewayProxyResultV2 => ({ statusCode, body });
const header = (e: APIGatewayProxyWebsocketEventV2, name: string) => {
  const h = (e as unknown as { headers?: Record<string, string> }).headers ?? {};
  const k = Object.keys(h).find(x => x.toLowerCase() === name.toLowerCase());
  return k ? h[k] : undefined;
};

export const handler = async (event: APIGatewayProxyWebsocketEventV2): Promise<APIGatewayProxyResultV2> => {
  const { routeKey, connectionId } = event.requestContext;

  if (routeKey === '$disconnect') {
    await ddb.send(new DeleteCommand({ TableName: TABLE, Key: { connectionId } })).catch(() => undefined);
    return res(200);
  }

  if (routeKey === '$connect') {
    const origin = header(event, 'origin');
    if (origin && ALLOWED_ORIGINS.length && !ALLOWED_ORIGINS.includes(origin)) return res(403, 'Origen no permitido');
    const token = (event as unknown as { queryStringParameters?: Record<string, string> }).queryStringParameters?.token;
    if (!token) return res(401, 'Falta el token');
    let claims: Record<string, unknown>;
    try { claims = (await getVerifier().verify(token)) as unknown as Record<string, unknown>; }
    catch { return res(401, 'Token inválido o vencido'); }
    const groups = parseGroups(claims['cognito:groups']);
    if (!groups.includes(ADMIN_GROUP) && !groups.includes(AUTHORITY_GROUP)) return res(403, 'Sin permisos');
    await ddb.send(new PutCommand({
      TableName: TABLE,
      Item: {
        connectionId, role: 'staff', sub: String(claims.sub), connectedAt: new Date().toISOString(),
        expiresAt: Math.floor(Date.now() / 1000) + CONNECTION_TTL_S,
      },
    }));
    return res(200);
  }

  // $default: el cliente envía {"action":"ping"}; API Gateway no responde solo.
  return res(200, JSON.stringify({ type: 'pong' }));
};
