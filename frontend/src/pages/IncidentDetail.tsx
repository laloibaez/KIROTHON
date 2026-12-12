import { useState } from 'react';
import { ArrowLeft, Eye, TrendingDown, Share2, Info, FileText, ExternalLink, Link2, Flag } from 'lucide-react';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { Button } from '../components/Button';
import { PriorityBadge } from '../components/PriorityBadge';
import { ShareModal } from '../components/ShareModal';
import { CATEGORY_LABELS, INCIDENT_STATUS_LABELS, BACKING_LABELS, IncidentDetail as Detail } from '../types';
import { incidentPriority, formatDateTime, timeAgo } from '../lib/priority';
import { incidentConfidence } from '../lib/confidence';
import { useIncident, useLocalFlags } from '../hooks/useApp';
import { useSession } from '../lib/session';
import { ACCOUNTS_ENABLED } from '../config';
import { navigate } from '../router';
import RetiredIncident from './RetiredIncident';
import RemovalFlow from '../components/RemovalFlow';
import SessionModal from '../components/SessionModal';
import { CardSkeleton } from '../components/Skeleton';

interface Props { id: string; onBack: () => void; backLabel: string }

type Event = { at?: string; kind: 'oficial' | 'ejemplo' | 'vecinal' | 'sistema'; text: string };

function timeline(d: Detail): Event[] {
  const ev: Event[] = [
    ...d.sources.map(s => ({ at: s.date, kind: (s.isSimulated ? 'ejemplo' : 'oficial') as Event['kind'], text: `${s.institution ?? 'Fuente'}: ${s.title ?? 'registro'}` })),
    ...d.citizenObservations.map(o => ({ at: o.date, kind: (o.isSimulated ? 'ejemplo' : 'vecinal') as Event['kind'], text: o.text ?? '' })),
    ...d.history.map(h => ({ at: h.date, kind: 'sistema' as const, text: h.event ?? '' })),
  ];
  return ev.sort((a, b) => String(a.at ?? '').localeCompare(String(b.at ?? '')));
}

const KIND: Record<Event['kind'], { label: string; variant: 'verified' | 'demo' | 'neutral' | 'primary' }> = {
  oficial: { label: 'Oficial', variant: 'verified' },
  ejemplo: { label: 'Ejemplo', variant: 'demo' },
  vecinal: { label: 'Aporte vecinal', variant: 'neutral' },
  sistema: { label: 'Trama', variant: 'neutral' },
};

export default function IncidentDetail({ id, onBack, backLabel }: Props) {
  const { data, retired, loading, error, notFound } = useIncident(id);
  const [share, setShare] = useState(false);
  const session = useSession();
  const [removal, setRemoval] = useState<'closed' | 'login' | 'form'>('closed');
  const { flags, set } = useLocalFlags();

  const back = (
    <button onClick={onBack} className="flex items-center gap-1 text-sm font-medium min-h-touch text-primary">
      <ArrowLeft size={16} aria-hidden="true" /> {backLabel}
    </button>
  );

  if (retired) return <RetiredIncident notice={retired} onMap={() => navigate('/mapa')} />;
  if (loading) return <div className="max-w-5xl mx-auto px-4 py-4">{back}<div className="mt-6 grid gap-3 max-w-2xl" role="status" aria-label="Cargando la ficha"><CardSkeleton rows={4} /><CardSkeleton /></div></div>;
  if (!data) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-4">{back}
        <p className="mt-6 text-sm text-text-soft" role="alert">{notFound ? 'Este incidente no existe o ya no está publicado.' : `No se pudo cargar la ficha: ${error}`}</p>
      </div>
    );
  }

  const conf = incidentConfidence(data);
  const events = timeline(data);
  const officials = data.sources.filter(s => !s.isSimulated);
  const mine = flags[data.incidentId];
  const url = `${window.location.origin}/incidentes/${encodeURIComponent(data.slug || data.incidentId)}`;
  const records = data.sources.length + data.citizenObservations.length;

  return (
    <div className="max-w-6xl mx-auto w-full px-4 py-4 pb-28 md:pb-8">
      <div className="flex items-center justify-between mb-3">
        {back}
        <Button onClick={() => setShare(true)}><Share2 size={16} aria-hidden="true" />Compartir ficha</Button>
      </div>

      <h1 className="text-2xl lg:text-3xl font-bold mb-1 text-text">{data.title}</h1>
      <p className="text-sm text-text-soft mb-2">{data.locationLabel ?? data.district}</p>
      <div className="flex flex-wrap items-center gap-2 mb-1">
        <PriorityBadge priority={incidentPriority(data)} label={CATEGORY_LABELS[data.category]} />
        <Badge variant="neutral">{INCIDENT_STATUS_LABELS[data.status ?? ''] ?? data.status}</Badge>
        {data.backing && <Badge variant={data.backing === 'registro_oficial' ? 'verified' : 'neutral'}>{BACKING_LABELS[data.backing] ?? data.backing}</Badge>}
        {data.isDemo && <Badge variant="demo">Incluye datos de ejemplo</Badge>}
      </div>
      <p className="text-xs mb-4 text-text-soft">
        Evento: {formatDateTime(data.eventDate)} · Publicado: {formatDateTime(data.publishedAt)} · Última consulta a la fuente: {formatDateTime(data.retrievedAt)}
      </p>

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="flex flex-col gap-4">
          {data.whatIsHappening && (
            <Card as="section">
              <h2 className="text-sm font-semibold mb-2 flex items-center gap-2 text-text"><Info size={16} aria-hidden="true" />¿Qué está sucediendo?</h2>
              <p className="text-sm text-text">{data.whatIsHappening}</p>
            </Card>
          )}

          <Card as="section">
            <div className="flex items-baseline justify-between mb-2">
              <h2 className="text-sm font-semibold text-text">Confianza del sistema</h2>
              <span className="text-lg font-bold text-text">{conf.total === null ? 'No disponible' : `${conf.total}/100`}</span>
            </div>
            <div className="h-2 rounded-full overflow-hidden mb-3 bg-border" role="progressbar" aria-valuenow={conf.total ?? 0} aria-valuemin={0} aria-valuemax={100} aria-label="Confianza del sistema">
              <div className="h-full rounded-full bg-primary" style={{ width: `${conf.total ?? 0}%` }} />
            </div>
            <ul className="text-xs grid gap-1 text-text-soft">
              {conf.factors.map(f => (
                <li key={f.key} className="flex justify-between gap-2">
                  <span>{f.label}{f.note ? ` (${f.note})` : ''}</span>
                  <span>{f.points === null ? 'no disponible' : `${f.points}/${f.max}`}</span>
                </li>
              ))}
            </ul>
            <p className="text-xs mt-2 text-text-soft">Suma de los factores disponibles sobre su máximo. No es una validación oficial.</p>
          </Card>

          <Card as="section">
            <h2 className="text-sm font-semibold mb-3 text-text">Línea de tiempo de la evidencia</h2>
            <ol className="relative border-l border-border ml-2 grid gap-4">
              {events.map((e, n) => (
                <li key={n} className="ml-4">
                  <span className="absolute -left-1.5 mt-1.5 w-3 h-3 rounded-full bg-primary border-2 border-card" aria-hidden="true" />
                  <div className="flex flex-wrap items-center gap-2">
                    <time className="text-xs font-semibold text-primary">{formatDateTime(e.at)}</time>
                    <Badge variant={KIND[e.kind].variant}>{KIND[e.kind].label}</Badge>
                  </div>
                  <p className="text-sm text-text mt-0.5">{e.text}</p>
                </li>
              ))}
            </ol>
          </Card>

          <Card as="section">
            <h2 className="text-sm font-semibold mb-1 flex items-center gap-2 text-text"><Link2 size={16} aria-hidden="true" />Por qué aparecen juntos</h2>
            <p className="text-xs text-text-soft">
              {records > 1
                ? `Esta ficha reúne ${records} registros que coinciden en distrito, tipo de evento y fechas cercanas. La asociación no implica certeza: cada registro conserva su fuente y su fecha.`
                : 'Por ahora solo hay un registro en esta ficha.'}
            </p>
          </Card>

          <div className="grid gap-2 sm:grid-cols-2">
            <Button size="lg" variant={mine === 'seen' ? 'secondary' : 'primary'} onClick={() => set(data.incidentId, 'seen')}>
              <Eye size={18} aria-hidden="true" />{mine === 'seen' ? 'Marcaste: también lo ves' : 'Yo también lo veo'}
            </Button>
            <Button size="lg" variant="secondary" onClick={() => set(data.incidentId, 'decreasing')}>
              <TrendingDown size={18} aria-hidden="true" />{mine === 'decreasing' ? 'Marcaste: observas descenso' : 'Observo descenso'}
            </Button>
          </div>
          {mine && <p className="text-xs text-text-soft">Tu marca se guarda solo en este dispositivo; todavía no se envía al servidor.</p>}
        </div>

        <aside className="flex flex-col gap-4">
          <Card as="section">
            <h2 className="text-sm font-semibold mb-2 flex items-center gap-2 text-text"><FileText size={16} aria-hidden="true" />Fuentes oficiales</h2>
            {officials.length === 0 && <p className="text-xs text-text-soft">No hay fuentes oficiales vinculadas a este incidente.</p>}
            <ul className="grid gap-3">
              {officials.map(s => (
                <li key={s.id ?? s.url}>
                  <p className="text-xs font-semibold text-text-soft">{s.institution}{s.recordType === 'oficial_archivado' ? ' · copia archivada' : ''}</p>
                  <p className="text-sm font-medium text-text">{s.title}</p>
                  <p className="text-xs text-text-soft">Fecha del registro: {formatDateTime(s.date)} · Consultado {timeAgo(s.retrievedAt)}</p>
                  {s.description && <p className="text-xs mt-1 text-text">{s.description}</p>}
                  {s.url && (
                    <a href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-semibold text-primary min-h-touch">
                      Ver el original <ExternalLink size={14} aria-hidden="true" />
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </Card>
          {ACCOUNTS_ENABLED && (
            <Card as="section" accent="amber">
              <h2 className="text-sm font-semibold mb-1 flex items-center gap-2 text-text"><Flag size={16} aria-hidden="true" />¿Ya no es vigente?</h2>
              <p className="text-xs text-text-soft mb-2">Toma una foto nueva del lugar. Si la verificación con IA la respalda, el incidente se retira. El enlace se conserva con su historial.</p>
              <Button variant="secondary" fullWidth onClick={() => setRemoval(session ? 'form' : 'login')}>Solicitar retiro</Button>
            </Card>
          )}
          {data.illustrationLabel && <p className="text-xs text-text-soft">{data.illustrationLabel}</p>}
        </aside>
      </div>

      {removal === 'login' && <SessionModal onClose={() => setRemoval('closed')} onSignedIn={() => setRemoval('form')} purpose="Para solicitar el retiro de un incidente inicia sesión. Tendrás que tomar una foto desde Trama." />}
      {removal === 'form' && <RemovalFlow incidentId={data.incidentId} incidentTitle={data.title} onClose={() => setRemoval('closed')} onRetired={() => setRemoval('closed')} />}
      {share && <ShareModal title={data.title} url={url} isDemo={data.isDemo} onClose={() => setShare(false)} />}
    </div>
  );
}
