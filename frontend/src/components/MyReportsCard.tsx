import { Clock, Eye, EyeOff, FileQuestion, ImageOff, Map as MapIcon, MapPin, RefreshCw, Radio } from 'lucide-react';
import { Card } from './Card';
import { Badge, BadgeVariant } from './Badge';
import { Button } from './Button';
import { EmptyState } from './EmptyState';
import { MyReport, ReportStatus, TYPE_LABELS, PHOTO_STATUS_LABELS } from '../types';
import { formatDateTime } from '../lib/priority';
import { useMyReports } from '../lib/myReports';
import { focusReport } from '../lib/focus';
import { navigate } from '../router';

const STATUS: Record<ReportStatus, { label: string; variant: BadgeVariant }> = {
  new: { label: 'Recibido', variant: 'neutral' },
  classified: { label: 'Pendiente de confirmar', variant: 'amber' },
  attended: { label: 'Confirmado por las autoridades', variant: 'verified' },
  resolved: { label: 'Resuelto', variant: 'verified' },
  discarded: { label: 'Descartado', variant: 'high' },
};

/** «Visto en 12 min»: tiempo entre el envío y la primera vez que una autoridad abrió el detalle. */
export function formatSeenIn(createdAt: string, firstSeenAt: string): string {
  const ms = new Date(firstSeenAt).getTime() - new Date(createdAt).getTime();
  if (!Number.isFinite(ms) || ms < 0) return 'Visto';
  const min = Math.floor(ms / 60000);
  if (min < 1) return 'Visto en menos de 1 min';
  if (min < 60) return `Visto en ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `Visto en ${h} h${min % 60 ? ` ${min % 60} min` : ''}`;
  const d = Math.floor(h / 24);
  return `Visto en ${d} ${d === 1 ? 'día' : 'días'}`;
}

function SeenLine({ r }: { r: MyReport }) {
  if (r.firstSeenAt) {
    return <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-verified-fg" title={`Una autoridad abrió el detalle el ${formatDateTime(r.firstSeenAt)}`}><Eye size={14} aria-hidden="true" />{formatSeenIn(r.createdAt, r.firstSeenAt)}</p>;
  }
  if (r.seenTracking) return <p className="inline-flex items-center gap-1.5 text-xs text-text-soft"><EyeOff size={14} aria-hidden="true" />Aún no visto</p>;
  return <p className="inline-flex items-center gap-1.5 text-xs text-text-soft" title="Este reporte es anterior a esa función: no hay hora registrada."><FileQuestion size={14} aria-hidden="true" />Sin registro</p>;
}

function Thumb({ r }: { r: MyReport }) {
  if (r.photoUrl) return <img src={r.photoUrl} alt="Miniatura de tu foto" loading="lazy" className="w-16 h-16 rounded-card object-cover shrink-0 border border-border" />;
  return (
    <span className="w-16 h-16 rounded-card shrink-0 border border-dashed border-border bg-bg text-text-soft flex flex-col items-center justify-center text-center gap-0.5">
      <ImageOff size={16} aria-hidden="true" /><span className="text-[10px] leading-tight">{r.hasPhoto ? 'No disponible' : 'Sin imagen'}</span>
    </span>
  );
}

export function MyReportCard({ r }: { r: MyReport }) {
  const st = r.status ? STATUS[r.status] : STATUS.new;
  const zone = r.zone?.distrito ? [r.zone.distrito, r.zone.provincia, r.zone.departamento].filter(Boolean).join(', ') : 'Sin zona';
  const canMap = r.lat !== null && r.lng !== null && r.status !== 'discarded' && r.status !== 'resolved';
  return (
    <Card as="article" padding="sm" accent={r.status === 'attended' || r.status === 'resolved' ? 'verified' : r.status === 'discarded' ? 'high' : 'amber'}>
      <div className="flex gap-3">
        <Thumb r={r} />
        <div className="min-w-0 flex-1 grid gap-1">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <p className="text-sm font-semibold text-text">{r.type ? TYPE_LABELS[r.type] : 'Sin clasificar aún'}</p>
            <Badge variant={st.variant}>{st.label}</Badge>
          </div>
          <p className="inline-flex items-center gap-1.5 text-xs text-text-soft"><Clock size={12} aria-hidden="true" />{formatDateTime(r.createdAt)}</p>
          <p className="inline-flex items-start gap-1.5 text-xs text-text-soft"><MapPin size={12} className="mt-0.5 shrink-0" aria-hidden="true" /><span>{zone}</span></p>
          {r.photoStatus && <p className="text-xs text-text-soft">{PHOTO_STATUS_LABELS[r.photoStatus]}</p>}
          <SeenLine r={r} />
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button size="sm" variant="secondary" disabled={!canMap} onClick={() => { focusReport({ createdAt: r.createdAt, lat: r.lat, lng: r.lng }); navigate('/mapa'); }}>
          <MapIcon size={14} aria-hidden="true" />Ver en mapa
        </Button>
        {!canMap && <span className="text-xs text-text-soft">{r.status === 'discarded' ? 'Descartado: no se muestra en el mapa.' : r.status === 'resolved' ? 'Resuelto: ya no está en el mapa.' : 'Sin ubicación.'}</span>}
      </div>
    </Card>
  );
}

/** «Mis reportes»: cada cuenta ve solo los suyos; se actualiza cada 10 s (visto, estado). */
export function MyReportsSection() {
  const { items, loading, error, updatedAt, refresh } = useMyReports();
  return (
    <section aria-labelledby="mis-reportes" className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="mis-reportes" className="text-base font-semibold text-text">Mis reportes</h2>
          <p className="text-xs text-text-soft">Solo tú los ves. «Visto» es la primera vez que una autoridad abrió el detalle.</p>
        </div>
        <div className="flex items-center gap-2">
          <span role="status" className="inline-flex items-center gap-1.5 rounded-full bg-verified-bg text-verified-fg px-2.5 py-1 text-xs font-semibold"><Radio size={12} aria-hidden="true" />En vivo{updatedAt ? ` · ${updatedAt.toLocaleTimeString('es-PE')}` : ''}</span>
          <Button size="sm" variant="ghost" onClick={() => void refresh()} aria-label="Actualizar mis reportes"><RefreshCw size={14} aria-hidden="true" /></Button>
        </div>
      </div>
      {error && <p role="alert" className="text-sm rounded-card p-3 bg-high-bg text-high-fg">No se pudieron cargar tus reportes: {error}</p>}
      {loading && items.length === 0 && <p className="text-sm text-text-soft" role="status">Cargando tus reportes…</p>}
      {!loading && !error && items.length === 0 && (
        <EmptyState icon={<FileQuestion size={24} />} title="Aún no tienes reportes con esta cuenta" text="Los que envíes con tu sesión iniciada aparecerán aquí. Los enviados sin cuenta no se pueden recuperar." />
      )}
      <ul className="grid gap-2 md:grid-cols-2">
        {items.map(r => <li key={r.reportId} className="min-w-0"><MyReportCard r={r} /></li>)}
      </ul>
    </section>
  );
}
