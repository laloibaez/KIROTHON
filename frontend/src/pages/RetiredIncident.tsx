import { ArchiveX, ArrowLeft } from 'lucide-react';
import { Card } from '../components/Card';
import { Button } from '../components/Button';
import { IconChip } from '../components/IconChip';
import { formatDateTime } from '../lib/priority';
import { RetiredNotice } from '../types';

/** Enlace de un incidente retirado (HTTP 410): conserva ID e historial, sin mostrarlo como activo. */
export default function RetiredIncident({ notice, onMap }: { notice: RetiredNotice; onMap: () => void }) {
  return (
    <div className="max-w-lg mx-auto px-4 py-10 grid gap-4">
      <Card padding="lg" className="text-center grid gap-2 justify-items-center">
        <IconChip size="lg" tone="neutral"><ArchiveX size={28} /></IconChip>
        <h1 className="text-xl font-bold text-text">Incidente retirado</h1>
        <p className="text-sm text-text-soft">{notice.title ? `«${notice.title}» ya no aparece en el mapa ni en el monitor.` : 'Este incidente ya no aparece en el mapa ni en el monitor.'}</p>
        <p className="text-xs text-text-soft">{notice.retiredAt && `Retirado el ${formatDateTime(notice.retiredAt)} · `}ID <span className="font-mono">{notice.incidentId}</span></p>
        {notice.retirementReason && <p className="text-sm text-text pt-1"><span className="font-semibold">Motivo:</span> {notice.retirementReason}</p>}
      </Card>
      {notice.history.length > 0 && (
        <Card as="section">
          <h2 className="text-sm font-semibold text-text mb-3">Historial</h2>
          <ol className="relative border-l border-border ml-2 grid gap-4">
            {notice.history.map((h, i) => (
              <li key={i} className="ml-4">
                <span className="absolute -left-1.5 mt-1.5 w-3 h-3 rounded-full bg-primary border-2 border-card" aria-hidden="true" />
                <p className="text-xs text-text-soft">{formatDateTime(h.date)}</p>
                <p className="text-sm text-text">{h.event}</p>
              </li>
            ))}
          </ol>
        </Card>
      )}
      <div className="text-center"><Button size="lg" onClick={onMap}><ArrowLeft size={16} aria-hidden="true" />Volver al mapa</Button></div>
    </div>
  );
}
