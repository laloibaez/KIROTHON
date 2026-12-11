import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

interface ToastProps {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss: () => void;
  duration?: number;
}

export function Toast({ message, actionLabel, onAction, onDismiss, duration = 6000 }: ToastProps) {
  const [leaving, setLeaving] = useState(false);
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;

  const close = () => { setLeaving(true); setTimeout(() => dismissRef.current(), 200); };

  useEffect(() => {
    const t = setTimeout(close, duration);
    return () => clearTimeout(t);
  }, [duration, message]);

  return (
    <div role="status" aria-live="polite"
      className={`fixed bottom-24 md:bottom-6 left-1/2 z-toast flex items-center gap-3 px-4 py-3 rounded-card border border-border bg-card text-text shadow-card-hover text-sm font-medium max-w-[92vw] ${leaving ? 'toast-leave' : 'toast-enter'}`}>
      <span>{message}</span>
      {actionLabel && onAction && (
        <button onClick={() => { onAction(); close(); }} className="font-semibold underline underline-offset-2 text-primary min-h-touch px-1">
          {actionLabel}
        </button>
      )}
      <button onClick={close} aria-label="Cerrar aviso" className="min-h-touch min-w-touch flex items-center justify-center text-text-soft">
        <X size={14} />
      </button>
    </div>
  );
}
