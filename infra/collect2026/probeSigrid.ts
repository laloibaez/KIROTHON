/** Sondeo CENEPRED SIGRID: capas del servicio Cartografia_Peligros y si exporta imagen. */
import { capture } from './lib';

const SVC = 'https://sigrid.cenepred.gob.pe/arcgis/rest/services/Cartografia_Peligros/MapServer';

async function main() {
  const { cap, body } = await capture(`${SVC}?f=json`, 'sigrid/cartografia-peligros.json', { reuse: false, accept: 'application/json' });
  console.log(`servicio HTTP ${cap.httpStatus} ${cap.bytes}b ${cap.error ?? ''}`);
  if (!body) return;
  const j = JSON.parse(body.toString('utf8')) as { layers?: Array<{ id: number; name: string; parentLayerId: number; subLayerIds: number[] | null }>; capabilities?: string; supportedImageFormatTypes?: string; spatialReference?: unknown; singleFusedMapCache?: boolean; maxImageWidth?: number };
  console.log(`capabilities=${j.capabilities} formats=${j.supportedImageFormatTypes} cache=${j.singleFusedMapCache} sr=${JSON.stringify(j.spatialReference)} maxW=${j.maxImageWidth}`);
  for (const l of j.layers ?? []) if (/inund|ni[ñn]o|fen/i.test(l.name)) console.log(`  ${l.id} · ${l.name} · padre ${l.parentLayerId} · hijos ${JSON.stringify(l.subLayerIds)}`);
  console.log(`total capas: ${(j.layers ?? []).length}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
