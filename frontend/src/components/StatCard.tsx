import { ReactNode } from 'react';
import { Card } from './Card';
import { IconChip } from './IconChip';
import { useCountUp } from '../hooks/useCountUp';

type Tone = 'high' | 'amber' | 'primary' | 'verified' | 'neutral';

/** Cifra grande con ícono, título y nota. La cifra sube con animación al cargar. */
export function StatCard({ icon, value, title, note, tone = 'primary', onClick, selected, compact = false }: { icon: ReactNode; value: number; title: string; note?: string; tone?: Tone; onClick?: () => void; selected?: boolean; compact?: boolean }) {
  const n = useCountUp(value);
  return (
    <Card accent={tone} onClick={onClick} selected={selected} padding={compact ? 'sm' : 'md'} className="hover:shadow-card-hover">
      <div className="flex items-center gap-3">
        <IconChip size={compact ? 'sm' : 'lg'} tone={tone}>{icon}</IconChip>
        <div className="min-w-0">
          <p className={`${compact ? 'text-xl' : 'text-3xl'} font-bold leading-none text-text tabular-nums`} aria-label={`${value} ${title}`}>{n}</p>
          <p className="text-xs font-semibold mt-1 text-text">{title}</p>
          {note && <p className="text-xs text-text-soft">{note}</p>}
        </div>
      </div>
    </Card>
  );
}
