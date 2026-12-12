/**
 * provenance.ts — procedencia de cada incidente y qué procedencias se muestran.
 *
 *   oficial   registro de una fuente oficial dentro de la ventana de vigencia (90 días)
 *   prensa    nota de prensa pública: NO es una fuente oficial
 *   aviso     aviso preventivo (pronóstico): no es un evento ocurrido
 *   contexto  capa o enlace de contexto (riesgo, estaciones, vías): no es un evento
 *   historico registro oficial fuera de esa ventana: ocurrió antes y no describe el presente
 *   archivada copia fechada usada porque la fuente no respondió; nunca es un dato en vivo
 *   demo      datos de demostración
 *
 * Por defecto se ocultan «demo» e «historico». Interruptores (de menor a mayor prioridad):
 *   VITE_SHOW_DEMO=true / VITE_SHOW_HISTORIC=true   (variable de entorno al arrancar)
 *   casillas «Datos de demostración» e «Históricos»  (se guardan en este navegador)
 *   ?demo=1 / ?historico=1 en la URL                 (solo para esa visita)
 */
import { useSyncExternalStore } from 'react';

export type Procedencia = 'oficial' | 'prensa' | 'aviso' | 'contexto' | 'historico' | 'archivada' | 'demo';

/** Ventana de vigencia de la ingesta (decisión del equipo). */
export const WINDOW_DAYS = 90;

/** Campos opcionales que añade la API de ingesta (infra/lambda/ingest/publicView.ts). */
export interface ProvenanceFields {
  procedencia?: string;
  hazard?: string;
  scope?: string;
  precision?: string;
  ubigeo?: string;
  statusOriginal?: string | null;
  sourceInstitution?: string | null;
  sourceOriginalId?: string | null;
  contextLinks?: ContextLinkInfo[];
  correlation?: { rule?: string; reasons?: string[] } | null;
  /** true si lat/lng es una estimación (p. ej. referencia del distrito). */
  coordEstimated?: boolean;
  /** Complemento verificado por Trama (public/data/official-extras.json). */
  extras?: OfficialExtras;
}

export interface ContextLinkInfo {
  institution: string;
  title: string;
  url: string;
  kind?: string;
}

export interface OriginalFile {
  kind: 'html' | 'pdf' | 'json' | 'zip';
  label: string;
  /** URL del original en la institución. */
  url: string;
  /** Copia conservada por Trama (ruta relativa a este sitio), si existe. */
  copy?: string;
  capturedAt: string;
  sha256: string;
  bytes?: number;
}

export interface OfficialExtras {
  reportLabel: string;
  institution: string;
  eventLocal: string;
  scope: 'distrito' | 'punto' | 'lugar';
  damages: string[];
  context: string[];
  closure?: string;
  provinceBySource: Array<{ source: string; province: string; where: string }>;
  originals: OriginalFile[];
  note?: string;
  damagesNotes?: string[];
  discrepancies?: string[];
  sinpad?: string | null;
  places?: string[];
  decree?: string | null;
  vigencia?: string;
  press?: Array<{ medio: string; url: string; publishedAt: string; capturedAt: string; sha256: string; hechos: string[] }>;
}

/** Procedencia efectiva: normaliza el texto de la API y aplica la ventana de vigencia. */
export function effectiveProvenance(inc: { procedencia?: string; eventDate: string }, now = Date.now()): Procedencia | undefined {
  const p = (inc.procedencia ?? '').toLowerCase();
  if (p === 'demo') return 'demo';
  if (p === 'archivado' || p === 'archivada') return 'archivada';
  if (p === 'historico' || p === 'histórico') return 'historico';
  if (p === 'aviso') return 'aviso';
  if (p === 'contexto') return 'contexto';
  // Un registro oficial viejo no se presenta como actual.
  const t = Date.parse(inc.eventDate);
  if ((p === 'oficial' || p === 'prensa') && Number.isFinite(t) && now - t > WINDOW_DAYS * 86_400_000) return 'historico';
  if (p === 'prensa') return 'prensa';
  // Sin etiqueta no se afirma nada: no se muestra insignia y no se oculta.
  return p === 'oficial' ? 'oficial' : undefined;
}

export const PROVENANCE_LABEL: Record<Procedencia, string> = {
  oficial: 'Oficial',
  prensa: 'Prensa',
  aviso: 'Aviso preventivo',
  contexto: 'Contexto',
  historico: 'Histórico',
  archivada: 'Copia archivada',
  demo: 'Demo',
};

// ─── Interruptores ────────────────────────────────────────────────────────────
const KEY = 'trama.provenance.v1';
interface Toggles { demo: boolean; historico: boolean }

function initial(): Toggles {
  const env = import.meta.env as Record<string, string | undefined>;
  // Con API configurada la demostración se oculta por defecto. Sin API (demo local de desarrollo)
  // no hay otros datos: se muestra, siempre con su etiqueta «Datos de demostración».
  let t: Toggles = { demo: env.VITE_SHOW_DEMO === 'true' || !env.VITE_API_URL, historico: env.VITE_SHOW_HISTORIC === 'true' };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Toggles> | null;
    if (saved) t = { demo: saved.demo ?? t.demo, historico: saved.historico ?? t.historico };
  } catch { /* almacenamiento no disponible */ }
  return t;
}

let toggles: Toggles = initial();
let snapshot = toggles;
const listeners = new Set<() => void>();

/** Parámetros de la URL: valen solo para esta visita, no se guardan. */
function urlOverride(): Partial<Toggles> {
  try {
    const q = new URLSearchParams(window.location.search);
    return {
      ...(q.has('demo') ? { demo: q.get('demo') !== '0' } : {}),
      ...(q.has('historico') ? { historico: q.get('historico') !== '0' } : {}),
    };
  } catch { return {}; }
}

function current(): Toggles {
  const o = urlOverride();
  const next = { ...toggles, ...o };
  if (next.demo !== snapshot.demo || next.historico !== snapshot.historico) snapshot = next;
  return snapshot;
}

export function setToggle(name: keyof Toggles, value: boolean) {
  toggles = { ...toggles, [name]: value };
  try { localStorage.setItem(KEY, JSON.stringify(toggles)); } catch { /* sin almacenamiento */ }
  listeners.forEach((l) => l());
}

export function useProvenanceToggles(): Toggles {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; },
    current,
    () => snapshot,
  );
}

/** ¿Se muestra este incidente en mapa y monitor? Los enlaces directos siempre abren. */
export function isShown(inc: { procedencia?: string; eventDate: string; simulatedVerification?: boolean }, t: Toggles): boolean {
  // Lo que la propia persona acaba de crear en la demo (con «Verificación simulada») no desaparece.
  if (inc.simulatedVerification) return true;
  const p = effectiveProvenance(inc);
  if (p === 'demo') return t.demo;
  if (p === 'historico') return t.historico;
  return true;
}
