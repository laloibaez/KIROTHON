/**
 * Tabla separada para incidentes consolidados de Trama.
 * Se mantiene independiente de la tabla de reportes ciudadanos existente.
 */
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

const client = new DynamoDBClient({ region: process.env.REGION || 'us-east-1' });
export const ddb = DynamoDBDocumentClient.from(client);

/** Tabla de incidentes consolidados */
export const INCIDENTS_TABLE = process.env.INCIDENTS_TABLE_NAME!;
