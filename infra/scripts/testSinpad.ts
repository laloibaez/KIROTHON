/**
 * testSinpad.ts
 * Prueba una consulta pequeña al servicio SINPAD de INDECI
 * para verificar si la capa es accesible antes de programar EventBridge.
 *
 * Uso:
 *   npx tsx scripts/testSinpad.ts
 *
 * La capa SINPAD cubre emergencias activas en Lambayeque.
 * Referencia: Plan_Proyecto_e_Implementacion_Trama.txt §7
 *
 * NOTA: EventBridge Scheduler solo se configura en CDK una vez confirmado
 * que esta consulta responde desde AWS (run this from a Lambda or EC2 first).
 */

const SINPAD_URL =
  'https://geosinpad.indeci.gob.pe/indeci/rest/services/Emergencias/' +
  'EMERGENCIAS_SINPAD/MapServer/0/query' +
  '?where=DEPARTAMENTO%3D%27LAMBAYEQUE%27' +
  '&outFields=CODIGO_SINPAD,FECHA_OCURRENCIA,DISTRITO,TIPO_EMERGENCIA,' +
  'DESCRIPCION,TOTAL_AFECTADOS,TOTAL_FALLECIDOS,ESTADO' +
  '&resultRecordCount=5' +
  '&orderByFields=FECHA_OCURRENCIA+DESC' +
  '&f=json';

interface SinpadFeature {
  attributes: {
    CODIGO_SINPAD: string;
    FECHA_OCURRENCIA: number; // epoch ms
    DISTRITO: string;
    TIPO_EMERGENCIA: string;
    DESCRIPCION: string;
    TOTAL_AFECTADOS: number;
    TOTAL_FALLECIDOS: number;
    ESTADO: string;
  };
}

interface SinpadResponse {
  error?: { message: string };
  features?: SinpadFeature[];
  exceededTransferLimit?: boolean;
}

/** Valida la forma mínima de la respuesta antes de usarla. */
function isSinpadResponse(v: unknown): v is SinpadResponse {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const o = v as Record<string, unknown>;
  if (o.error !== undefined) {
    const err = o.error as Record<string, unknown> | null;
    return !!err && typeof err === 'object' && typeof err.message === 'string';
  }
  if (o.features === undefined) return true;
  return Array.isArray(o.features) && o.features.every(
    (f) => !!f && typeof f === 'object' && typeof (f as Record<string, unknown>).attributes === 'object'
  );
}

async function testSinpad() {
  console.log('Consultando SINPAD para Lambayeque (hasta 5 registros)…');
  console.log(`URL: ${SINPAD_URL}\n`);

  try {
    const res = await fetch(SINPAD_URL, {
      headers: { 'Accept': 'application/json' },
      signal: AbortSignal.timeout(15_000),
    });

    console.log(`HTTP status: ${res.status}`);

    if (!res.ok) {
      console.error(`Error HTTP: ${res.status} ${res.statusText}`);
      return;
    }

    const raw: unknown = await res.json();
    if (!isSinpadResponse(raw)) {
      console.error('Respuesta inesperada de SINPAD: no tiene la forma de un resultado ArcGIS.');
      console.log('\nConclusión: no se pudo interpretar la capa. Mantener la copia archivada como respaldo.');
      return;
    }
    const data = raw;

    if (data.error) {
      console.error('Error SINPAD:', data.error.message);
      console.log('\nConclusión: La capa SINPAD no está disponible actualmente.');
      console.log('→ Usar copia archivada (loadSanaIncident.ts) como respaldo.');
      return;
    }

    const features = data.features ?? [];
    console.log(`Registros recibidos: ${features.length}`);
    if (data.exceededTransferLimit) console.log('(Límite de transferencia superado)');

    if (features.length === 0) {
      console.log('Sin emergencias recientes en Lambayeque según SINPAD.');
      return;
    }

    for (const f of features) {
      const a = f.attributes;
      const fecha = a.FECHA_OCURRENCIA
        ? new Date(a.FECHA_OCURRENCIA).toLocaleString('es-PE', { timeZone: 'America/Lima' })
        : 'sin fecha';

      console.log('─'.repeat(60));
      console.log(`Código SINPAD : ${a.CODIGO_SINPAD}`);
      console.log(`Fecha        : ${fecha}`);
      console.log(`Distrito     : ${a.DISTRITO}`);
      console.log(`Tipo         : ${a.TIPO_EMERGENCIA}`);
      console.log(`Estado       : ${a.ESTADO}`);
      console.log(`Afectados    : ${a.TOTAL_AFECTADOS ?? 0}  Fallecidos: ${a.TOTAL_FALLECIDOS ?? 0}`);
      console.log(`Descripción  : ${a.DESCRIPCION?.slice(0, 120) ?? '—'}`);
    }

    console.log('\n✅ SINPAD accesible. Campos disponibles verificados.');
    console.log('→ Cuando se confirme acceso desde AWS Lambda, configurar EventBridge Scheduler.');
  } catch (e) {
    if (e instanceof Error && e.name === 'TimeoutError') {
      console.error('⏱  Timeout al consultar SINPAD (15 s).');
    } else {
      console.error('Error de red al consultar SINPAD:', e);
    }
    console.log('\nConclusión: La capa no respondió. Mantener copia archivada como respaldo.');
  }
}

testSinpad();
