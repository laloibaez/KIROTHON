/**
 * Lugares del Perú para ubicar alertas que la fuente da solo por nombre (COEN, prensa)
 * y para consultar el pronóstico. Son centros de ciudad: la ubicación es APROXIMADA y la interfaz lo dice.
 * (Copia en infra/lambda/live/places.ts: mantener iguales.)
 */
export interface Place { id: string; name: string; departamento: string; lat: number; lng: number; match: string[] }

export function norm(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}
const p = (id: string, name: string, departamento: string, lat: number, lng: number, extra: string[] = []): Place =>
  ({ id, name, departamento, lat, lng, match: [name, ...extra].map(norm) });

export const PERU_PLACES: Place[] = [
  p('chiclayo', 'Chiclayo', 'Lambayeque', -6.7714, -79.8409, ['jose leonardo ortiz', 'la victoria', 'pimentel', 'monsefu', 'reque', 'eten', 'pomalca', 'tuman', 'sana', 'cayalti', 'oyotun', 'zana']),
  p('lambayeque', 'Lambayeque', 'Lambayeque', -6.7011, -79.9061, ['mochumi', 'tucume', 'illimo', 'jayanca', 'pacora', 'morrope', 'motupe', 'salas', 'san jose']),
  p('ferrenafe', 'Ferreñafe', 'Lambayeque', -6.6385, -79.7886, ['pueblo nuevo', 'incahuasi', 'canaris', 'pitipo']),
  p('olmos', 'Olmos', 'Lambayeque', -5.9833, -79.7667),
  p('tumbes', 'Tumbes', 'Tumbes', -3.5669, -80.4515, ['zarumilla', 'aguas verdes']),
  p('piura', 'Piura', 'Piura', -5.1945, -80.6328, ['castilla', 'catacaos', 'sullana', 'paita', 'talara', 'chulucanas', 'sechura', 'morropon', 'ayabaca', 'huancabamba']),
  p('trujillo', 'Trujillo', 'La Libertad', -8.1116, -79.0288, ['la libertad', 'chepen', 'pacasmayo', 'ascope', 'viru', 'huanchaco', 'otuzco']),
  p('chimbote', 'Chimbote', 'Áncash', -9.0745, -78.5936, ['santa', 'casma', 'huarmey', 'nuevo chimbote']),
  p('huaraz', 'Huaraz', 'Áncash', -9.5277, -77.5278, ['ancash', 'carhuaz', 'yungay', 'recuay', 'caraz']),
  p('cajamarca', 'Cajamarca', 'Cajamarca', -7.1638, -78.5003, ['jaen', 'cutervo', 'chota', 'san ignacio', 'celendin', 'cajabamba', 'bambamarca']),
  p('chachapoyas', 'Chachapoyas', 'Amazonas', -6.2317, -77.8690, ['amazonas', 'bagua', 'utcubamba', 'condorcanqui']),
  p('moyobamba', 'Moyobamba', 'San Martín', -6.0342, -76.9714, ['san martin', 'rioja', 'nueva cajamarca', 'bellavista']),
  p('tarapoto', 'Tarapoto', 'San Martín', -6.4889, -76.3731, ['lamas', 'juanjui', 'tocache']),
  p('iquitos', 'Iquitos', 'Loreto', -3.7437, -73.2516, ['loreto', 'yurimaguas', 'nauta', 'requena']),
  p('pucallpa', 'Pucallpa', 'Ucayali', -8.3791, -74.5539, ['ucayali', 'atalaya', 'aguaytia']),
  p('lima', 'Lima', 'Lima', -12.0464, -77.0428, ['callao', 'huaral', 'huacho', 'barranca', 'canete', 'huarochiri', 'chosica', 'lurigancho', 'san juan de lurigancho', 'carabayllo']),
  p('huanuco', 'Huánuco', 'Huánuco', -9.9306, -76.2422, ['tingo maria', 'leoncio prado', 'ambo']),
  p('cerro-de-pasco', 'Cerro de Pasco', 'Pasco', -10.6864, -76.2623, ['pasco', 'oxapampa', 'villa rica']),
  p('huancayo', 'Huancayo', 'Junín', -12.0651, -75.2049, ['junin', 'satipo', 'tarma', 'chanchamayo', 'la merced', 'jauja', 'pichanaki']),
  p('ica', 'Ica', 'Ica', -14.0678, -75.7286, ['pisco', 'chincha', 'nasca', 'nazca', 'palpa']),
  p('huancavelica', 'Huancavelica', 'Huancavelica', -12.7861, -74.9761),
  p('ayacucho', 'Ayacucho', 'Ayacucho', -13.1588, -74.2232, ['huanta', 'vilcashuaman', 'cangallo', 'la mar']),
  p('cusco', 'Cusco', 'Cusco', -13.5320, -71.9675, ['quillabamba', 'urubamba', 'calca', 'espinar', 'la convencion', 'machu picchu']),
  p('abancay', 'Abancay', 'Apurímac', -13.6339, -72.8814, ['apurimac', 'andahuaylas', 'chincheros']),
  p('puerto-maldonado', 'Puerto Maldonado', 'Madre de Dios', -12.5933, -69.1891, ['madre de dios', 'tambopata', 'manu']),
  p('arequipa', 'Arequipa', 'Arequipa', -16.4090, -71.5375, ['camana', 'caylloma', 'islay', 'mollendo', 'majes', 'chivay']),
  p('puno', 'Puno', 'Puno', -15.8402, -70.0219, ['juliaca', 'azangaro', 'melgar', 'carabaya', 'sandia', 'ilave', 'lampa', 'huancane', 'yunguyo']),
  p('moquegua', 'Moquegua', 'Moquegua', -17.1934, -70.9357, ['ilo', 'mariscal nieto']),
  p('tacna', 'Tacna', 'Tacna', -18.0066, -70.2463),
];
export const FORECAST_PLACES = PERU_PLACES;

/** Lugar nombrado en un texto; gana el nombre más largo. */
export function findPlaceIn(text: string): Place | null {
  const t = ` ${norm(text)} `;
  let best: { place: Place; len: number } | null = null;
  for (const pl of PERU_PLACES) for (const m of pl.match) {
    if (m.length < 4) continue;
    if (t.includes(` ${m} `) || t.includes(` ${m},`) || t.includes(` ${m}.`) || t.includes(`de ${m}`) || t.includes(`en ${m}`)) {
      if (!best || m.length > best.len) best = { place: pl, len: m.length };
    }
  }
  return best?.place ?? null;
}
export function haversineKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371, rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(bLat - aLat), dLng = rad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
/** Lugar más cercano a un punto (etiqueta sismos y eventos que traen solo coordenadas). */
export function nearestPlace(lat: number, lng: number): { place: Place; km: number } {
  let best = PERU_PLACES[0]; let bestD = Infinity;
  for (const pl of PERU_PLACES) { const d = haversineKm(lat, lng, pl.lat, pl.lng); if (d < bestD) { bestD = d; best = pl; } }
  return { place: best, km: bestD };
}
export const PERU_BBOX = { minLat: -18.6, maxLat: -0.0, minLng: -81.5, maxLng: -68.5 };
export const inPeru = (lat: number, lng: number) => lat >= PERU_BBOX.minLat && lat <= PERU_BBOX.maxLat && lng >= PERU_BBOX.minLng && lng <= PERU_BBOX.maxLng;
