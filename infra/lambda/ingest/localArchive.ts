/**
 * Copias archivadas con fecha para el respaldo local (examples/).
 *   SINPAD: solo si la captura contiene registros reales (features > 0).
 *   COEN:   la página del reporte de Saña tal como se descargó.
 */
import { existsSync, readFileSync } from 'fs';
import * as path from 'path';
import { parseFeatures } from './sinpadSource';
import type { Archive } from './ingest';

export function fileArchive(examplesDir: string): Archive {
  const read = (f: string) => readFileSync(path.join(examplesDir, f), 'utf8');
  return {
    sinpad: () => {
      for (const name of ['02-ventana-90-dias', '03-recientes-fuera-de-ventana']) {
        const raw = path.join(examplesDir, 'sinpad-real', `${name}.raw.json`);
        if (!existsSync(raw)) continue;
        const features = parseFeatures(JSON.parse(readFileSync(raw, 'utf8')));
        const meta = JSON.parse(read(path.join('sinpad-real', `${name}.capture.json`)));
        // Las fuera de ventana se filtran por fecha en la ingesta: no se publican como actuales.
        if (Array.isArray(features) && features.length) return { features, capturedAt: meta.capturedAt };
      }
      return null;
    },
    coenHtml: () => {
      const raw = path.join(examplesDir, 'coen-sana', 'reporte.raw.html');
      if (!existsSync(raw)) return null;
      const meta = JSON.parse(read(path.join('coen-sana', 'reporte.capture.json')).replace(/^\uFEFF/, ''));
      return { html: readFileSync(raw, 'utf8'), capturedAt: meta.capturedAt };
    },
  };
}
