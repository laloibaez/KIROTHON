import { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { PutCommand } from '@aws-sdk/lib-dynamodb';
import { LambdaClient, InvokeCommand } from '@aws-sdk/client-lambda';
import { randomUUID } from 'crypto';
import { ddb, TABLE_NAME } from '../utils/dynamo';
import { ok, error } from '../utils/response';

const lambdaClient = new LambdaClient({ region: process.env.REGION || 'us-east-1' });

export const handler = async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> => {
  try {
    const body = JSON.parse(event.body || '{}');
    const { description, latitude, longitude, photoKey } = body;

    if (!description || description.length < 1 || description.length > 500) {
      return error('description es requerida y debe tener entre 1 y 500 caracteres', 400);
    }
    if (typeof latitude !== 'number' || typeof longitude !== 'number') {
      return error('latitude y longitude son requeridos y deben ser números', 400);
    }

    const now = new Date().toISOString();
    const reportId = randomUUID();

    const item = {
      reportId,
      createdAt: now,
      updatedAt: now,
      description,
      latitude,
      longitude,
      photoKey: photoKey || null,
      status: 'new',
      type: null,
      urgency: null,
      summary: null,
    };

    await ddb.send(new PutCommand({ TableName: TABLE_NAME, Item: item }));

    // Invocar clasificación de forma asíncrona (no espera respuesta)
    const classifyFunctionName = process.env.CLASSIFY_FUNCTION_NAME;
    if (classifyFunctionName) {
      await lambdaClient.send(new InvokeCommand({
        FunctionName: classifyFunctionName,
        InvocationType: 'Event', // async
        Payload: Buffer.from(JSON.stringify({ reportId, createdAt: now })),
      }));
    }

    return ok({ reportId, status: 'new', createdAt: now }, 201);
  } catch (err) {
    console.error('createReport error:', err);
    return error('Error interno del servidor', 500);
  }
};
