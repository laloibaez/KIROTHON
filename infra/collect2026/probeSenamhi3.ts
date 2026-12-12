/** Sondeo: atributos del WFS del aviso 506 (día 1) en GeoJSON. */
import { capture } from './lib';

async function main() {
  const url = 'https://idesep.senamhi.gob.pe/geoserver/g_aviso/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=g_aviso:view_aviso&outputFormat=application/json&viewparams=qry:506_1_2026&cql_filter=cod_even%3C%3E13&propertyName=nivel,cod_even,dpto,provincia,nom_even,des_even,nro_aviso';
  const { cap, body } = await capture(url, 'senamhi/wfs-506-1-probe.json', { reuse: false });
  console.log(`HTTP ${cap.httpStatus} ${cap.bytes}b ${cap.contentType} ${cap.error ?? ''}`);
  if (body) console.log(body.toString('utf8').slice(0, 1500));
  const url2 = 'https://idesep.senamhi.gob.pe/geoserver/g_aviso/ows?service=WFS&version=1.0.0&request=DescribeFeatureType&typeName=g_aviso:view_aviso';
  const r2 = await capture(url2, 'senamhi/wfs-describe.xml', { reuse: false });
  console.log(`describe HTTP ${r2.cap.httpStatus}`);
  if (r2.body) console.log(r2.body.toString('utf8').replace(/\s+/g, ' ').slice(0, 1500));
}
main().catch((e) => { console.error(e); process.exit(1); });
