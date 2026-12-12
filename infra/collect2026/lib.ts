/**
 * Utilidades del colector 2026: descarga con captura (URL, fecha, HTTP, SHA-256, bytes),
 * pausa entre consultas y registro de cada intento. Cada fuente usa esto por separado:
 * si una falla, las demás siguen.
 *
 * Originales: se guardan en infra/.local-data/fuentes-2026/ (ignorado por git; pueden pesar).
 * El índice con hash y fecha de captura sí va al repositorio, en examples/fuentes-2026/.
 */
import { createHash } from 'crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import * as path from 'path';

export const ROOT = path.join(__dirname, '..');
export const RAW_DIR = path.join(ROOT, '.local-data', 'fuentes-2026');
export const OUT_DIR = path.join(ROOT, 'examples', 'fuentes-2026');
export const UA = 'Trama-hackathon/0.1 (consulta pública de prueba; pocas solicitudes espaciadas)';
export const PAUSE_MS = Number(process.env.TRAMA_PAUSE_MS ?? 1500);

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const sha256 = (b: Buffer | string) => createHash('sha256').update(b).digest('hex');

export interface Capture {
  url: string;
  finalUrl: string;
  httpStatus: number | null;
  contentType: string | null;
  capturedAt: string;
  sha256: string | null;
  bytes: number;
  /** Ruta relativa a RAW_DIR del original guardado. */
  file: string | null;
  error?: string;
}

/** Descarga UNA vez (o reutiliza el archivo ya capturado) y devuelve la captura. */
export async function capture(url: string, file: string, opts: { reuse?: boolean; timeoutMs?: number; accept?: string } = {}): Promise<{ cap: Capture; body: Buffer | null }> {
  const abs = path.join(RAW_DIR, file);
  const meta = `${abs}.capture.json`;
  if (opts.reuse !== false && existsSync(abs) && existsSync(meta)) {
    return { cap: JSON.parse(readFileSync(meta, 'utf8')) as Capture, body: readFileSync(abs) };
  }
  mkdirSync(path.dirname(abs), { recursive: true });
  const capturedAt = new Date().toISOString();
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: opts.accept ?? '*/*' }, signal: AbortSignal.timeout(opts.timeoutMs ?? 45_000), redirect: 'follow' });
    const body = Buffer.from(await res.arrayBuffer());
    await sleep(PAUSE_MS);
    const cap: Capture = {
      url, finalUrl: res.url, httpStatus: res.status, contentType: res.headers.get('content-type'), capturedAt,
      sha256: res.ok ? sha256(body) : null, bytes: body.length, file: res.ok ? file : null,
      ...(res.ok ? {} : { error: `HTTP ${res.status}` }),
    };
    if (res.ok) { writeFileSync(abs, body); writeFileSync(meta, JSON.stringify(cap, null, 2)); }
    return { cap, body: res.ok ? body : null };
  } catch (e) {
    await sleep(PAUSE_MS);
    return { cap: { url, finalUrl: url, httpStatus: null, contentType: null, capturedAt, sha256: null, bytes: 0, file: null, error: e instanceof Error ? `${e.name}: ${e.message}` : 'error' }, body: null };
  }
}

export function writeOut(name: string, data: unknown) {
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(path.join(OUT_DIR, name), JSON.stringify(data, null, 2) + '\n');
}

export function readOut<T>(name: string): T | undefined {
  const f = path.join(OUT_DIR, name);
  return existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as T) : undefined;
}

/** Texto plano de un HTML (sin scripts ni estilos). */
export function htmlText(html: string): string {
  return html
    .replace(/<(script|style|noscript)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h\d|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_m, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
}

export const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
export const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s(-])(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase());

/** Registro de cada fuente: accesible, cuántos registros, rango de fechas, errores. */
export interface SourceReport {
  source: string;
  institution: string;
  procedencia: string;
  accessible: boolean;
  method: string;
  attempts: Array<{ url: string; httpStatus: number | null; error?: string; capturedAt: string }>;
  saved: number;
  dateRange: [string, string] | null;
  notes: string[];
}

export function dateRange(dates: string[]): [string, string] | null {
  const d = dates.filter(Boolean).sort();
  return d.length ? [d[0], d[d.length - 1]] : null;
}
