interface LogoProps {
  size?: 'sm' | 'md' | 'lg';
  /** Solo el símbolo (favicon, espacios pequeños). */
  markOnly?: boolean;
  className?: string;
}

const SIZES = { sm: { mark: 20, text: 'text-base' }, md: { mark: 26, text: 'text-xl' }, lg: { mark: 34, text: 'text-3xl' } };

/** Logo único de Trama: dos trazos que se cruzan (la trama de fuentes) + palabra. Colores por token. */
export function Logo({ size = 'md', markOnly = false, className = '' }: LogoProps) {
  const s = SIZES[size];
  return (
    <span className={`inline-flex items-center gap-1.5 font-bold tracking-tight select-none text-text ${className}`} aria-label="Trama" role="img">
      <svg width={s.mark * 1.4} height={s.mark} viewBox="0 0 34 24" fill="none" aria-hidden="true">
        <path d="M3 5 C 11 5, 14 19, 22 19 L 31 19" className="stroke-primary" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M3 19 C 11 19, 14 5, 22 5 L 31 5" className="stroke-text" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {!markOnly && <span className={`${s.text} leading-none`}>Trama</span>}
    </span>
  );
}
