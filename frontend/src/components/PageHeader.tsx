import { ReactNode } from 'react';
import { IconChip } from './IconChip';

/** Encabezado de página con ícono, título y acciones. Mismo patrón en todas las pantallas. */
export function PageHeader({ title, sub, icon, actions }: { title: string; sub?: string; icon?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex items-start gap-3 mb-1">
      {icon && <IconChip size="lg">{icon}</IconChip>}
      <div className="min-w-0 flex-1">
        <h1 className="text-2xl md:text-3xl font-bold text-text leading-tight">{title}</h1>
        {sub && <p className="text-sm text-text-soft mt-0.5">{sub}</p>}
      </div>
      {actions && <div className="shrink-0 flex items-center gap-2">{actions}</div>}
    </div>
  );
}
