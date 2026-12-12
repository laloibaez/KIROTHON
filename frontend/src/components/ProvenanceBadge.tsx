import { effectiveProvenance, PROVENANCE_LABEL, Procedencia } from '../data/provenance';

const STYLE: Record<Procedencia, { bg: string; fg: string; border: string }> = {
  oficial:   { bg: '#E6F2F1', fg: '#00685F', border: '#B2D8D5' },
  prensa:    { bg: '#FFF7ED', fg: '#9A3412', border: '#FED7AA' },
  aviso:     { bg: '#FEF3C7', fg: '#92400E', border: '#FDE68A' },
  contexto:  { bg: '#E0F2FE', fg: '#075985', border: '#BAE6FD' },
  historico: { bg: '#F1F5F9', fg: '#475569', border: '#CBD5E1' },
  archivada: { bg: '#FEF3C7', fg: '#92400E', border: '#FDE68A' },
  demo:      { bg: '#F3E8FF', fg: '#6B21A8', border: '#E9D5FF' },
};

/** Insignia de procedencia. No muestra nada si el dato no trae etiqueta. */
export default function ProvenanceBadge({
  incident, small = false,
}: { incident: { procedencia?: string; eventDate: string; simulatedVerification?: boolean; category?: string }; small?: boolean }) {
  // Lo creado por la demo ya lleva «Verificación simulada»; no se duplica la etiqueta.
  if (incident.simulatedVerification) return null;
  const p = effectiveProvenance(incident);
  if (!p) return null;
  // La categoría «Aviso preventivo» ya se muestra: no se repite la misma etiqueta.
  if (p === 'aviso' && incident.category === 'aviso') return null;
  const s = STYLE[p];
  return (
    <span
      data-provenance={p}
      className={`inline-flex items-center font-medium rounded-full border leading-none whitespace-nowrap ${small ? 'text-[10px] px-1.5 py-0.5' : 'text-[11px] px-2 py-0.5'}`}
      style={{ background: s.bg, color: s.fg, borderColor: s.border }}
    >
      {PROVENANCE_LABEL[p]}
    </span>
  );
}
