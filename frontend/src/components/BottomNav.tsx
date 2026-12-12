import { Map, Bell, Plus, LifeBuoy, User } from 'lucide-react';

export type NavTab = 'mapa' | 'alertas' | 'reportar' | 'ayuda' | 'perfil';

const ITEMS: { id: NavTab; label: string; Icon: typeof Map; center?: boolean }[] = [
  { id: 'mapa', label: 'Mapa', Icon: Map },
  { id: 'alertas', label: 'Alertas', Icon: Bell },
  { id: 'reportar', label: 'Reportar', Icon: Plus, center: true },
  { id: 'ayuda', label: 'Ayuda', Icon: LifeBuoy },
  { id: 'perfil', label: 'Perfil', Icon: User },
];

/** Barra inferior del celular (< 768px). */
export function BottomNav({ active, onChange, badge }: { active: NavTab | null; onChange: (t: NavTab) => void; badge?: Partial<Record<NavTab, number>> }) {
  return (
    <nav className="fixed bottom-0 inset-x-0 z-nav flex items-end border-t border-border surface-glass md:hidden" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }} aria-label="Navegación principal">
      {ITEMS.map(({ id, label, Icon, center }) => {
        const on = active === id;
        const count = badge?.[id];
        if (center) {
          return (
            <button key={id} onClick={() => onChange(id)} aria-current={on ? 'page' : undefined} className="flex-1 flex flex-col items-center pb-2 pt-1 min-h-14">
              <span className="flex items-center justify-center w-14 h-14 rounded-full -mt-7 shadow-glow bg-gradient-brand text-primary-fg ring-4 ring-bg active:scale-95 transition-transform duration-fast">
                <Icon size={26} aria-hidden="true" />
              </span>
              <span className="text-xs mt-1 text-text-soft">{label}</span>
            </button>
          );
        }
        return (
          <button key={id} onClick={() => onChange(id)} aria-current={on ? 'page' : undefined}
            className={`relative flex-1 flex flex-col items-center justify-center py-2 gap-0.5 min-h-14 transition-colors duration-fast ${on ? 'text-primary' : 'text-text-soft'}`}>
            <span className={`flex items-center justify-center h-7 w-12 rounded-full transition-colors duration-fast ${on ? 'bg-primary-soft' : ''}`}>
              <Icon size={20} strokeWidth={on ? 2.5 : 1.75} aria-hidden="true" />
            </span>
            <span className="text-xs font-medium">{label}</span>
            {count ? <span className="absolute top-1 right-[28%] min-w-4 h-4 px-1 rounded-full bg-high text-on-high text-xs leading-4 text-center" aria-label={`${count} pendientes`}>{count}</span> : null}
          </button>
        );
      })}
    </nav>
  );
}
