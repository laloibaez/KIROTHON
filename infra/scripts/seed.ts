/**
 * Seed script: inserta 30 reportes de demo en DynamoDB
 * Uso: TABLE_NAME=alertanino-reports npx tsx scripts/seed.ts
 */
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand } from '@aws-sdk/lib-dynamodb';
import { randomUUID } from 'crypto';

const TABLE_NAME = process.env.TABLE_NAME || 'alertanino-reports';
const REGION = process.env.REGION || 'us-east-1';

const client = DynamoDBDocumentClient.from(new DynamoDBClient({ region: REGION }));

// Coordenadas realistas de Chiclayo y alrededores
const ZONES = [
  { name: 'Centro Chiclayo', lat: -6.7714, lng: -79.8409 },
  { name: 'Urb. Rázuri', lat: -6.7692, lng: -79.8477 },
  { name: 'Av. Balta', lat: -6.7731, lng: -79.8428 },
  { name: 'La Victoria', lat: -6.7641, lng: -79.8372 },
  { name: 'Pimentel', lat: -6.8362, lng: -79.9345 },
  { name: 'Leonardo Ortiz', lat: -6.7615, lng: -79.8291 },
  { name: 'Reque', lat: -6.8689, lng: -79.8142 },
  { name: 'Monsefú', lat: -6.8785, lng: -79.8734 },
  { name: 'Ferreñafe', lat: -6.6382, lng: -79.7919 },
  { name: 'Pomalca', lat: -6.6952, lng: -79.7698 },
];

const REPORTS = [
  {
    description: 'La Av. Bolognesi está completamente inundada. El agua llega a los 50 cm. Varios vehículos varados.',
    type: 'inundacion', urgency: 4,
    summary: 'Av. Bolognesi inundada 50cm, vehículos varados',
  },
  {
    description: 'Familia de 5 personas atrapada en vivienda, primer piso inundado. Piden rescate urgente.',
    type: 'persona_en_riesgo', urgency: 5,
    summary: 'Familia atrapada primer piso inundado — rescate urgente',
  },
  {
    description: 'Puente sobre acequia en Urb. Rázuri presenta grietas visibles y hundimiento en un extremo.',
    type: 'puente_dañado', urgency: 4,
    summary: 'Puente con grietas y hundimiento — cierre recomendado',
  },
  {
    description: 'Calle cortada por derrumbe de muro. Imposible circular. Riesgo de colapso adicional.',
    type: 'corte_vial', urgency: 3,
    summary: 'Corte vial por derrumbe de muro',
  },
  {
    description: 'Agua de lluvia acumulada en intersección, profundidad aproximada 30cm. Tráfico detenido.',
    type: 'inundacion', urgency: 3,
    summary: 'Acumulación 30cm en intersección, tráfico detenido',
  },
  {
    description: 'Adulto mayor solo, casa anegada, no puede salir. Necesita ayuda médica también.',
    type: 'persona_en_riesgo', urgency: 5,
    summary: 'Adulto mayor atrapado, requiere ayuda médica urgente',
  },
  {
    description: 'El canal de irrigación desbordó hacia la calle principal. Lodo y basura acumulados.',
    type: 'inundacion', urgency: 4,
    summary: 'Canal desbordado, lodo en calle principal',
  },
  {
    description: 'Poste eléctrico caído en la vía. Cables en contacto con agua empozada. Peligro alto.',
    type: 'corte_vial', urgency: 5,
    summary: 'Poste caído con cables en agua empozada — peligro alto',
  },
  {
    description: 'Zona anegada frente al mercado. Comerciantes con daños. Agua ingresó a locales.',
    type: 'inundacion', urgency: 3,
    summary: 'Mercado anegado, daños en locales comerciales',
  },
  {
    description: 'Niño de aproximadamente 8 años perdido en zona inundada cerca del parque principal.',
    type: 'persona_en_riesgo', urgency: 5,
    summary: 'Niño perdido en zona inundada cerca del parque',
  },
  {
    description: 'La carretera Chiclayo-Pimentel bloqueada por acumulación de lodo y piedras en km 5.',
    type: 'corte_vial', urgency: 4,
    summary: 'Carretera Chiclayo-Pimentel bloqueada km 5',
  },
  {
    description: 'Grietas en paredes de viviendas por saturación del suelo. 3 casas en riesgo de colapso.',
    type: 'otro', urgency: 4,
    summary: 'Grietas estructurales en 3 viviendas, suelo saturado',
  },
  {
    description: 'Acequia principal desbordada. Inundó 15 viviendas del sector. Familias evacuando.',
    type: 'inundacion', urgency: 4,
    summary: 'Acequia desbordada inundó 15 viviendas, evacuación',
  },
  {
    description: 'Puente peatonal sobre canal presenta hundimiento. Vecinos lo usan a pesar del riesgo.',
    type: 'puente_dañado', urgency: 3,
    summary: 'Puente peatonal hundido, vecinos siguen usándolo',
  },
  {
    description: 'Aguas residuales mezcladas con lluvia inundaron parque infantil y zona de juegos.',
    type: 'inundacion', urgency: 3,
    summary: 'Parque infantil inundado con aguas residuales',
  },
  {
    description: 'Señora embarazada atrapada en casa inundada, necesita evacuación urgente.',
    type: 'persona_en_riesgo', urgency: 5,
    summary: 'Embarazada atrapada en casa inundada — evacuación urgente',
  },
  {
    description: 'Talud de tierra cedió sobre viviendas. 2 familias evacuaron. Riesgo de más deslizamientos.',
    type: 'otro', urgency: 4,
    summary: 'Deslizamiento de talud sobre viviendas, 2 familias evacuadas',
  },
  {
    description: 'Colapso parcial de pista por socavamiento. Vehículo de carga cayó en hoyo.',
    type: 'corte_vial', urgency: 4,
    summary: 'Socavamiento colapsa pista, vehículo atrapado',
  },
  {
    description: 'Agua llega a 20cm en viviendas de zona baja. Vecinos piden bomba extractora.',
    type: 'inundacion', urgency: 2,
    summary: 'Inundación 20cm en zona baja, piden extracción de agua',
  },
  {
    description: 'Tramo de Av. Chinchaysuyo con agua estancada hace 3 días. Mosquitos y malos olores.',
    type: 'inundacion', urgency: 2,
    summary: 'Agua estancada 3 días en Av. Chinchaysuyo',
  },
  {
    description: 'Viviendas de material precario colapsaron por lluvia. 3 familias sin techo.',
    type: 'otro', urgency: 5,
    summary: '3 familias sin techo tras colapso de viviendas',
  },
  {
    description: 'Ruta de acceso a colegio bloqueada. Niños no pueden llegar. Puerta principal inundada.',
    type: 'corte_vial', urgency: 2,
    summary: 'Colegio inaccesible por inundación en acceso',
  },
  {
    description: 'Daños en la infraestructura de la posta médica. Acceso por agua dificultado.',
    type: 'otro', urgency: 3,
    summary: 'Posta médica con acceso inundado y daños',
  },
  {
    description: 'Se observa desborde del río Reque. Nivel sube rápidamente. Alerta para zonas aledañas.',
    type: 'inundacion', urgency: 5,
    summary: 'Río Reque desbordado, nivel sube rápidamente',
  },
  {
    description: 'Transformador eléctrico bajo el agua. Zona sin luz desde anoche. Riesgo eléctrico.',
    type: 'otro', urgency: 4,
    summary: 'Transformador inundado, zona sin luz y riesgo eléctrico',
  },
  {
    description: 'Losa deportiva inundada, utilizada como refugio temporal por vecinos damnificados.',
    type: 'otro', urgency: 2,
    summary: 'Losa deportiva con damnificados, se usa como refugio',
  },
  {
    description: 'Fuga de agua potable por tubería rota en medio de calle inundada. Desperdicio masivo.',
    type: 'otro', urgency: 2,
    summary: 'Tubería rota con fuga de agua potable en calle inundada',
  },
  {
    description: 'Puente carrozable sobre La Leche presenta socavamiento visible en uno de sus pilares.',
    type: 'puente_dañado', urgency: 5,
    summary: 'Pilar de puente socavado — riesgo de colapso inminente',
  },
  {
    description: 'Zona industrial anegada. Empresas reportan daños. Vías de acceso cortadas.',
    type: 'inundacion', urgency: 3,
    summary: 'Zona industrial anegada, acceso cortado',
  },
  {
    description: 'Deslizamiento en talud de carretera. Un vehículo quedó parcialmente cubierto de lodo.',
    type: 'corte_vial', urgency: 4,
    summary: 'Deslizamiento en carretera, vehículo cubierto de lodo',
  },
];

async function seed() {
  console.log(`Insertando ${REPORTS.length} reportes en tabla ${TABLE_NAME}...`);

  const now = Date.now();
  const statuses = ['new', 'classified', 'attended', 'resolved'];

  for (let i = 0; i < REPORTS.length; i++) {
    const report = REPORTS[i];
    const zone = ZONES[i % ZONES.length];
    const minutesAgo = Math.floor(Math.random() * 180); // hasta 3 horas atrás
    const createdAt = new Date(now - minutesAgo * 60000).toISOString();
    const statusIdx = i < 15 ? 1 : i < 22 ? 2 : i < 27 ? 3 : 0; // mix de estados

    const item = {
      reportId: randomUUID(),
      createdAt,
      updatedAt: createdAt,
      description: report.description,
      latitude: zone.lat + (Math.random() - 0.5) * 0.02,
      longitude: zone.lng + (Math.random() - 0.5) * 0.02,
      photoKey: null,
      status: statuses[statusIdx],
      type: report.type,
      urgency: report.urgency,
      summary: report.summary,
    };

    await client.send(new PutCommand({ TableName: TABLE_NAME, Item: item }));
    console.log(`  [${i + 1}/${REPORTS.length}] ${zone.name}: ${report.type} (urgency ${report.urgency})`);
  }

  console.log('✅ Seed completado!');
}

seed().catch(console.error);
