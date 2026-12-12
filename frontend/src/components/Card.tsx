import { ReactNode } from 'react';

type Tone = 'high' | 'amber' | 'neutral' | 'verified' | 'primary';

interface CardProps {
  children: ReactNode;
  className?: string;
  onClick?: () => void;
  selected?: boolean;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  as?: 'div' | 'section' | 'article' | 'li';
  /** Franja de color a la izquierda. Siempre acompañada de texto. */
  accent?: Tone;
}

const PAD = { none: '', sm: 'p-3', md: 'p-4', lg: 'p-6' };
const ACCENT: Record<Tone, string> = {
  high: 'border-l-4 border-l-high', amber: 'border-l-4 border-l-amber', neutral: 'border-l-4 border-l-neutral',
  verified: 'border-l-4 border-l-verified', primary: 'border-l-4 border-l-primary',
};

export function Card({ children, className = '', onClick, selected = false, padding = 'md', as: Tag = 'div', accent }: CardProps) {
  const base = `rounded-card border bg-card shadow-card transition-[box-shadow,background-color,border-color,transform] duration-base ${PAD[padding]} ${accent ? ACCENT[accent] : ''}`;
  const state = selected ? 'border-primary bg-primary-soft ring-1 ring-primary' : 'border-border';
  const interactive = onClick ? 'cursor-pointer hover:shadow-card-hover hover:-translate-y-0.5 active:translate-y-0 text-left w-full min-w-0' : '';
  if (onClick) {
    return <button type="button" onClick={onClick} aria-pressed={selected} className={`${base} ${state} ${interactive} ${className}`}>{children}</button>;
  }
  return <Tag className={`${base} ${state} ${className}`}>{children}</Tag>;
}
