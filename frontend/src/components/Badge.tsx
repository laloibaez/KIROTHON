import { ReactNode } from 'react';

export type BadgeVariant = 'high' | 'amber' | 'neutral' | 'verified' | 'demo' | 'primary';

const VARIANTS: Record<BadgeVariant, string> = {
  high: 'bg-high-bg text-high-fg',
  amber: 'bg-amber-bg text-amber-fg',
  neutral: 'bg-neutral-bg text-neutral-fg',
  verified: 'bg-verified-bg text-verified-fg',
  demo: 'bg-transparent text-text-soft border border-border',
  primary: 'bg-gradient-brand text-primary-fg',
};

export function Badge({ variant, children, className = '' }: { variant: BadgeVariant; children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold leading-none whitespace-nowrap ${VARIANTS[variant]} ${className}`}>
      {children}
    </span>
  );
}
