import { Sun, Moon, Monitor } from 'lucide-react';
import { useTheme, ThemeOption } from '../hooks/useTheme';

const OPTIONS: { value: ThemeOption; label: string; Icon: typeof Sun }[] = [
  { value: 'light', label: 'Claro', Icon: Sun },
  { value: 'dark', label: 'Oscuro', Icon: Moon },
  { value: 'system', label: 'Sistema', Icon: Monitor },
];

/** Selector Claro / Oscuro / Sistema. La elección se guarda en localStorage. */
export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const { theme, setTheme } = useTheme();
  return (
    <div className="inline-flex rounded-card border border-border bg-bg p-0.5 gap-0.5" role="radiogroup" aria-label="Tema de la aplicación">
      {OPTIONS.map(({ value, label, Icon }) => {
        const on = theme === value;
        return (
          <button key={value} role="radio" aria-checked={on} aria-label={label} title={label} onClick={() => setTheme(value)}
            className={`inline-flex items-center justify-center gap-1.5 px-2.5 rounded-md text-xs font-medium min-h-touch min-w-touch transition-colors duration-fast ${on ? 'bg-primary text-primary-fg' : 'text-text-soft hover:text-text hover:bg-card'}`}>
            <Icon size={14} aria-hidden="true" />
            {!compact && <span>{label}</span>}
          </button>
        );
      })}
    </div>
  );
}
