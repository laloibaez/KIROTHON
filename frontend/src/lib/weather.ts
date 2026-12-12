/**
 * Clima de Lambayeque con Open-Meteo (pronóstico de modelo, sin clave).
 * NO es un aviso oficial: el aviso vigente es el de SENAMHI y se enlaza aparte.
 */
import { useEffect, useState } from 'react';

export interface WeatherPlace { id: string; name: string; lat: number; lng: number }

export const WEATHER_PLACES: WeatherPlace[] = [
  { id: 'chiclayo', name: 'Chiclayo', lat: -6.7714, lng: -79.8409 },
  { id: 'lambayeque', name: 'Lambayeque', lat: -6.7011, lng: -79.9061 },
  { id: 'ferrenafe', name: 'Ferreñafe', lat: -6.6385, lng: -79.7886 },
  { id: 'olmos', name: 'Olmos', lat: -5.9833, lng: -79.7667 },
];

export interface WeatherNow { temp: number; feels: number; humidity: number; wind: number; rain: number; code: number }
export interface WeatherDay { date: string; code: number; max: number; min: number; rainMm: number; rainProb: number | null }
export interface WeatherData { now: WeatherNow; days: WeatherDay[]; fetchedAt: Date }

export type WeatherKind = 'sun' | 'partly' | 'cloud' | 'fog' | 'drizzle' | 'rain' | 'storm';

/** Códigos WMO → tipo y texto. */
export function describeCode(code: number): { kind: WeatherKind; label: string } {
  if (code === 0) return { kind: 'sun', label: 'Despejado' };
  if (code === 1 || code === 2) return { kind: 'partly', label: 'Parcialmente nublado' };
  if (code === 3) return { kind: 'cloud', label: 'Nublado' };
  if (code === 45 || code === 48) return { kind: 'fog', label: 'Neblina' };
  if (code >= 51 && code <= 57) return { kind: 'drizzle', label: 'Llovizna' };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { kind: 'rain', label: code >= 65 || code === 82 ? 'Lluvia fuerte' : 'Lluvia' };
  if (code >= 95) return { kind: 'storm', label: 'Tormenta' };
  return { kind: 'cloud', label: 'Nublado' };
}

/** Lectura simple para el aviso de la tarjeta (criterio propio, no oficial). */
export function rainOutlook(days: WeatherDay[]): { level: 'high' | 'amber' | 'ok'; text: string } {
  const next = days.slice(0, 3);
  const mm = Math.max(0, ...next.map(d => d.rainMm));
  const prob = Math.max(0, ...next.map(d => d.rainProb ?? 0));
  if (mm >= 20) return { level: 'high', text: `Lluvia fuerte posible en 3 días (hasta ${Math.round(mm)} mm en un día)` };
  if (mm >= 5 || prob >= 60) return { level: 'amber', text: `Lluvia probable en 3 días (hasta ${Math.round(mm)} mm, ${prob}% de probabilidad)` };
  return { level: 'ok', text: 'Sin lluvia relevante prevista en los próximos 3 días' };
}

const url = (p: WeatherPlace) => `https://api.open-meteo.com/v1/forecast?${new URLSearchParams({
  latitude: String(p.lat), longitude: String(p.lng), timezone: 'America/Lima', forecast_days: '5',
  current: 'temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m',
  daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max',
})}`;

export async function fetchWeather(p: WeatherPlace, signal?: AbortSignal): Promise<WeatherData> {
  const res = await fetch(url(p), { signal: signal ?? AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`El servicio de clima respondió ${res.status}`);
  const j = await res.json();
  const c = j.current, d = j.daily;
  if (!c || !d?.time) throw new Error('Respuesta de clima incompleta');
  return {
    now: { temp: c.temperature_2m, feels: c.apparent_temperature, humidity: c.relative_humidity_2m, wind: c.wind_speed_10m, rain: c.precipitation, code: c.weather_code },
    days: d.time.map((t: string, i: number) => ({
      date: t, code: d.weather_code[i], max: d.temperature_2m_max[i], min: d.temperature_2m_min[i],
      rainMm: d.precipitation_sum[i] ?? 0, rainProb: d.precipitation_probability_max?.[i] ?? null,
    })),
    fetchedAt: new Date(),
  };
}

export function useWeather(place: WeatherPlace, pollMs = 600000) {
  const [s, set] = useState<{ data: WeatherData | null; loading: boolean; error: string | null }>({ data: null, loading: true, error: null });
  useEffect(() => {
    const ctl = new AbortController();
    const load = () => fetchWeather(place, ctl.signal)
      .then(data => set({ data, loading: false, error: null }))
      .catch(e => { if (!ctl.signal.aborted) set(prev => ({ data: prev.data, loading: false, error: e instanceof Error ? e.message : 'No se pudo cargar el clima' })); });
    set(prev => ({ ...prev, loading: true }));
    void load();
    const id = setInterval(load, pollMs);
    return () => { ctl.abort(); clearInterval(id); };
  }, [place, pollMs]);
  return s;
}
