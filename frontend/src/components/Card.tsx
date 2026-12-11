import { ReactNode } from 'react';

interface CardProps {
  children: ReactNode;
  className?: string;
  onClick?: () => void;
  selected?: boolean;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  as?: 'div' | 'section' | 'article' | 'li';
}

const PAD = { none: '', sm: 'p-3', md: 'p-4', lg: 'p-6' };

export function Card({ children, className = '', onClick, selected = false, padding = 'md', as: Tag = 'div' }: CardProps) {
  const base = `rounded-card border bg-card shadow-card transition-[box-shadow,background-color,border-color] duration-base ${PAD[padding]}`;
  const state = selected ? 'border-primary bg-primary-soft' : 'border-border';
  const interactive = onClick ? 'cursor-pointer hover:shadow-card-hover text-left w-full' : '';
  if (onClick) {
    return (
      <button type="button" onClick={onClick} aria-pressed={selected} className={`${base} ${state} ${interactive} ${className}`}>
        {children}
      </button>
    );
  }
  return <Tag className={`${base} ${state} ${className}`}>{children}</Tag>;
}
