/**
 * Genera examples/generated/incidents-list.json, incident-detail.json e incidents-error-400.json
 * aplicando la misma proyección pública que usan las Lambda al incidente de Saña.
 * Uso: npx tsx scripts/writeExamples.ts
 */
import { writeFileSync, mkdirSync } from 'fs';
import * as path from 'path';
import { incident } from './loadSanaIncident';
import { toPublicSummary, toPublicDetail, parseListQuery, BadRequest } from '../lambda/utils/incidentPublic';

// Las respuestas REALES de la API viven en examples/; esto genera la misma forma desde el código.
const out = path.join(__dirname, '..', 'examples', 'generated');
mkdirSync(out, { recursive: true });
const item = incident as unknown as Record<string, unknown>;
const write = (name: string, data: unknown) =>
  writeFileSync(path.join(out, name), JSON.stringify(data, null, 2) + '\n');

write('incidents-list.json', { items: [toPublicSummary(item)], count: 1, nextToken: null });
write('incident-detail.json', toPublicDetail(item));

let msg = '';
try { parseListQuery({ category: 'incendio' }); } catch (e) { if (e instanceof BadRequest) msg = e.message; }
write('incidents-error-400.json', { error: msg });

console.log(`Ejemplos escritos en ${out}`);

