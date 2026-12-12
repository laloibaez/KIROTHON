import { ReactNode } from 'react';

type Tone = 'primary' | 'high' | 'amber' | 'verified' | 'neutral';
const TONES: Record<Tone, string> = {
  primary: 'bg-primary-soft text-primary', high: 'bg-high-bg text-high-fg', amber: 'bg-amber-bg text-amber-fg',
  verified: 'bg-verified-bg text-verified-fg', neutral: 'bg-neutral-bg text-neutral-fg',
};

/** Ícono dentro de un cuadro de color suave. Decorativo: el significado va en el texto vecino. */
export function IconChip({ children, tone = 'primary', size = 'md', className = '' }: { children: ReactNode; tone?: Tone; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const dim = size === 'sm' ? 'w-8 h-8' : size === 'lg' ? 'w-14 h-14' : 'w-10 h-10';
  return <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center rounded-card ${dim} ${TONES[tone]} ${className}`}>{children}</span>;
}
