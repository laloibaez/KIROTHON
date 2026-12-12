import { ReactNode, ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  children: ReactNode;
  fullWidth?: boolean;
  loading?: boolean;
}

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-gradient-brand text-primary-fg shadow-glow hover:brightness-110 active:translate-y-px',
  secondary: 'bg-card text-text border border-border shadow-soft hover:border-primary hover:text-primary active:translate-y-px',
  ghost: 'bg-transparent text-text-soft hover:bg-primary-soft hover:text-primary',
  danger: 'bg-high text-on-high shadow-soft hover:brightness-110 active:translate-y-px',
};

/** Todos los tamaños cumplen el mínimo táctil de 44px. */
const SIZES: Record<Size, string> = {
  sm: 'px-3.5 text-sm min-h-touch',
  md: 'px-5 text-sm min-h-touch',
  lg: 'px-7 text-base min-h-12',
};

export function Button({ variant = 'primary', size = 'md', children, fullWidth = false, loading = false, className = '', disabled, type = 'button', ...props }: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 rounded-card font-semibold transition-[filter,background-color,border-color,color,transform] duration-fast disabled:opacity-50 disabled:cursor-not-allowed ${VARIANTS[variant]} ${SIZES[size]} ${fullWidth ? 'w-full' : ''} ${className}`}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading && (
        <svg className="animate-spin h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
        </svg>
      )}
      {children}
    </button>
  );
}
