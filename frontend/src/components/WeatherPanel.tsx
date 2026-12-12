import { useState } from 'react';
import { Sun, CloudSun, Cloud, CloudFog, CloudDrizzle, CloudRain, CloudLightning, Droplets, Wind, Thermometer, ExternalLink } from 'lucide-react';
import { Card } from './Card';
import { Badge } from './Badge';
import { Skeleton } from './Skeleton';
import { WEATHER_PLACES, WeatherKind, describeCode, rainOutlook, useWeather } from '../lib/weather';

const ICON: Record<WeatherKind, typeof Sun> = { sun: Sun, partly: CloudSun, cloud: Cloud, fog: CloudFog, drizzle: CloudDrizzle, rain: CloudRain, storm: CloudLightning };
const dayName = (iso: string, i: number) => (i === 0 ? 'Hoy' : new Date(`${iso}T12:00:00`).toLocaleDateString('es-PE', { weekday: 'short' }).replace('.', ''));

/** Clima actual y de los próximos 5 días. Pronóstico de modelo; el aviso oficial es el de SENAMHI. */
export function WeatherPanel({ compact = false }: { compact?: boolean }) {
  const [placeId, setPlaceId] = useState(WEATHER_PLACES[0].id);
  const place = WEATHER_PLACES.find(p => p.id === placeId) ?? WEATHER_PLACES[0];
  const { data, loading, error } = useWeather(place);
  const outlook = data ? rainOutlook(data.days) : null;
  const Now = data ? ICON[describeCode(data.now.code).kind] : Sun;

  return (
    <Card as="section" padding="none" className="overflow-hidden" accent={outlook?.level === 'high' ? 'high' : outlook?.level === 'amber' ? 'amber' : 'primary'}>
      <div className="p-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-text flex items-center gap-2"><CloudSun size={16} className="text-primary" aria-hidden="true" />Clima en {place.name}</h2>
          <p className="text-xs text-text-soft">Pronóstico de modelo (Open-Meteo). No reemplaza el aviso oficial.</p>
        </div>
        <div className="flex gap-1 flex-wrap" role="group" aria-label="Elegir localidad">
          {WEATHER_PLACES.map(p => (
            <button key={p.id} onClick={() => setPlaceId(p.id)} aria-pressed={p.id === placeId}
              className={`px-3 min-h-touch rounded-full text-xs font-medium border transition-colors duration-fast ${p.id === placeId ? 'bg-primary text-primary-fg border-primary' : 'bg-card text-text border-border hover:border-primary'}`}>{p.name}</button>
          ))}
        </div>
      </div>

      {loading && !data && <div className="px-4 pb-4 grid gap-2"><Skeleton className="h-16" /><Skeleton className="h-12" /></div>}
      {error && !data && <p role="alert" className="mx-4 mb-4 text-xs rounded-card p-3 bg-amber-bg text-amber-fg">No se pudo cargar el clima: {error}. Consulta SENAMHI directamente.</p>}

      {data && (
        <div className="px-4 pb-4 grid gap-3 animate-fade-in">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-card bg-primary-soft text-primary flex items-center justify-center shrink-0"><Now size={34} aria-hidden="true" /></div>
            <div className="min-w-0">
              <p className="text-4xl font-bold leading-none text-text">{Math.round(data.now.temp)}°<span className="text-base font-semibold text-text-soft"> C</span></p>
              <p className="text-sm text-text mt-1">{describeCode(data.now.code).label}</p>
            </div>
            <ul className="ml-auto hidden sm:grid gap-1 text-xs text-text-soft">
              <li className="flex items-center gap-1.5"><Thermometer size={13} aria-hidden="true" />Sensación {Math.round(data.now.feels)}°</li>
              <li className="flex items-center gap-1.5"><Droplets size={13} aria-hidden="true" />Humedad {Math.round(data.now.humidity)}%</li>
              <li className="flex items-center gap-1.5"><Wind size={13} aria-hidden="true" />Viento {Math.round(data.now.wind)} km/h</li>
            </ul>
          </div>

          {outlook && <Badge variant={outlook.level === 'high' ? 'high' : outlook.level === 'amber' ? 'amber' : 'verified'} className="whitespace-normal leading-snug justify-start">{outlook.text}</Badge>}

          {!compact && (
            <ul className="grid grid-cols-5 gap-2 stagger">
              {data.days.map((d, i) => {
                const Icon = ICON[describeCode(d.code).kind];
                return (
                  <li key={d.date} className="rounded-card border border-border bg-bg p-2 text-center">
                    <p className="text-xs font-semibold text-text capitalize">{dayName(d.date, i)}</p>
                    <Icon size={20} className="mx-auto my-1 text-primary" aria-label={describeCode(d.code).label} />
                    <p className="text-xs text-text"><span className="font-semibold">{Math.round(d.max)}°</span> <span className="text-text-soft">{Math.round(d.min)}°</span></p>
                    <p className="text-xs text-text-soft">{d.rainMm >= 0.1 ? `${d.rainMm.toFixed(1)} mm` : 'Seco'}</p>
                  </li>
                );
              })}
            </ul>
          )}

          <a href="https://www.senamhi.gob.pe/main.php?dp=lambayeque&p=aviso-meteorologico-vigente" target="_blank" rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-semibold text-primary min-h-touch w-fit">Aviso oficial vigente de SENAMHI <ExternalLink size={12} aria-hidden="true" /></a>
        </div>
      )}
    </Card>
  );
}
