import { memo, useCallback, useEffect, useMemo, useRef, useState, ReactNode } from 'react';
import { MapContainer, TileLayer, Marker, Circle, ZoomControl, Popup, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ExternalLink, ChevronRight, Pencil } from 'lucide-react';
import { IncidentSummary, PublicReport, LiveAlert, LiveKind, TYPE_LABELS, CATEGORY_LABELS, LIVE_KIND_LABELS, LIVE_SEVERITY_LABELS } from '../types';
import { incidentPriority, reportPriority, PRIORITY_SYMBOL, PRIORITY_LABEL, Priority, timeAgo } from '../lib/priority';
import { useTheme } from '../hooks/useTheme';
import { reportState, STATE_LABEL, STATE_SHORT, ReportState } from '../lib/reportState';

export const LAMBAYEQUE: [number, number] = [-6.7714, -79.8409];
export const PERU_VIEW: { center: [number, number]; zoom: number } = { center: [-9.4, -75.3], zoom: 5 };
export const LAMBAYEQUE_VIEW: { center: [number, number]; zoom: number } = { center: LAMBAYEQUE, zoom: 11 };

/** Duración del vuelo al elegir una zona o un sitio (igual que el mapa de referencia). */
const FLY_SECONDS = 1.1;
/** Tope de pines dibujados a la vez (los de mayor prioridad entran primero). */
const MAX_PINS = 350;
/** Un círculo de zona más chico que esto (px) no se dibuja: el pin ya lo representa. */
const MIN_ZONE_PX = 7;

export const GLYPH: Record<LiveKind, string> = {
  sismo: '<polyline points="2 12 6 12 9 5 14 19 17 12 22 12"/>',
  lluvia: '<path d="M17 14a4 4 0 0 0 0-8 5.5 5.5 0 0 0-10.7 1.5A3.5 3.5 0 0 0 7 14"/><path d="M8 17v3M12 17v3M16 17v3"/>',
  evento: '<path d="M12 3 22 20H2z"/><path d="M12 10v4M12 17h.01"/>',
  prensa: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 9h8M8 13h8M8 17h5"/>',
  emergencia: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5h.01"/>',
};

// ── Íconos: se crean UNA vez por combinación. Un icono nuevo en cada render obliga a Leaflet a rehacer el DOM del pin. ──
const iconCache = new Map<string, L.DivIcon>();
const cached = (key: string, make: () => L.DivIcon) => {
  let i = iconCache.get(key);
  if (!i) { i = make(); iconCache.set(key, i); }
  return i;
};
const incidentIcon = (p: Priority, selected: boolean, report: boolean) => cached(`i|${p}|${+selected}|${+report}`, () => L.divIcon({
  className: '',
  html: `<div class="trama-marker ${p}${report ? ' is-report' : ''}${selected ? ' selected' : ''}" aria-hidden="true">${PRIORITY_SYMBOL[p]}</div>`,
  iconSize: report ? [24, 24] : [32, 32], iconAnchor: report ? [12, 12] : [16, 16],
}));
/** Reportes vecinales: pendiente de confirmar = anillo punteado con reloj; confirmado = relleno con visto. «Tu reporte» lleva un aro extra. */
export const STATE_GLYPH: Record<ReportState, string> = {
  pending: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  confirmed: '<path d="M5 12.5 9.5 17 19 7.5"/>',
};
const reportIcon = (p: Priority, state: ReportState, selected: boolean, mine: boolean) => cached(`r|${p}|${state}|${+selected}|${+mine}`, () => L.divIcon({
  className: '',
  html: `<div class="trama-marker ${p} is-report is-${state}${mine ? ' is-mine' : ''}${selected ? ' selected' : ''}" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${STATE_GLYPH[state]}</svg></div>`,
  iconSize: [28, 28], iconAnchor: [14, 14],
}));
const alertIcon = (kind: LiveKind, sev: Priority, edited: boolean, selected: boolean) => cached(`a|${kind}|${sev}|${+edited}|${+selected}`, () => L.divIcon({
  className: '',
  html: `<div class="trama-marker ${sev} is-alert${selected ? ' selected' : ''}${edited ? ' edited' : ''}" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${GLYPH[kind]}</svg></div>`,
  iconSize: [28, 28], iconAnchor: [14, 14],
}));

const alertRadius = (a: LiveAlert) =>
  a.kind === 'sismo' ? (a.severity === 'high' ? 40000 : a.severity === 'amber' ? 25000 : 12000) : a.kind === 'lluvia' ? 18000 : a.kind === 'evento' ? 10000 : 6000;

// ── Colores para canvas (canvas no entiende var(--x)): se leen del tema activo ──
function readColors(): Record<Priority, string> {
  const s = getComputedStyle(document.documentElement);
  const g = (n: string, f: string) => s.getPropertyValue(n).trim() || f;
  return { high: g('--color-high', '#DC2626'), amber: g('--color-amber', '#D97706'), neutral: g('--color-neutral', '#6B7280') };
}
const mPerPx = (lat: number, zoom: number) => (156543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;

// ── Mapa base: OpenStreetMap en ambos temas, sin clave. El modo oscuro se logra con un filtro CSS
//    solo sobre `.leaflet-tile-pane` (--map-tile-filter). CARTO dark ya exige API key. ──
const TILE = { id: 'osm', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' } as const;

function FlyTo({ target }: { target?: [number, number] }) {
  const map = useMap();
  useEffect(() => { if (target) map.flyTo(target, Math.max(map.getZoom(), 9), { duration: FLY_SECONDS }); }, [target?.[0], target?.[1], map]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
function ViewController({ view }: { view?: { center: [number, number]; zoom: number } }) {
  const map = useMap();
  useEffect(() => { if (view) map.flyTo(view.center, view.zoom, { duration: FLY_SECONDS }); }, [view?.center[0], view?.center[1], view?.zoom, map]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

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
/** Ficha pública de un reporte vecinal: sin autor, ubicación aproximada y foto solo si pasó la revisión. */
export function ReportPopup({ r }: { r: PublicReport }) {
  const p = reportPriority(r);
  const st = reportState(r);
  return (
    <div className="grid gap-1.5 w-60">
      {r.mine && <p className="text-xs font-semibold text-primary">Tu reporte</p>}
      <p className="text-sm font-semibold leading-snug">{st === 'confirmed' ? 'Reporte confirmado' : 'Pendiente de confirmar'}</p>
      <p className="text-xs">{r.type ? TYPE_LABELS[r.type] : 'Sin clasificar aún'} · {timeAgo(r.createdAt)} · {PRIORITY_LABEL[p]}</p>
      {r.photoUrl && <img src={r.photoUrl} alt="Foto del reporte, revisada y sin metadatos" loading="lazy" className="w-full h-28 object-cover rounded-md" />}
      <p className="text-xs opacity-80">
        {st === 'confirmed' ? 'Una autoridad lo marcó como atendido.' : 'Aún no lo confirma una autoridad.'} Ubicación aproximada (~110 m). Sin datos de quien lo envió.
        {r.photoUrl ? ' La foto pasó la revisión automática.' : ''}
      </p>
    </div>
  );
}

// ── Entidades: un objeto estable por dato. Los pines solo se redibujan si su entidad o su selección cambia. ──
type Ent =
  | { key: string; kind: 'incident'; item: IncidentSummary; lat: number; lng: number; tone: Priority; radius: number; tip: string; title: string; z: number }
  | { key: string; kind: 'alert'; item: LiveAlert; lat: number; lng: number; tone: Priority; radius: number; tip: string; title: string; z: number }
  | { key: string; kind: 'report'; item: PublicReport; lat: number; lng: number; tone: Priority; radius: number; tip: string; title: string; z: number };

const num = (n: number | null | undefined): n is number => typeof n === 'number' && Number.isFinite(n);
const RANK: Record<Priority, number> = { high: 0, amber: 1, neutral: 2 };

interface Handlers { activate: (e: Ent, at: [number, number], dy: number) => void; hover: (e: Ent | null) => void }
interface PinProps extends Handlers { ent: Ent; selected: boolean; interactive: boolean }
interface ZoneProps extends Handlers { ent: Ent; color: string; interactive: boolean }

const Zone = memo(function Zone({ ent, color, interactive, activate, hover }: ZoneProps) {
  const opts = useMemo(() => ({ color, fillColor: color, weight: 2, opacity: 0.9, fillOpacity: 0.1, dashArray: '6 6', interactive }), [color, interactive]);
  const handlers = useMemo(() => ({
    click: (e: L.LeafletMouseEvent) => activate(ent, [e.latlng.lat, e.latlng.lng], 0),
    contextmenu: (e: L.LeafletMouseEvent) => activate(ent, [e.latlng.lat, e.latlng.lng], 0), // toque largo en celular
    mouseover: () => hover(ent), mouseout: () => hover(null),
  }), [ent, activate, hover]);
  return <Circle center={[ent.lat, ent.lng]} radius={ent.radius} pathOptions={opts} eventHandlers={handlers} />;
});

const Pin = memo(function Pin({ ent, selected, interactive, activate, hover }: PinProps) {
  const icon = ent.kind === 'alert'
    ? alertIcon(ent.item.kind, ent.tone, !!ent.item.edited, selected)
    : ent.kind === 'report' ? reportIcon(ent.tone, reportState(ent.item), selected, !!ent.item.mine)
    : incidentIcon(ent.tone, selected, false);
  const dy = ent.kind === 'alert' ? -12 : -14;
  const handlers = useMemo(() => ({
    click: () => activate(ent, [ent.lat, ent.lng], dy),
    contextmenu: () => activate(ent, [ent.lat, ent.lng], dy),
    mouseover: () => hover(ent), mouseout: () => hover(null),
  }), [ent, dy, activate, hover]);
  return <Marker position={[ent.lat, ent.lng]} icon={icon} title={ent.title} keyboard={interactive} interactive={interactive} zIndexOffset={ent.z + (selected ? 1000 : 0)} eventHandlers={handlers} />;
});

/** Tooltip único (en vez de uno por pin). Solo con puntero fino; en celular no estorba al tocar. */
function HoverTip({ ent }: { ent: Ent | null }) {
  const map = useMap();
  useEffect(() => {
    if (!ent) return;
    const el = document.createElement('div');
    el.textContent = ent.tip;
    const tip = L.tooltip({ direction: 'top', offset: [0, ent.kind === 'alert' ? -12 : -14], opacity: 1 }).setLatLng([ent.lat, ent.lng]).setContent(el);
    tip.addTo(map);
    return () => { tip.remove(); };
  }, [ent, map]);
  return null;
}

const snap = (m: L.Map) => ({ bounds: m.getBounds().pad(0.3), zoom: m.getZoom() });
function useViewport() {
  const map = useMap();
  const [vp, setVp] = useState(() => snap(map));
  useMapEvents({ moveend: () => setVp(snap(map)), resize: () => setVp(snap(map)) });
  return vp;
}

interface LayersProps {
  incidents: IncidentSummary[]; reports: PublicReport[]; alerts: LiveAlert[];
  selectedId?: string | null; selectedAlertId?: string | null; selectedReportAt?: string | null; interactive: boolean;
  onSelect?: (i: IncidentSummary) => void; onSelectReport?: (r: PublicReport) => void; onSelectAlert?: (a: LiveAlert) => void;
  onOpenIncident?: (i: IncidentSummary) => void; onEditAlert?: (a: LiveAlert) => void;
}

function Layers({ incidents, reports, alerts, selectedId, selectedAlertId, selectedReportAt, interactive, onSelect, onSelectReport, onSelectAlert, onOpenIncident, onEditAlert }: LayersProps) {
  const vp = useViewport();
  const { resolvedTheme } = useTheme();
  const colors = useMemo(readColors, [resolvedTheme]); // eslint-disable-line react-hooks/exhaustive-deps
  const [active, setActive] = useState<{ nonce: number; ent: Ent; at: [number, number]; dy: number } | null>(null);
  const [hovered, setHovered] = useState<Ent | null>(null);
  const finePointer = useMemo(() => window.matchMedia?.('(hover: hover) and (pointer: fine)').matches ?? false, []);

  // callbacks siempre al día sin romper la identidad de los handlers
  const cb = useRef({ onSelect, onSelectReport, onSelectAlert });
  cb.current = { onSelect, onSelectReport, onSelectAlert };

  const ents = useMemo<Ent[]>(() => {
    const out: Ent[] = [];
    for (const a of alerts) if (num(a.lat) && num(a.lng)) out.push({ key: `a:${a.id}`, kind: 'alert', item: a, lat: a.lat, lng: a.lng, tone: a.severity, radius: alertRadius(a), tip: `${LIVE_KIND_LABELS[a.kind]}: ${a.title}${a.metric ? ` · ${a.metric}` : ''}`, title: `${LIVE_KIND_LABELS[a.kind]}: ${a.title}`, z: 100 });
    for (const i of incidents) if (num(i.lat) && num(i.lng)) {
      const p = incidentPriority(i);
      const tip = `${i.title} · ${CATEGORY_LABELS[i.category]} · ${timeAgo(i.eventDate)}`;
      out.push({ key: `i:${i.incidentId}`, kind: 'incident', item: i, lat: i.lat, lng: i.lng, tone: p, radius: p === 'high' ? 900 : 600, tip, title: tip, z: 200 });
    }
    reports.forEach((r, n) => {
      if (!num(r.lat) || !num(r.lng)) return;
      const t = `${r.mine ? 'Tu reporte · ' : 'Reporte vecinal · '}${STATE_SHORT[reportState(r)]} · ${r.type ? TYPE_LABELS[r.type] : 'sin clasificar'} · ${timeAgo(r.createdAt)}`;
      // z alto: los reportes de la comunidad no quedan tapados por alertas o incidentes cercanos.
      out.push({ key: `r:${r.createdAt ?? n}`, kind: 'report', item: r, lat: r.lat, lng: r.lng, tone: reportPriority(r), radius: 0, tip: t, title: t, z: r.mine ? 400 : 250 });
    });
    return out;
  }, [alerts, incidents, reports]);

  const selKey = selectedId ? `i:${selectedId}` : selectedAlertId ? `a:${selectedAlertId}` : selectedReportAt ? `r:${selectedReportAt}` : null;

  // Solo lo que cae en pantalla (+30 % de margen); si son demasiados, primero lo más grave.
  const visible = useMemo(() => {
    const inside = ents.filter(e => e.key === selKey || vp.bounds.contains([e.lat, e.lng]));
    if (inside.length <= MAX_PINS) return inside;
    return [...inside].sort((a, b) => RANK[a.tone] - RANK[b.tone]).slice(0, MAX_PINS);
  }, [ents, vp, selKey]);

  const activate = useCallback((e: Ent, at: [number, number], dy: number) => {
    if (e.kind === 'incident') cb.current.onSelect?.(e.item);
    else if (e.kind === 'alert') cb.current.onSelectAlert?.(e.item);
    else cb.current.onSelectReport?.(e.item);
    setHovered(null);
    setActive(prev => ({ nonce: (prev?.nonce ?? 0) + 1, ent: e, at, dy }));
  }, []);
  const hover = useCallback((e: Ent | null) => { if (finePointer) setHovered(e); }, [finePointer]);

  // elegir desde la lista abre el globo después del vuelo del mapa
  useEffect(() => {
    if (!selKey) return;
    const e = ents.find(x => x.key === selKey);
    if (!e) return;
    const t = setTimeout(() => setActive(prev => ({ nonce: (prev?.nonce ?? 0) + 1, ent: e, at: [e.lat, e.lng], dy: e.kind === 'alert' ? -12 : -14 })), 700);
    return () => clearTimeout(t);
  }, [selKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const handlers: Handlers = { activate, hover };
  return (
    <>
      {vp.zoom >= 6 && visible.map(e => {
        if (!e.radius || mPerPx(e.lat, vp.zoom) * MIN_ZONE_PX > e.radius) return null;
        return <Zone key={`z${e.key}`} ent={e} color={colors[e.tone]} interactive={interactive} {...handlers} />;
      })}
      {visible.map(e => <Pin key={e.key} ent={e} selected={e.key === selKey} interactive={interactive} {...handlers} />)}
      {interactive && <HoverTip ent={hovered} />}
      {interactive && active && (
        <Popup key={active.nonce} position={active.at} offset={[0, active.dy]} maxWidth={280}>
          {active.ent.kind === 'incident' ? <IncidentPopup i={active.ent.item} onOpen={onOpenIncident} />
            : active.ent.kind === 'alert' ? <AlertPopup a={active.ent.item} onEdit={onEditAlert} />
            : <ReportPopup r={active.ent.item} />}
        </Popup>
      )}
    </>
  );
}

interface MapViewProps {
  incidents?: IncidentSummary[];
  reports?: PublicReport[];
  alerts?: LiveAlert[];
  selectedId?: string | null;
  selectedAlertId?: string | null;
  /** Reporte vecinal elegido (por su hora de creación). */
  selectedReportAt?: string | null;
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
  /** Control de zoom: arriba a la izquierda en PC, abajo a la derecha en celular. */
  zoomPosition?: 'topleft' | 'bottomright';
  children?: ReactNode;
}

/**
 * Leaflet + mapa base según tema. Rendimiento:
 *  · Canvas (`preferCanvas`) en vez de un <path> SVG por zona.
 *  · Solo se dibuja lo visible; zonas diminutas a zoom lejano se omiten.
 *  · Íconos cacheados, pines memoizados, UN popup y UN tooltip compartidos.
 */
export function MapView({ incidents = [], reports = [], alerts = [], selectedId, selectedAlertId, selectedReportAt, onSelect, onSelectReport, onSelectAlert, onOpenIncident, onEditAlert, center = LAMBAYEQUE, zoom = 11, view, interactive = true, flyTo, zoomPosition = 'bottomright', children }: MapViewProps) {
  return (
    <MapContainer center={center} zoom={zoom} zoomControl={false} preferCanvas maxZoom={18} dragging={interactive} scrollWheelZoom={interactive}
      doubleClickZoom={interactive} touchZoom={interactive} keyboard={interactive} style={{ height: '100%', width: '100%' }}>
      <TileLayer url={TILE.url} attribution={TILE.attribution} maxZoom={18} keepBuffer={4} />
      {interactive && <ZoomControl position={zoomPosition} />}
      <ViewController view={view} />
      <FlyTo target={flyTo} />
      <Layers incidents={incidents} reports={reports} alerts={alerts} selectedId={selectedId} selectedAlertId={selectedAlertId} selectedReportAt={selectedReportAt} interactive={interactive}
        onSelect={onSelect} onSelectReport={onSelectReport} onSelectAlert={onSelectAlert} onOpenIncident={onOpenIncident} onEditAlert={onEditAlert} />
      {children}
    </MapContainer>
  );
}
