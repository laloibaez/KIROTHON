/** Alertas enviadas por la administración: lectura pública por zona y entrega en tiempo real (WebSocket) con sesión. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { request, errorText } from './api';
import { getIdToken, useSession } from './session';
import { useSocket, SocketStatus } from './socket';
import { useProfile } from './profile';
import { zonesOverlap, ALL_PERU } from './zones';

export type Level = 'high' | 'amber' | 'neutral';
export interface AdminAlert {
  alertId: string; title: string; message: string; level: Level; zones: string[]; zoneLabels: string[];
  createdAt: string; source: string; imageUrl: string | null;
}
/** ¿La alerta toca esta zona? Sin zona (filtro vacío), todas. */
export const alertTouchesZone = (a: AdminAlert, zone: string) =>
  !zone || a.zones.includes(ALL_PERU) || a.zones.some(t => zonesOverlap(zone, t));

const POLL_LIVE_MS = 120_000;
const POLL_MS = 60_000;

export function useAdminAlerts(zone: string) {
  const session = useSession();
  const { profile } = useProfile();
  const [items, setItems] = useState<AdminAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [fresh, setFresh] = useState<AdminAlert | null>(null);
  const known = useRef(new Set<string>());
  const zoneRef = useRef(zone);
  zoneRef.current = zone;

  const refresh = useCallback(async () => {
    try {
      const q = zoneRef.current ? `?zone=${encodeURIComponent(zoneRef.current)}` : '';
      const r = await request<{ items: AdminAlert[] }>(`/api/alerts${q}`, { timeoutMs: 15000 });
      r.items.forEach(a => known.current.add(a.alertId));
      setItems(r.items); setError('');
    } catch (e) { setError(errorText(e)); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { setLoading(true); void refresh(); }, [zone, refresh]);

  const status: SocketStatus = useSocket({
    enabled: Boolean(session),
    getToken: getIdToken,
    reconnectKey: profile?.zoneUbigeo ?? '',
    onOpen: () => { void refresh(); },     // recupera lo enviado mientras estuvo desconectado
    onMessage: msg => {
      if (msg.type !== 'alert.new') return;
      const a = msg.alert as AdminAlert | undefined;
      if (!a?.alertId || known.current.has(a.alertId)) return;
      known.current.add(a.alertId);
      if (alertTouchesZone(a, zoneRef.current)) setItems(prev => [a, ...prev.filter(x => x.alertId !== a.alertId)]);
      setFresh(a);
    },
  });

  useEffect(() => {
    const id = setInterval(() => { void refresh(); }, status === 'live' ? POLL_LIVE_MS : POLL_MS);
    return () => clearInterval(id);
  }, [status, refresh]);

  return { items, loading, error, refresh, status, fresh, clearFresh: () => setFresh(null) };
}
