import { ReactNode, useEffect, useRef } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}

/** Diálogo accesible: foco inicial, Escape para cerrar, clic fuera para cerrar. */
export function Modal({ title, onClose, children, footer }: ModalProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-modal flex items-end sm:items-center justify-center p-0 sm:p-4 bg-scrim animate-fade-in" onClick={onClose}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}
        className="w-full max-w-md max-h-[100dvh] overflow-y-auto rounded-t-xl2 sm:rounded-xl2 border border-border bg-card p-6 shadow-card-hover outline-none animate-fade-up" onClick={e => e.stopPropagation()}>
        <div className="flex items-start justify-between mb-3">
          <h2 className="text-lg font-semibold text-text">{title}</h2>
          <button onClick={onClose} aria-label="Cerrar" className="min-h-touch min-w-touch flex items-center justify-center -mt-2 -mr-2 text-text-soft hover:text-text">
            <X size={18} />
          </button>
        </div>
        {children}
        {footer && <div className="flex flex-wrap gap-2 mt-4">{footer}</div>}
      </div>
    </div>
  );
}
