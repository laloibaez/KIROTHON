import { zoneFromCoords, zoneAttributes, zoneByUbigeo, CATALOG } from '../lambda/zones/zones';

describe('zonas', () => {
  it('catálogo con departamento → provincia → distrito y ubigeo de 6 dígitos', () => {
    expect(CATALOG.length).toBeGreaterThan(1800);
    expect(CATALOG.every(z => /^\d{6}$/.test(z.u) && z.u.startsWith(z.d) && z.u.startsWith(z.p))).toBe(true);
    expect(zoneByUbigeo('140105')).toMatchObject({ distrito: 'José Leonardo Ortiz', provincia: 'Chiclayo', departamento: 'Lambayeque' });
  });
  it.each([
    [-6.7714, -79.8409, 'Chiclayo'],
    [-6.7404, -79.6351, 'Pátapo'],
    [-6.7524, -79.7074, 'Tumán'],
    [-6.7011, -79.9061, 'Lambayeque'],
    [-6.8262, -79.925, 'Pimentel'],
  ])('(%d, %d) cae en %s', (lat, lng, nombre) => {
    expect(zoneFromCoords(lat, lng)?.distrito).toBe(nombre);
  });
  it.each([
    [-12.0464, -77.0428, 'Lima', 'Lima'],
    [-13.5167, -71.9786, 'Cusco', 'Cusco'],
    [-3.7437, -73.2516, 'Loreto', 'Iquitos'],
  ])('preparado para todo el país: (%d, %d) → %s / %s', (lat, lng, dept, dist) => {
    expect(zoneFromCoords(lat, lng)).toMatchObject({ departamento: dept, distrito: dist });
  });
  it('el reporte de Chiclayo del 12/12 queda en Chiclayo', () => {
    expect(zoneAttributes(-6.768357920596506, -79.8373924842546)).toMatchObject({ zoneDistrito: 'Chiclayo', zoneProvincia: 'Chiclayo', zoneDepartamento: 'Lambayeque', zoneStatus: 'estimada' });
  });
  it('fuera del país o en el mar: sin zona, sin lanzar error', () => {
    expect(zoneFromCoords(-6.5, -82)).toBeNull();
    expect(zoneAttributes(40, -3)).toEqual({ zoneStatus: 'sin_zona' });
    expect(zoneAttributes(Number.NaN, 0)).toEqual({ zoneStatus: 'sin_zona' });
  });
});

