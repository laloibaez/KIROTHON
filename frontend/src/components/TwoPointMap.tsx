import { useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Polyline, Circle, useMap } from 'react-leaflet';
import L from 'leaflet';

const icon = (cls: string, letter: string, label: string) =>
  L.divIcon({ className: '', html: `<div class="trama-marker ${cls}" role="img" aria-label="${label}">${letter}</div>`, iconSize: [32, 32], iconAnchor: [16, 16] });
const B = icon('high', 'B', 'Lugar del incidente');
const A = icon('neutral', 'A', 'Desde donde se reportó');

function Fit({ pts }: { pts: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (pts.length === 1) map.setView(pts[0], 16);
    else map.fitBounds(L.latLngBounds(pts), { padding: [36, 36], maxZoom: 17 });
  }, [pts, map]);
  return null;
}

/** B = lugar del incidente. A = punto aproximado desde donde se envió el reporte (si existe). */
export function TwoPointMap({ incident, origin, className = 'h-48' }: { incident: [number, number]; origin?: [number, number] | null; className?: string }) {
  const pts = origin ? [incident, origin] : [incident];
  return (
    <div className={`rounded-card overflow-hidden border border-border ${className}`}>
      <MapContainer center={incident} zoom={16} zoomControl={false} scrollWheelZoom={false} style={{ height: '100%', width: '100%' }}>
        <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' />
        <Fit pts={pts} />
        {origin && <Circle center={origin} radius={110} pathOptions={{ color: '#6B7280', fillOpacity: 0.15, dashArray: '4 4' }} />}
        {origin && <Polyline positions={[origin, incident]} pathOptions={{ color: '#6B7280', weight: 2, dashArray: '6 6' }} />}
        {origin && <Marker position={origin} icon={A} />}
        <Marker position={incident} icon={B} />
      </MapContainer>
    </div>
  );
}
