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
  primary: 'bg-primary text-primary-fg hover:bg-primary-hover',
  secondary: 'bg-card text-text border border-border hover:bg-bg',
  ghost: 'bg-transparent text-text-soft hover:bg-bg hover:text-text',
  danger: 'bg-high text-on-high hover:opacity-90',
};

/** Todos los tamaños cumplen el mínimo táctil de 44px. */
const SIZES: Record<Size, string> = {
  sm: 'px-3 text-sm min-h-touch',
  md: 'px-4 text-sm min-h-touch',
  lg: 'px-6 text-base min-h-12',
};

export function Button({ variant = 'primary', size = 'md', children, fullWidth = false, loading = false, className = '', disabled, type = 'button', ...props }: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 rounded-card font-semibold transition-[background-color,opacity] duration-fast disabled:opacity-50 disabled:cursor-not-allowed ${VARIANTS[variant]} ${SIZES[size]} ${fullWidth ? 'w-full' : ''} ${className}`}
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
