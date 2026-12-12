/** Fila de filtros tipo "chip". Con contador opcional; se desplaza en horizontal en pantallas chicas. */
export interface Chip<T extends string> { id: T; label: string; count?: number }

export function FilterChips<T extends string>({ chips, value, onChange, label }: { chips: Chip<T>[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div className="flex gap-2 overflow-x-auto no-scrollbar py-0.5" role="group" aria-label={label}>
      {chips.map(c => {
        const on = c.id === value;
        return (
          <button key={c.id} onClick={() => onChange(c.id)} aria-pressed={on}
            className={`inline-flex items-center gap-1.5 px-4 min-h-touch rounded-full text-xs font-semibold whitespace-nowrap border transition-all duration-fast ${on ? 'bg-primary text-primary-fg border-primary shadow-glow' : 'bg-card text-text border-border hover:border-primary hover:-translate-y-px'}`}>
            {c.label}
            {c.count !== undefined && <span className={`rounded-full px-1.5 py-0.5 text-xs leading-none ${on ? 'bg-primary-fg text-primary' : 'bg-bg text-text-soft'}`}>{c.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
