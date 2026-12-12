import { DynamoDBDocumentClient, GetCommand, UpdateCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { BedrockRuntimeClient, InvokeModelCommand } from '@aws-sdk/client-bedrock-runtime';
import { SNSClient, PublishCommand } from '@aws-sdk/client-sns';

const region = process.env.REGION || 'us-east-2';
const TABLE_NAME = process.env.TABLE_NAME!;
const ALERT_TOPIC_ARN = process.env.ALERT_TOPIC_ARN!;

// USE_BEDROCK=true activa Claude 3 Haiku. Por defecto usa clasificador por reglas.
const USE_BEDROCK = process.env.USE_BEDROCK === 'true';
const MODEL_ID = 'anthropic.claude-3-haiku-20240307-v1:0';

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({ region }));
const sns = new SNSClient({ region });
// Bedrock client solo se inicializa si USE_BEDROCK está activo
const bedrock = USE_BEDROCK ? new BedrockRuntimeClient({ region }) : null;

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

const VALID_TYPES: ReportType[] = [
  'inundacion', 'puente_dañado', 'persona_en_riesgo', 'corte_vial', 'otro',
];

// ─── Clasificador por reglas (default, sin IA) ────────────────────────────────
// Detecta palabras clave en la descripción para asignar tipo y urgencia.
// Simple, determinista, costo cero.

const RULES: Array<{
  keywords: string[];
  type: ReportType;
  urgencyBoost: number;
}> = [
  { keywords: ['atrapado', 'atrapada', 'rescate', 'auxilio', 'socorro', 'herido', 'herida', 'fallecido'], type: 'persona_en_riesgo', urgencyBoost: 2 },
  { keywords: ['niño', 'bebe', 'embarazada', 'adulto mayor', 'anciano', 'discapacitado'], type: 'persona_en_riesgo', urgencyBoost: 1 },
  { keywords: ['puente', 'grietas', 'hundimiento', 'colapso', 'socavamiento', 'pilares'], type: 'puente_dañado', urgencyBoost: 1 },
  { keywords: ['calle cortada', 'vía cortada', 'bloqueada', 'derrumbe', 'deslizamiento', 'lodo'], type: 'corte_vial', urgencyBoost: 0 },
  { keywords: ['inundad', 'anegad', 'agua llega', 'desbord', 'acequia', 'canal', 'río', 'lluvia'], type: 'inundacion', urgencyBoost: 0 },
];

const URGENCY_KEYWORDS: Array<{ keywords: string[]; delta: number }> = [
  { keywords: ['riesgo de vida', 'peligro de muerte', 'urgente', 'emergencia', 'eléctrico', 'cables'], delta: 2 },
  { keywords: ['familia', 'familias', 'niños', 'personas atrapadas', 'sin salida'], delta: 1 },
  { keywords: ['50 cm', '1 metro', 'un metro', 'inundado totalmente', 'completamente'], delta: 1 },
  { keywords: ['informativo', 'aviso', 'poco', 'leve'], delta: -1 },
];

function classifyByRules(description: string): Classification {
  const lower = description.toLowerCase();

  // Detectar tipo
  let type: ReportType = 'otro';
  let urgencyBoost = 0;
  for (const rule of RULES) {
    if (rule.keywords.some(kw => lower.includes(kw))) {
      type = rule.type;
      urgencyBoost = rule.urgencyBoost;
      break;
    }
  }

  // Urgencia base por tipo
  const baseUrgency: Record<ReportType, number> = {
    persona_en_riesgo: 4,
    puente_dañado: 3,
    corte_vial: 3,
    inundacion: 3,
    otro: 2,
  };

  let urgency = baseUrgency[type] + urgencyBoost;

  // Ajuste por palabras clave de urgencia
  for (const { keywords, delta } of URGENCY_KEYWORDS) {
    if (keywords.some(kw => lower.includes(kw))) {
      urgency += delta;
    }
  }

  urgency = Math.max(1, Math.min(5, urgency));

  // Resumen: primeras 80 chars de la descripción, limpiando espacios
  const summary = description.trim().replace(/\s+/g, ' ').substring(0, 80);

  return { type, urgency, summary };
}

// ─── Clasificador Bedrock (activado con USE_BEDROCK=true) ─────────────────────

function extractFirstJson(text: string): string | null {
  const start = text.indexOf('{');
  if (start === -1) return null;
  let depth = 0, inString = false, escape = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (escape) { escape = false; continue; }
    if (ch === '\\' && inString) { escape = true; continue; }
    if (ch === '"') { inString = !inString; continue; }
    if (inString) continue;
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) return text.slice(start, i + 1); }
  }
  return null;
}

async function classifyWithBedrock(description: string): Promise<Classification> {
  if (!bedrock) throw new Error('Bedrock client no inicializado');

  const prompt = `Eres un sistema de clasificación de emergencias para el Fenómeno El Niño en Perú.
Clasifica el siguiente reporte y responde ÚNICAMENTE con un JSON válido, sin texto extra, sin markdown.

Reporte: "${description.replace(/"/g, "'")}"

Responde exactamente:
{"type":"TIPO","urgency":NUMERO,"summary":"RESUMEN"}

TIPO: inundacion | puente_dañado | persona_en_riesgo | corte_vial | otro
NUMERO: entero 1-5 (5=riesgo vida, 4=crítico, 3=severo, 2=moderado, 1=informativo)
RESUMEN: español, máx 80 caracteres`;

  const response = await bedrock.send(new InvokeModelCommand({
    modelId: MODEL_ID,
    contentType: 'application/json',
    accept: 'application/json',
    body: JSON.stringify({
      anthropic_version: 'bedrock-2023-05-31',
      max_tokens: 300,
      temperature: 0,
      messages: [{ role: 'user', content: prompt }],
    }),
  }));

  const responseData = JSON.parse(new TextDecoder().decode(response.body)) as {
    content: Array<{ text: string }>;
  };
  const jsonStr = extractFirstJson(responseData.content[0].text.trim());
  if (!jsonStr) throw new Error('No JSON en respuesta Bedrock');

  const result = JSON.parse(jsonStr) as { type?: string; urgency?: unknown; summary?: string };

  const type: ReportType = VALID_TYPES.includes(result.type as ReportType)
    ? (result.type as ReportType) : 'otro';
  const urgencyRaw = typeof result.urgency === 'string'
    ? parseInt(result.urgency) : Number(result.urgency);
  const urgency = isNaN(urgencyRaw) ? 3 : Math.max(1, Math.min(5, Math.round(urgencyRaw)));
  const summary = (result.summary || description.substring(0, 80)).substring(0, 80);

  return { type, urgency, summary };
}

// ─── Alerta SNS por clúster ───────────────────────────────────────────────────

async function checkClusterAlert(): Promise<void> {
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
  await sns.send(new PublishCommand({
    TopicArn: ALERT_TOPIC_ARN,
    Subject: `Trama — ${criticalReports.length} incidentes críticos en Chiclayo`,
    Message: [
      'ALERTA Trama — Clúster de incidentes críticos detectado',
      '',
      `Se han reportado ${criticalReports.length} incidentes de urgencia alta (4-5) en los últimos 30 minutos en Chiclayo.`,
      `IDs: ${ids}${criticalReports.length > 10 ? ' ...' : ''}`,
      '',
      'Por favor coordinen la respuesta de emergencia inmediatamente.',
      'Sistema Trama — Hackathon Kirothon 2026',
    ].join('\n'),
  }));

  console.log(`Alerta SNS enviada: ${criticalReports.length} reportes críticos`);
}

// ─── Escritura de la clasificación sin pisar lo editado a mano ────────────────

/**
 * Arma la actualización de la clasificación:
 *  - no toca `type` ni `urgency` si están en `manualFields` (los editó una persona);
 *  - solo pasa el estado a `classified` si sigue en `new` (no reabre atendidos, resueltos ni descartados);
 *  - escribe solo si `updatedAt` no cambió desde la lectura.
 * Devuelve null si no queda nada que escribir.
 */
export function classificationUpdate(item: Record<string, unknown>, c: Classification, by: 'ai' | 'rules', now: string) {
  const manual = new Set(Array.isArray(item.manualFields) ? (item.manualFields as string[]) : []);
  const names: Record<string, string> = {};
  const values: Record<string, unknown> = { ':now': now, ':sum': c.summary, ':by': by };
  const sets = ['summary = :sum', 'classifiedBy = :by', 'updatedAt = :now'];
  if (!manual.has('type')) { names['#t'] = 'type'; values[':t'] = c.type; sets.push('#t = :t'); }
  if (!manual.has('urgency')) { values[':u'] = c.urgency; sets.push('urgency = :u'); }
  if (item.status === 'new') { names['#s'] = 'status'; values[':s'] = 'classified'; sets.push('#s = :s'); }
  if (manual.has('type') && manual.has('urgency') && item.status !== 'new') return null;
  const hasPrev = typeof item.updatedAt === 'string';
  if (hasPrev) values[':prev'] = item.updatedAt;
  return {
    UpdateExpression: `SET ${sets.join(', ')}`,
    ConditionExpression: hasPrev ? 'updatedAt = :prev' : 'attribute_not_exists(updatedAt)',
    ExpressionAttributeNames: Object.keys(names).length ? names : undefined,
    ExpressionAttributeValues: values,
  };
}

// ─── Handler principal ────────────────────────────────────────────────────────

export const handler = async (event: ClassifyEvent): Promise<void> => {
  const { reportId, createdAt } = event;
  if (!reportId || !createdAt) {
    console.error('classifyReport: evento incompleto', event);
    return;
  }

  console.log(`Clasificando reporte ${reportId} | USE_BEDROCK=${USE_BEDROCK}`);

  const getResult = await ddb.send(new GetCommand({
    TableName: TABLE_NAME,
    Key: { reportId, createdAt },
  }));

  if (!getResult.Item) {
    console.error(`Reporte ${reportId} no encontrado`);
    return;
  }

  const { description } = getResult.Item as { description: string };
  let classification: Classification;
  let classifiedBy: 'ai' | 'rules' = 'rules';

  if (USE_BEDROCK) {
    try {
      classification = await classifyWithBedrock(description);
      classifiedBy = 'ai';
      console.log(`Bedrock clasificó: type=${classification.type}, urgency=${classification.urgency}`);
    } catch (err) {
      console.error('Error Bedrock, fallback a reglas:', err);
      classification = classifyByRules(description);
    }
  } else {
    classification = classifyByRules(description);
    console.log(`Reglas clasificaron: type=${classification.type}, urgency=${classification.urgency}`);
  }

  const item = getResult.Item as Record<string, unknown>;
  const update = classificationUpdate(item, classification, classifiedBy, new Date().toISOString());
  if (!update) {
    console.log(`Reporte ${reportId}: todo lo editable ya se cambió a mano; no se toca`);
    return;
  }
  try {
    await ddb.send(new UpdateCommand({ TableName: TABLE_NAME, Key: { reportId, createdAt }, ...update }));
  } catch (err) {
    // Alguien lo editó entre la lectura y la escritura: gana la edición manual.
    if (err instanceof Error && err.name === 'ConditionalCheckFailedException') { console.log(`Reporte ${reportId}: editado a mano durante la clasificación; se conserva la edición`); return; }
    throw err;
  }

  console.log(`Reporte ${reportId} guardado`);

  if (classification.urgency >= 4) {
    try {
      await checkClusterAlert();
    } catch (err) {
      console.error('Error evaluando clúster:', err);
    }
  }
};

