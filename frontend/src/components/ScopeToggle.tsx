import { Globe, MapPin } from 'lucide-react';
import { Scope, setScope, useScope } from '../hooks/useScope';

const OPTS: { id: Scope; label: string; Icon: typeof Globe }[] = [
  { id: 'peru', label: 'Todo el Perú', Icon: Globe },
  { id: 'lambayeque', label: 'Chiclayo y Lambayeque', Icon: MapPin },
];

/** Alcance de la búsqueda. Se recuerda en el dispositivo. */
export function ScopeToggle({ className = '' }: { className?: string }) {
  const scope = useScope();
  return (
    <div role="group" aria-label="Alcance de la búsqueda" className={`inline-flex rounded-full border border-border bg-card p-0.5 ${className}`}>
      {OPTS.map(({ id, label, Icon }) => {
        const on = scope === id;
        return (
          <button key={id} onClick={() => setScope(id)} aria-pressed={on}
            className={`inline-flex items-center gap-1.5 px-3 min-h-touch rounded-full text-xs font-semibold whitespace-nowrap transition-colors duration-fast ${on ? 'bg-primary text-primary-fg shadow-glow' : 'text-text hover:text-primary'}`}>
            <Icon size={14} aria-hidden="true" />{label}
          </button>
        );
      })}
    </div>
  );
}
