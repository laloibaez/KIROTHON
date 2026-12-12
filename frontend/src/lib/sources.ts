/** Fuentes que Trama consulta o enlaza (mismo criterio que infra/lambda/ingest/config.ts › FUENTES). */
export interface SourceLink { id: string; name: string; url: string; kind: 'datos' | 'enlace' }

export const SOURCES: SourceLink[] = [
  { id: 'sinpad', name: 'INDECI · SINPAD', url: 'https://sinpad.indeci.gob.pe/', kind: 'datos' },
  { id: 'coen', name: 'INDECI · COEN', url: 'https://portal.indeci.gob.pe/emergencias/', kind: 'datos' },
  { id: 'senamhi', name: 'SENAMHI', url: 'https://www.senamhi.gob.pe/main.php?dp=lambayeque&p=aviso-meteorologico-vigente', kind: 'datos' },
  { id: 'prensa', name: 'Prensa regional', url: 'https://andina.pe/', kind: 'datos' },
  { id: 'enfen', name: 'ENFEN', url: 'https://www.gob.pe/enfen', kind: 'enlace' },
  { id: 'igp', name: 'IGP', url: 'https://www.igp.gob.pe/', kind: 'enlace' },
  { id: 'ana', name: 'ANA', url: 'https://www.gob.pe/ana', kind: 'enlace' },
  { id: 'grl', name: 'Gob. Regional Lambayeque', url: 'https://www.gob.pe/regionlambayeque', kind: 'enlace' },
  { id: 'sutran', name: 'SUTRAN', url: 'https://alertasviales.sutran.gob.pe/', kind: 'enlace' },
];
