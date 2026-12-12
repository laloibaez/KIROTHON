import { useState, useEffect, useMemo } from 'react';
import { Search, ChevronRight, Navigation, X, TriangleAlert } from 'lucide-react';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { PriorityBadge } from '../components/PriorityBadge';
import { MapView } from '../components/MapView';
import { IncidentCategory, IncidentSummary, PublicReport, CATEGORY_LABELS, TYPE_LABELS } from '../types';
import { incidentPriority, reportPriority, timeAgo, distanceMeters } from '../lib/priority';

type Filter = 'all' | IncidentCategory;
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Todos' },
  { id: 'emergencia', label: 'Emergencias' },
  { id: 'aviso', label: 'Avisos' },
  { id: 'pendiente', label: 'Pendientes' },
];

interface Props {
  incidents: IncidentSummary[];
  reports: PublicReport[];
  error: string | null;
  onOpen: (i: IncidentSummary) => void;
}

/** Mapa del celular: buscador, filtros, aviso cercano y tarjeta inferior. */
export default function MapPage({ incidents, reports, error, onOpen }: Props) {
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<IncidentSummary | null>(null);
  const [selectedReport, setSelectedReport] = useState<PublicReport | null>(null);
  const [pos, setPos] = useState<[number, number] | null>(null);

  useEffect(() => {
    navigator.geolocation?.getCurrentPosition(p => setPos([p.coords.latitude, p.coords.longitude]), () => setPos(null), { timeout: 6000 });
  }, []);

  const q = query.trim().toLowerCase();
  const shown = useMemo(() => incidents.filter(i =>
    (filter === 'all' || i.category === filter) &&
    (!q || [i.title, i.district, i.province, i.locationLabel].some(v => v?.toLowerCase().includes(q)))), [incidents, filter, q]);
  const shownReports = filter === 'all' || filter === 'pendiente' ? reports.filter(r => r.status !== 'resolved') : [];

  const nearby = pos ? shown.find(i => i.category === 'emergencia' && i.lat !== null && i.lng !== null && distanceMeters(pos[0], pos[1], i.lat, i.lng) < 3000) : undefined;
  const noMatch = q && shown.length === 0;

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden">
      <div className="absolute inset-0">
        <MapView incidents={shown} reports={shownReports} selectedId={selected?.incidentId}
          onSelect={i => { setSelected(i); setSelectedReport(null); }} onSelectReport={r => { setSelectedReport(r); setSelected(null); }}
          flyTo={selected && selected.lat !== null && selected.lng !== null ? [selected.lat, selected.lng] : undefined} />
      </div>

      <div className="absolute top-0 inset-x-0 z-map-ui px-3 pt-3 flex flex-col gap-2 pointer-events-none">
        <label className="flex items-center gap-2 rounded-full px-4 shadow-card-hover pointer-events-auto border border-border surface-glass min-h-touch">
          <Search size={16} className="text-text-soft" aria-hidden="true" />
          <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Buscar distrito o lugar" aria-label="Buscar distrito o lugar"
            className="flex-1 bg-transparent text-sm outline-none min-h-touch text-text placeholder:text-text-soft" />
          <Badge variant="demo">Piloto Lambayeque</Badge>
        </label>
        <div className="flex gap-2 overflow-x-auto no-scrollbar pointer-events-auto" role="group" aria-label="Filtrar por tipo">
          {FILTERS.map(f => {
            const on = filter === f.id;
            return (
              <button key={f.id} onClick={() => setFilter(f.id)} aria-pressed={on}
                className={`px-4 rounded-full text-xs font-medium whitespace-nowrap border min-h-touch transition-colors duration-fast ${on ? 'bg-primary text-primary-fg border-primary' : 'bg-card text-text border-border'}`}>
                {f.label}
              </button>
            );
          })}
        </div>
        {error && (
          <p role="alert" className="pointer-events-auto rounded-card px-3 py-2 text-xs bg-high-bg text-high-fg border border-high">
            No se pudieron cargar los incidentes: {error}
          </p>
        )}
        {noMatch && <p className="pointer-events-auto rounded-card px-3 py-2 text-xs bg-card text-text border border-border">Sin coincidencias para “{query}”. Puede que la zona no tenga datos todavía.</p>}
        {nearby && !selected && (
          <button onClick={() => setSelected(nearby)} className="flex items-start gap-2 rounded-card px-3 py-2 shadow-card text-left pointer-events-auto border border-high bg-high-bg min-h-touch">
            <Navigation size={16} className="mt-0.5 shrink-0 text-high-fg" aria-hidden="true" />
            <span className="min-w-0 text-high-fg">
              <span className="block text-xs font-semibold">Emergencia registrada cerca</span>
              <span className="block text-xs truncate">{nearby.title} · {timeAgo(nearby.eventDate)}</span>
            </span>
          </button>
        )}
      </div>

      {selected && (
        <div className="absolute inset-x-3 z-map-ui bottom-24">
          <Card className="shadow-card-hover">
            <div className="flex items-start justify-between gap-2 mb-2">
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate text-text">{selected.title}</p>
                <p className="text-xs text-text-soft">{selected.locationLabel ?? selected.district} · {timeAgo(selected.eventDate)}</p>
              </div>
              <button onClick={() => setSelected(null)} aria-label="Cerrar tarjeta" className="min-h-touch min-w-touch flex items-center justify-center text-text-soft -mt-2 -mr-2"><X size={16} /></button>
            </div>
            <div className="flex flex-wrap gap-1 mb-2">
              <PriorityBadge priority={incidentPriority(selected)} label={CATEGORY_LABELS[selected.category]} />
              {selected.isDemo && <Badge variant="demo">Incluye ejemplos</Badge>}
            </div>
            {selected.summary && <p className="text-xs mb-1 line-clamp-2 text-text-soft">{selected.summary}</p>}
            <button onClick={() => onOpen(selected)} className="flex items-center gap-1 text-sm font-semibold min-h-touch text-primary">
              Ver detalle del incidente <ChevronRight size={16} aria-hidden="true" />
            </button>
          </Card>
        </div>
      )}
      {selectedReport && (
        <div className="absolute inset-x-3 z-map-ui bottom-24">
          <Card className="shadow-card-hover">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-text">Reporte ciudadano</p>
                <p className="text-xs text-text-soft">{selectedReport.type ? TYPE_LABELS[selectedReport.type] : 'Sin clasificar'} · {timeAgo(selectedReport.createdAt)}</p>
              </div>
              <button onClick={() => setSelectedReport(null)} aria-label="Cerrar tarjeta" className="min-h-touch min-w-touch flex items-center justify-center text-text-soft -mt-2 -mr-2"><X size={16} /></button>
            </div>
            <div className="flex flex-wrap gap-1 mt-2"><PriorityBadge priority={reportPriority(selectedReport)} /><Badge variant="neutral">Sin corroborar</Badge></div>
            <p className="text-xs mt-2 text-text-soft flex gap-1"><TriangleAlert size={14} className="shrink-0" aria-hidden="true" />Aporte aislado: ubicación aproximada (~110 m) y sin detalles públicos.</p>
          </Card>
        </div>
      )}
    </div>
  );
}
