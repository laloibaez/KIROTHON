import { useMemo, useState } from 'react';
import { Layers, Megaphone, Users, RefreshCw, ChevronRight } from 'lucide-react';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { Button } from '../components/Button';
import { PriorityBadge } from '../components/PriorityBadge';
import { MapView } from '../components/MapView';
import { IncidentSummary, PublicReport, CATEGORY_LABELS, INCIDENT_STATUS_LABELS } from '../types';
import { incidentPriority, timeAgo, PRIORITY_LABEL, isClosed } from '../lib/priority';
import { IconChip } from '../components/IconChip';
import { SourceStatusBanner, SourceStatus } from '../components/SourceStatusBanner';

interface Props {
  incidents: IncidentSummary[];
  reports: PublicReport[];
  error: string | null;
  updatedAt: Date | null;
  source: SourceStatus | null;
  onRefresh: () => void;
  onOpen: (i: IncidentSummary) => void;
}

/** Monitor público (PC): 3 tarjetas de resumen, mapa a la izquierda e incidentes a la derecha. */
export default function Monitor({ incidents, reports, error, updatedAt, source, onRefresh, onOpen }: Props) {
  const [selId, setSelId] = useState<string | null>(null);
  const sorted = useMemo(() => [...incidents].sort((a, b) => {
    const rank = (i: IncidentSummary) => ({ high: 0, amber: 1, neutral: 2 })[incidentPriority(i)];
    const pa = rank(a), pb = rank(b);
    return pa - pb || String(b.eventDate ?? '').localeCompare(String(a.eventDate ?? ''));
  }), [incidents]);
  const sel = sorted.find(i => i.incidentId === selId);
  const pending = reports.filter(r => r.status === 'new' || r.status === 'classified').length;

  const kpi = [
    { Icon: Layers, n: incidents.filter(i => i.category === 'emergencia' && !isClosed(i.status)).length, t: 'Emergencias abiertas', s: `Más ${incidents.filter(i => isClosed(i.status)).length} expedientes cerrados en la fuente` },
    { Icon: Megaphone, n: incidents.filter(i => i.category === 'aviso').length, t: 'Avisos preventivos', s: 'Vigentes en el piloto' },
    { Icon: Users, n: pending, t: 'Reportes vecinales por corroborar', s: 'Ubicación aproximada' },
  ];

  return (
    <div className="max-w-7xl mx-auto w-full px-6 py-5">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-4">
        <div>
          <h1 className="text-3xl lg:text-4xl font-bold text-text">Monitor de incidentes</h1>
          <p className="text-sm text-text-soft">Registros oficiales y reportes vecinales, ordenados por prioridad informativa.</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-text-soft">Última consulta: {updatedAt ? updatedAt.toLocaleTimeString('es-PE') : '—'}</span>
          <Button variant="secondary" onClick={onRefresh}><RefreshCw size={14} aria-hidden="true" />Actualizar</Button>
        </div>
      </div>

      {source && <SourceStatusBanner status={source} />}
      {error && <p role="alert" className="text-sm rounded-card p-3 mb-4 bg-high-bg text-high-fg border border-high">No se pudieron cargar los incidentes: {error}</p>}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
        {kpi.map(({ Icon, n, t, s }, k) => (
          <Card key={t} accent={(['high', 'amber', 'primary'] as const)[k]} className="hover:shadow-card-hover">
            <div className="flex items-center gap-3">
              <IconChip size="lg" tone={(['high', 'amber', 'primary'] as const)[k]}><Icon size={24} /></IconChip>
              <div>
                <p className="text-3xl font-bold leading-none text-text">{n}</p>
                <p className="text-xs font-medium mt-1 text-text">{t}</p>
                <p className="text-xs text-text-soft">{s}</p>
              </div>
            </div>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(320px,1fr)]">
        <Card padding="none" className="overflow-hidden">
          <div className="px-4 pt-4 pb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-text">Incidentes por zona</h2>
            <span className="text-xs text-text-soft">{(['high', 'amber', 'neutral'] as const).map(p => PRIORITY_LABEL[p]).join(' · ')}</span>
          </div>
          <div className="h-[28rem]">
            <MapView incidents={sorted} reports={reports} selectedId={selId} onSelect={i => setSelId(i.incidentId)}
              flyTo={sel && sel.lat !== null && sel.lng !== null ? [sel.lat, sel.lng] : undefined} />
          </div>
        </Card>

        <Card padding="none" className="flex flex-col">
          <h2 className="text-sm font-semibold px-4 pt-4 pb-2 text-text">Incidentes recientes</h2>
          <ul className="overflow-y-auto px-2 pb-2 max-h-[26rem] stagger">
            {sorted.length === 0 && !error && <li className="p-4 text-sm text-text-soft">Sin datos disponibles para esta zona.</li>}
            {sorted.map(i => {
              const on = i.incidentId === selId;
              return (
                <li key={i.incidentId} className="mb-1">
                  <Card onClick={() => setSelId(i.incidentId)} selected={on} padding="sm" className="shadow-none" accent={incidentPriority(i)}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate text-text">{i.title}</p>
                        <p className="text-xs truncate text-text-soft">{i.locationLabel ?? i.district}</p>
                        <p className="text-xs mt-0.5 text-text-soft">{timeAgo(i.eventDate)} · {INCIDENT_STATUS_LABELS[i.status ?? ''] ?? i.status}</p>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <PriorityBadge priority={incidentPriority(i)} label={CATEGORY_LABELS[i.category]} />
                        {i.isDemo && <Badge variant="demo">Incluye ejemplos</Badge>}
                      </div>
                    </div>
                  </Card>
                </li>
              );
            })}
          </ul>
          {sel && (
            <div className="border-t border-border p-3">
              <Button fullWidth onClick={() => onOpen(sel)}>Ver ficha completa <ChevronRight size={16} aria-hidden="true" /></Button>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
