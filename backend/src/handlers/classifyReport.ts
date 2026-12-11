import { DynamoDBDocumentClient, GetCommand, UpdateCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { BedrockRuntimeClient, InvokeModelCommand } from '@aws-sdk/client-bedrock-runtime';
import { SNSClient, PublishCommand } from '@aws-sdk/client-sns';

const region = process.env.REGION || 'us-east-1';
const TABLE_NAME = process.env.TABLE_NAME!;
const ALERT_TOPIC_ARN = process.env.ALERT_TOPIC_ARN!;

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({ region }));
const bedrock = new BedrockRuntimeClient({ region });
const sns = new SNSClient({ region });

interface ClassifyEvent {
  reportId: string;
  createdAt: string;
}

type ReportType = 'inundacion' | 'puente_dañado' | 'persona_en_riesgo' | 'corte_vial' | 'otro';

interface Classification {
  type: ReportType;
  urgency: number;
  summary: string;
}

const MODEL_ID = 'anthropic.claude-3-haiku-20240307-v1:0';

const VALID_TYPES: ReportType[] = ['inundacion', 'puente_dañado', 'persona_en_riesgo', 'corte_vial', 'otro'];

/**
 * Extrae el primer bloque JSON completo y balanceado de un string.
 * Más robusto que un regex simple porque maneja llaves anidadas y strings con caracteres especiales.
 */
function extractFirstJson(text: string): string | null {
  const start = text.indexOf('{');
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escape = false;

  for (let i = start; i < text.length; i++) {
    const ch = text[i];

    if (escape) { escape = false; continue; }
    if (ch === '\\' && inString) { escape = true; continue; }
    if (ch === '"') { inString = !inString; continue; }
    if (inString) continue;

    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

async function classifyWithBedrock(description: string): Promise<Classification> {
  const prompt = `Eres un sistema de clasificación de emergencias para el Fenómeno El Niño en Perú.
Clasifica el siguiente reporte de un ciudadano y responde ÚNICAMENTE con un JSON válido, sin texto adicional, sin markdown, sin explicaciones.

Reporte: "${description.replace(/"/g, "'")}"

Responde exactamente con este JSON (sin comillas extras alrededor, sin bloques de código):
{"type":"TIPO","urgency":NUMERO,"summary":"RESUMEN"}

Donde:
- TIPO es exactamente uno de: inundacion, puente_dañado, persona_en_riesgo, corte_vial, otro
- NUMERO es un entero del 1 al 5 (5=riesgo de vida, 4=crítico, 3=severo, 2=moderado, 1=informativo)
- RESUMEN es texto en español de máximo 80 caracteres

Ejemplos de respuesta válida:
{"type":"inundacion","urgency":3,"summary":"Calle inundada 40cm, tráfico detenido"}
{"type":"persona_en_riesgo","urgency":5,"summary":"Familia atrapada en techo, agua 1 metro"}`;

  const payload = {
    anthropic_version: 'bedrock-2023-05-31',
    max_tokens: 300,
    temperature: 0,
    messages: [{ role: 'user', content: prompt }],
  };

  const response = await bedrock.send(new InvokeModelCommand({
    modelId: MODEL_ID,
    contentType: 'application/json',
    accept: 'application/json',
    body: JSON.stringify(payload),
  }));

  const responseText = new TextDecoder().decode(response.body);
  const responseData = JSON.parse(responseText) as {
    content: Array<{ text: string }>;
  };
  const content = responseData.content[0].text.trim();

  const jsonStr = extractFirstJson(content);
  if (!jsonStr) {
    throw new Error(`No se pudo extraer JSON de: ${content.substring(0, 200)}`);
  }

  const result = JSON.parse(jsonStr) as {
    type?: string;
    urgency?: unknown;
    summary?: string;
  };

  const type: ReportType = VALID_TYPES.includes(result.type as ReportType)
    ? (result.type as ReportType)
    : 'otro';

  const urgencyRaw = typeof result.urgency === 'string'
    ? parseInt(result.urgency)
    : Number(result.urgency);
  const urgency = isNaN(urgencyRaw) ? 3 : Math.max(1, Math.min(5, Math.round(urgencyRaw)));

  const summary = (result.summary || description.substring(0, 80)).substring(0, 80);

  return { type, urgency, summary };
}

async function checkClusterAlert(): Promise<void> {
  // Consultar reportes críticos (urgency 4 y 5) en los últimos 30 minutos
  const thirtyMinAgo = new Date(Date.now() - 30 * 60 * 1000).toISOString();

  const criticalReports: Record<string, unknown>[] = [];

  for (const urgency of [4, 5]) {
    const result = await ddb.send(new QueryCommand({
      TableName: TABLE_NAME,
      IndexName: 'urgency-createdAt-index',
      KeyConditionExpression: 'urgency = :u AND createdAt >= :t',
      ExpressionAttributeValues: { ':u': urgency, ':t': thirtyMinAgo },
    }));
    criticalReports.push(...((result.Items || []) as Record<string, unknown>[]));
  }

  if (criticalReports.length < 3) return;

  const ids = criticalReports.map(r => String(r.reportId)).slice(0, 10).join(', ');
  const message = [
    '🚨 ALERTA AlertaNiño — Clúster de incidentes críticos detectado',
    '',
    `Se han reportado ${criticalReports.length} incidentes de urgencia alta (4-5) en los últimos 30 minutos en Chiclayo.`,
    '',
    `IDs de reportes: ${ids}${criticalReports.length > 10 ? ' ...' : ''}`,
    '',
    'Por favor coordinen la respuesta de emergencia inmediatamente.',
    '',
    'Sistema AlertaNiño — Hackathon Kirothon 2026',
  ].join('\n');

  await sns.send(new PublishCommand({
    TopicArn: ALERT_TOPIC_ARN,
    Subject: `🚨 AlertaNiño — ${criticalReports.length} incidentes críticos en Chiclayo`,
    Message: message,
  }));

  console.log(`Alerta SNS enviada: ${criticalReports.length} reportes críticos`);
}

export const handler = async (event: ClassifyEvent): Promise<void> => {
  const { reportId, createdAt } = event;

  if (!reportId || !createdAt) {
    console.error('classifyReport: reportId o createdAt faltante en el evento', event);
    return;
  }

  console.log(`Clasificando reporte ${reportId}`);

  // Obtener el reporte
  const getResult = await ddb.send(new GetCommand({
    TableName: TABLE_NAME,
    Key: { reportId, createdAt },
  }));

  if (!getResult.Item) {
    console.error(`Reporte ${reportId} no encontrado en DynamoDB`);
    return;
  }

  const { description } = getResult.Item as { description: string };

  let classification: Classification;

  try {
    classification = await classifyWithBedrock(description);
    console.log(`Bedrock clasificó: type=${classification.type}, urgency=${classification.urgency}`);
  } catch (err) {
    console.error('Error en Bedrock, usando valores por defecto:', err);
    classification = {
      type: 'otro',
      urgency: 3,
      summary: 'Pendiente de clasificación automática',
    };
  }

  // Actualizar DynamoDB con la clasificación
  await ddb.send(new UpdateCommand({
    TableName: TABLE_NAME,
    Key: { reportId, createdAt },
    UpdateExpression: 'SET #s = :s, #t = :t, urgency = :u, summary = :sum, updatedAt = :now',
    ExpressionAttributeNames: { '#s': 'status', '#t': 'type' },
    ExpressionAttributeValues: {
      ':s': 'classified',
      ':t': classification.type,
      ':u': classification.urgency,
      ':sum': classification.summary,
      ':now': new Date().toISOString(),
    },
  }));

  console.log(`Reporte ${reportId} clasificado y guardado`);

  // Evaluar clúster de alerta solo para urgencias altas
  if (classification.urgency >= 4) {
    try {
      await checkClusterAlert();
    } catch (err) {
      console.error('Error evaluando clúster de alerta:', err);
    }
  }
};
