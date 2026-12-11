import { useState } from 'react';
import { Copy, Share2, Check } from 'lucide-react';
import { Modal } from './Modal';
import { Button } from './Button';
import { Badge } from './Badge';

interface Props { title: string; url: string; isDemo?: boolean; onClose: () => void }

/** Compartir ficha: copiar enlace y Web Share API cuando el navegador la tiene. */
export function ShareModal({ title, url, isDemo, onClose }: Props) {
  const [copied, setCopied] = useState<'ok' | 'error' | null>(null);
  const canShare = typeof navigator.share === 'function';
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied('ok'); } catch { setCopied('error'); }
  };
  const share = async () => { try { await navigator.share({ title: `Trama · ${title}`, url }); } catch { /* cancelado */ } };

  return (
    <Modal title="Compartir ficha" onClose={onClose}
      footer={<>
        <Button onClick={copy}>{copied === 'ok' ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}{copied === 'ok' ? 'Enlace copiado' : 'Copiar enlace'}</Button>
        {canShare && <Button variant="secondary" onClick={share}><Share2 size={16} aria-hidden="true" />Compartir</Button>}
        <Button variant="ghost" onClick={onClose}>Cerrar</Button>
      </>}>
      <p className="text-sm font-medium text-text mb-1">{title}</p>
      <p className="text-xs text-text-soft mb-3">La ficha muestra la fuente, la fecha y el estado de la evidencia. No incluye datos personales.</p>
      {isDemo && <Badge variant="demo" className="mb-3">Incluye datos de ejemplo</Badge>}
      <input readOnly value={url} aria-label="Enlace de la ficha" onFocus={e => e.currentTarget.select()}
        className="w-full rounded-card border border-border bg-bg text-text px-3 text-xs min-h-touch" />
      {copied === 'error' && <p className="text-xs text-high-fg mt-2" role="alert">No se pudo copiar. Selecciona el enlace y cópialo a mano.</p>}
    </Modal>
  );
}
