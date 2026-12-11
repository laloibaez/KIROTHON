import { useEffect, ReactNode } from 'react';
import { MapContainer, TileLayer, Marker, Circle, ZoomControl, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { IncidentSummary, PublicReport, TYPE_LABELS, CATEGORY_LABELS } from '../types';
import { incidentPriority, reportPriority, PRIORITY_SYMBOL, PRIORITY_LABEL, Priority } from '../lib/priority';

export const LAMBAYEQUE: [number, number] = [-6.7714, -79.8409];

function icon(p: Priority, label: string, opts: { selected?: boolean; report?: boolean } = {}) {
  const cls = `trama-marker ${p}${opts.report ? ' is-report' : ''}${opts.selected ? ' selected' : ''}`;
  return L.divIcon({
    className: '',
    html: `<div class="${cls}" role="img" aria-label="${label.replace(/"/g, '')}">${PRIORITY_SYMBOL[p]}</div>`,
    iconSize: opts.report ? [24, 24] : [32, 32],
    iconAnchor: opts.report ? [12, 12] : [16, 16],
  });
}

function FlyTo({ target }: { target?: [number, number] }) {
  const map = useMap();
  useEffect(() => { if (target) map.flyTo(target, Math.max(map.getZoom(), 13), { duration: 0.6 }); }, [target, map]);
  return null;
}

interface MapViewProps {
  incidents?: IncidentSummary[];
  reports?: PublicReport[];
  selectedId?: string | null;
  onSelect?: (i: IncidentSummary) => void;
  onSelectReport?: (r: PublicReport) => void;
  center?: [number, number];
  zoom?: number;
  interactive?: boolean;
  flyTo?: [number, number];
  children?: ReactNode;
}

/** Leaflet + OpenStreetMap. En oscuro el filtro va solo a las teselas (index.css). */
export function MapView({ incidents = [], reports = [], selectedId, onSelect, onSelectReport, center = LAMBAYEQUE, zoom = 11, interactive = true, flyTo, children }: MapViewProps) {
  const located = incidents.filter((i): i is IncidentSummary & { lat: number; lng: number } => typeof i.lat === 'number' && typeof i.lng === 'number');
  const rep = reports.filter((r): r is PublicReport & { lat: number; lng: number } => typeof r.lat === 'number' && typeof r.lng === 'number');
  return (
    <MapContainer center={center} zoom={zoom} zoomControl={false} dragging={interactive} scrollWheelZoom={interactive}
      doubleClickZoom={interactive} touchZoom={interactive} keyboard={interactive} style={{ height: '100%', width: '100%' }}>
      <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' />
      {interactive && <ZoomControl position="bottomright" />}
      <FlyTo target={flyTo} />
      {located.map(i => (
        <Circle key={`z-${i.incidentId}`} center={[i.lat, i.lng]} radius={incidentPriority(i.category) === 'high' ? 900 : 600}
          className={`trama-zone ${incidentPriority(i.category)}`} interactive={false} />
      ))}
      {rep.map((r, n) => {
        const p = reportPriority(r);
        return (
          <Marker key={`r-${n}`} position={[r.lat, r.lng]} keyboard={interactive}
            icon={icon(p, `Reporte ciudadano: ${r.type ? TYPE_LABELS[r.type] : 'sin clasificar'}, ${PRIORITY_LABEL[p]}`, { report: true })}
            eventHandlers={{ click: () => onSelectReport?.(r) }} />
        );
      })}
      {located.map(i => {
        const p = incidentPriority(i.category);
        return (
          <Marker key={i.incidentId} position={[i.lat, i.lng]} keyboard={interactive}
            icon={icon(p, `${i.title}: ${CATEGORY_LABELS[i.category]}`, { selected: i.incidentId === selectedId })}
            eventHandlers={{ click: () => onSelect?.(i) }} />
        );
      })}
      {children}
    </MapContainer>
  );
}
