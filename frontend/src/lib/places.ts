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

export const BASE_PLACES: Place[] = [
  p('chiclayo', 'Chiclayo', 'Lambayeque', -6.7714, -79.8409),
  p('lambayeque', 'Lambayeque', 'Lambayeque', -6.7011, -79.9061),
  p('ferrenafe', 'Ferreñafe', 'Lambayeque', -6.6385, -79.7886),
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
/** Distritos y pueblos de Lambayeque (centros aproximados) para buscar por nombre. */
export const DISTRICTS: Place[] = [
  p('jose-leonardo-ortiz', 'José Leonardo Ortiz', 'Lambayeque', -6.7570, -79.8330, ['j l ortiz']),
  p('la-victoria', 'La Victoria', 'Lambayeque', -6.7845, -79.8407),
  p('pimentel', 'Pimentel', 'Lambayeque', -6.8353, -79.9344),
  p('monsefu', 'Monsefú', 'Lambayeque', -6.8767, -79.8692),
  p('reque', 'Reque', 'Lambayeque', -6.8630, -79.8200),
  p('eten', 'Eten', 'Lambayeque', -6.9100, -79.8650),
  p('puerto-eten', 'Puerto Eten', 'Lambayeque', -6.9500, -79.8650),
  p('pomalca', 'Pomalca', 'Lambayeque', -6.7650, -79.7800),
  p('tuman', 'Tumán', 'Lambayeque', -6.7480, -79.7130),
  p('patapo', 'Pátapo', 'Lambayeque', -6.7360, -79.6860, ['pataco']),
  p('picsi', 'Picsi', 'Lambayeque', -6.7200, -79.7500),
  p('pucala', 'Pucalá', 'Lambayeque', -6.7640, -79.6150),
  p('zana', 'Zaña', 'Lambayeque', -6.9900, -79.5960, ['saña']),
  p('cayalti', 'Cayaltí', 'Lambayeque', -6.8930, -79.5640),
  p('nueva-arica', 'Nueva Arica', 'Lambayeque', -6.9300, -79.4600),
  p('oyotun', 'Oyotún', 'Lambayeque', -6.8400, -79.3700),
  p('chongoyape', 'Chongoyape', 'Lambayeque', -6.6400, -79.3900),
  p('mochumi', 'Mochumí', 'Lambayeque', -6.5500, -79.8780),
  p('tucume', 'Túcume', 'Lambayeque', -6.5100, -79.8600),
  p('illimo', 'Íllimo', 'Lambayeque', -6.4800, -79.8700),
  p('jayanca', 'Jayanca', 'Lambayeque', -6.3900, -79.7900),
  p('pacora', 'Pacora', 'Lambayeque', -6.4200, -79.8200),
  p('motupe', 'Motupe', 'Lambayeque', -6.1500, -79.7200),
  p('salas', 'Salas', 'Lambayeque', -6.2800, -79.6000),
  p('morrope', 'Morrope', 'Lambayeque', -6.5400, -80.0000),
  p('san-jose', 'San José', 'Lambayeque', -6.7710, -79.9740),
  p('pitipo', 'Pítipo', 'Lambayeque', -6.5600, -79.7800),
  p('pueblo-nuevo', 'Pueblo Nuevo', 'Lambayeque', -6.4800, -79.7900),
  p('incahuasi', 'Incahuasi', 'Lambayeque', -6.2400, -79.3200),
  p('canaris', 'Cañaris', 'Lambayeque', -6.1700, -79.2800),
];
/** Todos los lugares con nombre: ciudades y capitales + distritos de Lambayeque. */
export const PERU_PLACES: Place[] = [...BASE_PLACES, ...DISTRICTS];
/** El pronóstico se consulta solo en ciudades y capitales (no en cada distrito). */
export const FORECAST_PLACES = BASE_PLACES;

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
/** Lugares que coinciden con lo escrito (para sugerencias del buscador). */
export function suggestPlaces(q: string, max = 8): Place[] {
  const t = norm(q).trim();
  if (t.length < 2) return [];
  const starts: Place[] = []; const has: Place[] = [];
  for (const pl of PERU_PLACES) {
    const names = [norm(pl.name), ...pl.match];
    if (names.some(n => n.startsWith(t))) starts.push(pl);
    else if (names.some(n => n.includes(t))) has.push(pl);
  }
  return [...starts, ...has].slice(0, max);
}
export const PERU_BBOX = { minLat: -18.6, maxLat: -0.0, minLng: -81.5, maxLng: -68.5 };
export const inPeru = (lat: number, lng: number) => lat >= PERU_BBOX.minLat && lat <= PERU_BBOX.maxLat && lng >= PERU_BBOX.minLng && lng <= PERU_BBOX.maxLng;
