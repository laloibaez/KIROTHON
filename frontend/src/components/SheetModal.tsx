import { ReactNode, useEffect, useRef } from 'react';
import { X } from 'lucide-react';

interface SheetModalProps {
  title: string; subtitle?: string; onClose: () => void;
  /** false mientras se envía: no se puede cerrar ni con Escape. */
  closable?: boolean; size?: 'sm' | 'md' | 'lg'; children: ReactNode;
  /** Pie fijo: queda visible aunque el teclado ocupe la pantalla. */
  footer?: ReactNode;
}
const WIDTH = { sm: 'sm:max-w-sm', md: 'sm:max-w-md', lg: 'sm:max-w-lg' };

/** Hoja inferior en celular y diálogo centrado en PC. Cuerpo con scroll y pie fijo. */
export function SheetModal({ title, subtitle, onClose, closable = true, size = 'md', children, footer }: SheetModalProps) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && closable) closeRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [closable]);
  return (
    <div className="fixed inset-0 z-modal flex items-end sm:items-center justify-center bg-scrim sm:p-4 animate-fade-in" onClick={closable ? onClose : undefined}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()}
        className={`w-full ${WIDTH[size]} flex flex-col max-h-[100dvh] rounded-t-xl2 sm:rounded-xl2 border border-border bg-card shadow-card-hover outline-none overflow-hidden animate-fade-up`}>
        <div className="shrink-0 px-5 py-4 flex items-start justify-between gap-3 border-b border-border bg-gradient-soft">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-text">{title}</h2>
            {subtitle && <p className="text-xs text-text-soft truncate">{subtitle}</p>}
          </div>
          {closable && (
            <button onClick={onClose} aria-label="Cerrar" className="min-h-touch min-w-touch -mt-2 -mr-2 flex items-center justify-center rounded-full text-text-soft hover:text-text hover:bg-bg">
              <X size={18} aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">{children}</div>
        {footer && <div className="shrink-0 px-5 py-3 border-t border-border bg-card" style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>{footer}</div>}
      </div>
    </div>
  );
}
