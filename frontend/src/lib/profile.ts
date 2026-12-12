/** Perfil de la cuenta con sesión (GET/PUT /api/me). Un solo estado compartido por todas las pantallas. */
import { useEffect, useSyncExternalStore } from 'react';
import { authed } from './authedApi';
import { errorText } from './api';
import { getSession, useSession } from './session';

export interface Profile {
  userId: string; email: string; displayName: string | null; zoneUbigeo: string | null; zoneLabel: string | null;
  photoUrl: string | null; createdAt: string; isAdmin: boolean;
}
interface State { profile: Profile | null; loading: boolean; error: string; forUser: string }
let state: State = { profile: null, loading: false, error: '', forUser: '' };
const listeners = new Set<() => void>();
const set = (s: Partial<State>) => { state = { ...state, ...s }; listeners.forEach(l => l()); };
let inflight: Promise<void> | null = null;

export function reloadProfile(): Promise<void> {
  const user = getSession()?.user ?? '';
  if (!user) { set({ profile: null, loading: false, error: '', forUser: '' }); return Promise.resolve(); }
  if (inflight) return inflight;
  set({ loading: true, forUser: user });
  inflight = authed<Profile>('/api/me')
    .then(p => set({ profile: p, error: '', loading: false }))
    .catch(e => set({ error: errorText(e), loading: false }))
    .finally(() => { inflight = null; });
  return inflight;
}
/** Guarda cambios del perfil (nombre, zona, foto) y actualiza el estado compartido. */
export async function saveProfile(patch: { displayName?: string | null; zoneUbigeo?: string | null; photoKey?: string; removePhoto?: boolean }): Promise<Profile> {
  const p = await authed<Profile>('/api/me', { method: 'PUT', body: JSON.stringify(patch) });
  set({ profile: p, error: '' });
  return p;
}
export function clearProfile() { set({ profile: null, loading: false, error: '', forUser: '' }); }

const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };
export function useProfile(): State & { reload: () => Promise<void> } {
  const session = useSession();
  const s = useSyncExternalStore(subscribe, () => state);
  const user = session?.user ?? '';
  useEffect(() => {
    if (!user) { if (state.profile) clearProfile(); return; }
    if (state.forUser !== user || !state.profile) void reloadProfile();
  }, [user]);
  return { ...s, profile: user ? s.profile : null, reload: reloadProfile };
}
