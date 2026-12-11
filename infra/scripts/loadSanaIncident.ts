/**
 * loadSanaIncident.ts
 * Carga idempotente del incidente de Saña (COEN-INDECI n.º 1222).
 *
 * Uso:
 *   INCIDENTS_TABLE_NAME=trama-incidents \
 *   REGION=us-east-2 \
 *   npx tsx scripts/loadSanaIncident.ts
 *
 * Idempotencia: usa PutCommand con ConditionExpression para no sobrescribir
 * si el incidente ya existe. Una segunda ejecución devuelve ConditionalCheckFailed
 * y lo ignora (no crea duplicados).
 *
 * Fuente: Reporte Preliminar n.º 1222, COEN-INDECI, 7 dic 2026
 * https://portal.indeci.gob.pe/emergencias/reporte-preliminar-n-1222-7-12-2026-coen-indeci-1130-horas-lluvias-intensas-en-el-distrito-de-sana-lambayeque/
 */
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand } from '@aws-sdk/lib-dynamodb';

const TABLE = process.env.INCIDENTS_TABLE_NAME ?? 'trama-incidents';
const REGION = process.env.REGION ?? 'us-east-2';
const client = DynamoDBDocumentClient.from(new DynamoDBClient({ region: REGION }));

// ─── Datos del incidente Saña ─────────────────────────────────────────────────
// ID estable derivado de distrito + fecha del evento (nunca cambia entre cargas)
const INCIDENT_ID = 'sana-2026-12-07';

const incident = {
  // ── Claves ──
  incidentId: INCIDENT_ID,
  slug:       INCIDENT_ID,

  // ── Clasificación ──
  category:   'emergencia',
  status:     'sin_datos',    // Sin actualización de estado posterior en la fuente
  backing:    'registro_oficial',

  // ── Geografía ──
  title:         'Lluvias intensas — Saña',
  district:      'Saña',
  province:      'Chiclayo',
  departamento:  'Lambayeque',
  lat:           -6.8977,
  lng:           -79.5945,
  locationLabel: 'Distrito de Saña, provincia de Chiclayo, Lambayeque',

  // ── Fechas separadas ──
  eventDate:   '2026-12-07T11:30:00-05:00',  // Fecha del evento registrado
  publishedAt: '2026-12-07T14:00:00-05:00',  // Primera publicación en Trama
  retrievedAt: '2026-12-11T08:00:00-05:00',  // Última consulta a la fuente

  // ── Contenido ──
  summary: 'Lluvias intensas registradas en el distrito de Saña el 7 de diciembre de 2026. ' +
           'El reporte COEN-INDECI n.º 1222 documenta el evento con afectaciones en viviendas y vías.',

  whatIsHappening:
    'Se registraron lluvias de alta intensidad en Saña. El COEN-INDECI emitió el reporte ' +
    'preliminar n.º 1222 a las 11:30 horas del 7 de diciembre. ' +
    'No hay actualización de estado posterior en la fuente oficial consultada.',

  illustrationLabel: 'Ilustración simulada — sin foto de campo disponible',

  // ── Referencia COEN ──
  coenRef: 'Reporte COEN-INDECI n.º 1222',
  coenUrl:
    'https://portal.indeci.gob.pe/emergencias/reporte-preliminar-n-1222-7-12-2026-coen-indeci-1130-horas-lluvias-intensas-en-el-distrito-de-sana-lambayeque/',

  // ── Fuentes oficiales ──
  sources: [
    {
      id:          'src-coen-1222',
      institution: 'COEN-INDECI',
      title:       'Reporte Preliminar n.º 1222 — Lluvias intensas en el distrito de Saña, Lambayeque',
      url:
        'https://portal.indeci.gob.pe/emergencias/reporte-preliminar-n-1222-7-12-2026-coen-indeci-1130-horas-lluvias-intensas-en-el-distrito-de-sana-lambayeque/',
      date:        '2026-12-07T11:30:00-05:00',
      publishedAt: '2026-12-07T12:00:00-05:00',
      retrievedAt: '2026-12-11T08:00:00-05:00',
      description:
        'Reporte preliminar del COEN-INDECI que documenta lluvias intensas en el distrito ' +
        'de Saña, provincia de Chiclayo, departamento de Lambayeque. ' +
        'Registra el n.º de reporte 1222 y la hora de emisión.',
      isSimulated:  false,
      recordType:   'oficial_archivado',  // etiqueta de procedencia
    },
  ],

  // ── Evidencia ciudadana (observaciones simuladas, marcadas) ──
  citizenObservations: [
    {
      id:          'obs-sana-01',
      author:      'Vecino A (simulado)',
      date:        '2026-12-07T13:15:00-05:00',
      text:        'La calle principal estuvo anegada durante la tarde. El agua bajó hacia el mediodía siguiente.',
      isSimulated: true,
    },
    {
      id:          'obs-sana-02',
      author:      'Vecino B (simulado)',
      date:        '2026-12-08T09:00:00-05:00',
      text:        'Algunos caminos de acceso a la zona agrícola quedaron intransitables por acumulación de barro.',
      isSimulated: true,
    },
  ],

  relatedIncidentIds: [] as string[],

  // ── Historial ──
  history: [
    { date: '2026-12-07T11:30:00-05:00', event: 'COEN-INDECI emite reporte preliminar n.º 1222.' },
    { date: '2026-12-07T14:00:00-05:00', event: 'Incidente publicado en Trama a partir del reporte oficial.' },
    { date: '2026-12-08T09:00:00-05:00', event: 'Se añaden dos observaciones ciudadanas simuladas.' },
    { date: '2026-12-11T08:00:00-05:00', event: 'Última consulta a la fuente oficial. Sin actualización de estado.' },
  ],

  // ── Metadatos de carga ──
  loadedAt: new Date().toISOString(),
  loadScript: 'loadSanaIncident.ts v1',
};

async function load() {
  console.log(`Tabla: ${TABLE} | Región: ${REGION}`);
  console.log(`Cargando incidente ${INCIDENT_ID}…`);

  try {
    await client.send(new PutCommand({
      TableName: TABLE,
      Item: incident,
      // No sobrescribe si ya existe (idempotencia)
      ConditionExpression: 'attribute_not_exists(incidentId)',
    }));
    console.log('✅ Incidente cargado correctamente.');
  } catch (e: unknown) {
    if (
      typeof e === 'object' &&
      e !== null &&
      'name' in e &&
      (e as { name: string }).name === 'ConditionalCheckFailedException'
    ) {
      console.log('ℹ️  El incidente ya existía. No se creó un duplicado.');
    } else {
      throw e;
    }
  }

  // ── Verificar idempotencia: segunda carga ─────────────────────────────────
  console.log('\nVerificando idempotencia (segunda carga)…');
  try {
    await client.send(new PutCommand({
      TableName: TABLE,
      Item: incident,
      ConditionExpression: 'attribute_not_exists(incidentId)',
    }));
    console.log('⚠️  Segunda carga insertó un registro — revisar condición.');
  } catch (e: unknown) {
    if (
      typeof e === 'object' &&
      e !== null &&
      'name' in e &&
      (e as { name: string }).name === 'ConditionalCheckFailedException'
    ) {
      console.log('✅ Segunda carga bloqueada correctamente. Un solo incidente en la tabla.');
    } else {
      throw e;
    }
  }
}

load().catch((e) => {
  console.error('Error en loadSanaIncident:', e);
  process.exit(1);
});
