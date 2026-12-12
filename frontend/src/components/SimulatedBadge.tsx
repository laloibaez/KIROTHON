import { SIMULATED_LABEL } from '../data/devDemo';

/** Etiqueta para todo resultado producido por la verificación simulada de la demo. */
export default function SimulatedBadge({ small = false }: { small?: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1 font-medium rounded-full border leading-none ${
        small ? 'text-[10px] px-1.5 py-0.5' : 'text-[11px] px-2 py-0.5'
      }`}
      style={{ background: '#F3E8FF', color: '#6B21A8', borderColor: '#E9D5FF' }}
    >
      <svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true">
        <circle cx="5" cy="5" r="4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2 1.5" />
      </svg>
      {SIMULATED_LABEL}
    </span>
  );
}
