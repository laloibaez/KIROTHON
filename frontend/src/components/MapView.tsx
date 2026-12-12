import { useEffect, useRef, ReactNode } from 'react';
import { MapContainer, TileLayer, Marker, Circle, ZoomControl, Tooltip, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ExternalLink, ChevronRight, Pencil } from 'lucide-react';
import { IncidentSummary, PublicReport, LiveAlert, LiveKind, TYPE_LABELS, CATEGORY_LABELS, LIVE_KIND_LABELS, LIVE_SEVERITY_LABELS } from '../types';
import { incidentPriority, reportPriority, PRIORITY_SYMBOL, PRIORITY_LABEL, Priority, timeAgo } from '../lib/priority';

export const LAMBAYEQUE: [number, number] = [-6.7714, -79.8409];
export const PERU_VIEW: { center: [number, number]; zoom: number } = { center: [-9.4, -75.3], zoom: 5 };
export const LAMBAYEQUE_VIEW: { center: [number, number]; zoom: number } = { center: LAMBAYEQUE, zoom: 11 };

const GLYPH: Record<LiveKind, string> = {
  sismo: '<polyline points="2 12 6 12 9 5 14 19 17 12 22 12"/>',
  lluvia: '<path d="M17 14a4 4 0 0 0 0-8 5.5 5.5 0 0 0-10.7 1.5A3.5 3.5 0 0 0 7 14"/><path d="M8 17v3M12 17v3M16 17v3"/>',
  evento: '<path d="M12 3 22 20H2z"/><path d="M12 10v4M12 17h.01"/>',
  prensa: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 9h8M8 13h8M8 17h5"/>',
  emergencia: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5h.01"/>',
};

function icon(p: Priority, label: string, opts: { selected?: boolean; report?: boolean } = {}) {
  const cls = `trama-marker ${p}${opts.report ? ' is-report' : ''}${opts.selected ? ' selected' : ''}`;
  return L.divIcon({
    className: '',
    html: `<div class="${cls}" role="img" aria-label="${label.replace(/"/g, '')}">${PRIORITY_SYMBOL[p]}</div>`,
    iconSize: opts.report ? [24, 24] : [32, 32], iconAnchor: opts.report ? [12, 12] : [16, 16],
  });
}
function alertIcon(a: LiveAlert, selected: boolean) {
  const cls = `trama-marker ${a.severity} is-alert${selected ? ' selected' : ''}${a.edited ? ' edited' : ''}`;
  const label = `${LIVE_KIND_LABELS[a.kind]}: ${a.title}`.replace(/"/g, '');
  return L.divIcon({
    className: '',
    html: `<div class="${cls}" role="img" aria-label="${label}"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${GLYPH[a.kind]}</svg></div>`,
    iconSize: [28, 28], iconAnchor: [14, 14],
  });
}
const alertRadius = (a: LiveAlert) =>
  a.kind === 'sismo' ? (a.severity === 'high' ? 40000 : a.severity === 'amber' ? 25000 : 12000) : a.kind === 'lluvia' ? 18000 : a.kind === 'evento' ? 10000 : 6000;

function FlyTo({ target }: { target?: [number, number] }) {
  const map = useMap();
  useEffect(() => { if (target) map.flyTo(target, Math.max(map.getZoom(), 9), { duration: 0.6 }); }, [target, map]);
  return null;
}
function ViewController({ view }: { view?: { center: [number, number]; zoom: number } }) {
  const map = useMap();
  useEffect(() => { if (view) map.flyTo(view.center, view.zoom, { duration: 0.8 }); }, [view?.center[0], view?.center[1], view?.zoom, map]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
/** Marcador que abre su globo al elegirlo desde la lista. */
function SelMarker({ selected, children, ...props }: React.ComponentProps<typeof Marker> & { selected?: boolean }) {
  const ref = useRef<L.Marker>(null);
  useEffect(() => {
    if (!selected) return;
    const t = setTimeout(() => ref.current?.openPopup(), 700);
    return () => clearTimeout(t);
  }, [selected]);
  return <Marker ref={ref} {...props}>{children}</Marker>;
}
/** Toque largo en celular (contextmenu) abre el globo igual que el clic. */
const openOnLongPress = (e: L.LeafletEvent) => { (e.target as L.Layer).openPopup?.(); };

function IncidentPopup({ i, onOpen }: { i: IncidentSummary; onOpen?: (i: IncidentSummary) => void }) {
  return (
    <div className="grid gap-1.5 w-60">
      <p className="text-sm font-semibold leading-snug">{i.title}</p>
      <p className="text-xs opacity-80">{i.locationLabel ?? i.district} · {timeAgo(i.eventDate)}</p>
      <p className="text-xs font-semibold">{CATEGORY_LABELS[i.category]} · {PRIORITY_LABEL[incidentPriority(i)]}</p>
      {i.summary && <p className="text-xs opacity-90 line-clamp-4">{i.summary}</p>}
      {onOpen && <button onClick={() => onOpen(i)} className="inline-flex items-center gap-1 text-xs font-semibold text-primary min-h-touch w-fit">Ver ficha completa <ChevronRight size={14} aria-hidden="true" /></button>}
    </div>
  );
}
export function AlertPopup({ a, onEdit }: { a: LiveAlert; onEdit?: (a: LiveAlert) => void }) {
  return (
    <div className="grid gap-1.5 w-64">
      <p className="text-xs font-semibold uppercase tracking-wide opacity-70">{LIVE_KIND_LABELS[a.kind]} · {LIVE_SEVERITY_LABELS[a.severity]}</p>
      <p className="text-sm font-semibold leading-snug">{a.title}</p>
      <p className="text-xs opacity-80">{a.place ?? 'Perú'}{a.metric ? ` · ${a.metric}` : ''} · {timeAgo(a.time)}</p>
      {a.summary && <p className="text-xs opacity-90 line-clamp-5">{a.summary}</p>}
      {a.precision === 'aproximada' && <p className="text-xs opacity-70">Ubicación aproximada (centro del lugar nombrado).</p>}
      {a.edited && <p className="text-xs font-semibold text-verified-fg">Corregida por administración{a.editedBy ? ` (${a.editedBy})` : ''}.</p>}
      <div className="flex flex-wrap items-center gap-3">
        {a.url ? <a href={a.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-primary min-h-touch">Fuente: {a.source} <ExternalLink size={12} aria-hidden="true" /></a>
          : <span className="text-xs opacity-70">Fuente: {a.source}</span>}
        {onEdit && <button onClick={() => onEdit(a)} className="inline-flex items-center gap-1 text-xs font-semibold text-primary min-h-touch"><Pencil size={12} aria-hidden="true" />Corregir</button>}
      </div>
    </div>
  );
}
const tipOf = (i: IncidentSummary) => `${i.title} · ${CATEGORY_LABELS[i.category]} · ${timeAgo(i.eventDate)}`;

interface MapViewProps {
  incidents?: IncidentSummary[];
  reports?: PublicReport[];
  alerts?: LiveAlert[];
  selectedId?: string | null;
  selectedAlertId?: string | null;
  onSelect?: (i: IncidentSummary) => void;
  onSelectReport?: (r: PublicReport) => void;
  onSelectAlert?: (a: LiveAlert) => void;
  onOpenIncident?: (i: IncidentSummary) => void;
  /** Solo administración: botón «Corregir» en el globo de una alerta. */
  onEditAlert?: (a: LiveAlert) => void;
  center?: [number, number];
  zoom?: number;
  view?: { center: [number, number]; zoom: number };
  interactive?: boolean;
  flyTo?: [number, number];
  children?: ReactNode;
}

/** Leaflet + OSM. Círculos y marcadores muestran info al pasar el cursor, tocar o mantener pulsado. */
export function MapView({ incidents = [], reports = [], alerts = [], selectedId, selectedAlertId, onSelect, onSelectReport, onSelectAlert, onOpenIncident, onEditAlert, center = LAMBAYEQUE, zoom = 11, view, interactive = true, flyTo, children }: MapViewProps) {
  const located = incidents.filter((i): i is IncidentSummary & { lat: number; lng: number } => typeof i.lat === 'number' && typeof i.lng === 'number');
  const rep = reports.filter((r): r is PublicReport & { lat: number; lng: number } => typeof r.lat === 'number' && typeof r.lng === 'number');
  const live = alerts.filter((a): a is LiveAlert & { lat: number; lng: number } => typeof a.lat === 'number' && typeof a.lng === 'number');
  return (
    <MapContainer center={center} zoom={zoom} zoomControl={false} dragging={interactive} scrollWheelZoom={interactive}
      doubleClickZoom={interactive} touchZoom={interactive} keyboard={interactive} style={{ height: '100%', width: '100%' }}>
      <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' />
      {interactive && <ZoomControl position="bottomright" />}
      <ViewController view={view} />
      <FlyTo target={flyTo} />

      {live.map(a => (
        <Circle key={`az-${a.id}`} center={[a.lat, a.lng]} radius={alertRadius(a)} className={`trama-zone ${a.severity}`} interactive={interactive}
          eventHandlers={{ click: () => onSelectAlert?.(a), contextmenu: openOnLongPress }}>
          <Tooltip sticky direction="top">{a.title} · {LIVE_SEVERITY_LABELS[a.severity]}</Tooltip>
          <Popup maxWidth={280}><AlertPopup a={a} onEdit={onEditAlert} /></Popup>
        </Circle>
      ))}
      {located.map(i => (
        <Circle key={`z-${i.incidentId}`} center={[i.lat, i.lng]} radius={incidentPriority(i) === 'high' ? 900 : 600}
          className={`trama-zone ${incidentPriority(i)}`} interactive={interactive}
          eventHandlers={{ click: () => onSelect?.(i), contextmenu: openOnLongPress }}>
          <Tooltip sticky direction="top">{tipOf(i)}</Tooltip>
          <Popup maxWidth={280}><IncidentPopup i={i} onOpen={onOpenIncident} /></Popup>
        </Circle>
      ))}
      {rep.map((r, n) => {
        const p = reportPriority(r);
        return (
          <Marker key={`r-${n}`} position={[r.lat, r.lng]} keyboard={interactive}
            icon={icon(p, `Reporte ciudadano: ${r.type ? TYPE_LABELS[r.type] : 'sin clasificar'}, ${PRIORITY_LABEL[p]}`, { report: true })}
            eventHandlers={{ click: () => onSelectReport?.(r), contextmenu: openOnLongPress }}>
            <Tooltip direction="top" offset={[0, -10]}>Reporte vecinal: {r.type ? TYPE_LABELS[r.type] : 'sin clasificar'} · {timeAgo(r.createdAt)}</Tooltip>
            <Popup maxWidth={260}>
              <div className="grid gap-1 w-52">
                <p className="text-sm font-semibold">Reporte vecinal</p>
                <p className="text-xs">{r.type ? TYPE_LABELS[r.type] : 'Sin clasificar'} · {timeAgo(r.createdAt)} · {PRIORITY_LABEL[p]}</p>
                <p className="text-xs opacity-80">Sin corroborar. Ubicación aproximada (~110 m) y sin detalles públicos.</p>
              </div>
            </Popup>
          </Marker>
        );
      })}
      {live.map(a => (
        <SelMarker key={`a-${a.id}`} selected={a.id === selectedAlertId} position={[a.lat, a.lng]} keyboard={interactive} icon={alertIcon(a, a.id === selectedAlertId)}
          eventHandlers={{ click: () => onSelectAlert?.(a), contextmenu: openOnLongPress }}>
          <Tooltip direction="top" offset={[0, -12]}>{LIVE_KIND_LABELS[a.kind]}: {a.title}{a.metric ? ` · ${a.metric}` : ''}</Tooltip>
          <Popup maxWidth={280}><AlertPopup a={a} onEdit={onEditAlert} /></Popup>
        </SelMarker>
      ))}
      {located.map(i => {
        const p = incidentPriority(i);
        return (
          <SelMarker key={i.incidentId} selected={i.incidentId === selectedId} position={[i.lat, i.lng]} keyboard={interactive}
            icon={icon(p, `${i.title}: ${CATEGORY_LABELS[i.category]}`, { selected: i.incidentId === selectedId })}
            eventHandlers={{ click: () => onSelect?.(i), contextmenu: openOnLongPress }}>
            <Tooltip direction="top" offset={[0, -14]}>{tipOf(i)}</Tooltip>
            <Popup maxWidth={280}><IncidentPopup i={i} onOpen={onOpenIncident} /></Popup>
          </SelMarker>
        );
      })}
      {children}
    </MapContainer>
  );
}
