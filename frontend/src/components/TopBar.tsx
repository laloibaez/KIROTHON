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

/** Barra superior de PC (≥ 768px): logo, navegación y selector de tema. */
export function TopBar({ nav = [], active, onNavigate, homeHref = '/', subtitle, actions }: TopBarProps) {
  return (
    <header className="sticky top-0 z-nav surface-glass flex items-center px-6 py-2 border-b border-border gap-6 shrink-0">
      <button onClick={() => onNavigate(homeHref)} aria-label="Ir al inicio" className="min-h-touch flex items-center gap-3">
        <Logo size="md" />
        {subtitle && <span className="text-sm text-text-soft border-l border-border pl-3">{subtitle}</span>}
      </button>
      <nav className="flex items-center gap-1" aria-label="Navegación principal">
        {nav.map(n => {
          const on = n.id === active;
          return (
            <button key={n.id} onClick={() => onNavigate(n.href)} aria-current={on ? 'page' : undefined}
              className={`px-3.5 min-h-touch rounded-full text-sm font-semibold transition-colors duration-fast ${on ? 'text-primary bg-primary-soft' : 'text-text-soft hover:text-text hover:bg-bg'}`}>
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
