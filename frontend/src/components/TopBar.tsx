import { ReactNode } from 'react';
import { Logo } from './Logo';
import { ThemeToggle } from './ThemeToggle';

export interface TopNavItem { id: string; label: string; href: string }

interface TopBarProps {
  nav?: TopNavItem[];
  active?: string;
  onNavigate: (href: string) => void;
  homeHref?: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
}

/** Barra superior: logo, navegación y selector de tema. Bajo 768 px (panel de autoridades) la navegación pasa a una segunda fila con scroll. */
export function TopBar({ nav = [], active, onNavigate, homeHref = '/', subtitle, actions }: TopBarProps) {
  return (
    <header className="sticky top-0 z-nav surface-glass flex flex-wrap md:flex-nowrap items-center px-3 md:px-6 py-2 border-b border-border gap-x-3 gap-y-1 md:gap-6 shrink-0">
      <button onClick={() => onNavigate(homeHref)} aria-label="Ir al inicio" className="min-h-touch flex items-center gap-3">
        <Logo size="md" />
        {subtitle && <span className="text-sm text-text-soft border-l border-border pl-3">{subtitle}</span>}
      </button>
      <nav className="order-last md:order-none w-full md:w-auto min-w-0 flex items-center gap-1 overflow-x-auto no-scrollbar" aria-label="Navegación principal">
        {nav.map(n => {
          const on = n.id === active;
          return (
            <button key={n.id} onClick={() => onNavigate(n.href)} aria-current={on ? 'page' : undefined}
              className={`px-3.5 min-h-touch rounded-full text-sm font-semibold whitespace-nowrap transition-colors duration-fast ${on ? 'text-primary bg-primary-soft' : 'text-text-soft hover:text-text hover:bg-bg'}`}>
              {n.label}
            </button>
          );
        })}
      </nav>
      <div className="ml-auto flex items-center gap-3">
        {actions}
        <ThemeToggle compact />
      </div>
    </header>
  );
}
