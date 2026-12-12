import { FormEvent, useRef, useState } from 'react';
import imageCompression from 'browser-image-compression';
import { Camera, ChevronRight, ImageOff, ListChecks, LogIn, LogOut, MapPin, Phone, Save, ShieldCheck, Trash2, TriangleAlert, User } from 'lucide-react';
import { Page, EMERGENCY } from './SecondaryPages';
import { Card } from '../components/Card';
import { Button } from '../components/Button';
import { IconChip } from '../components/IconChip';
import { ThemeToggle } from '../components/ThemeToggle';
import { Modal } from '../components/Modal';
import { Toast } from '../components/Toast';
import { Field, inputCls } from '../components/Field';
import { ZoneSelect } from '../components/ZoneSelect';
import { ACCOUNTS_ENABLED } from '../config';
import { signOut, useSession, isStaff } from '../lib/session';
import { authed, checkImage, putToStorage } from '../lib/authedApi';
import { errorText } from '../lib/api';
import { clearProfile, saveProfile, useProfile } from '../lib/profile';
import { useZones, zoneName } from '../lib/zones';
import { formatDateTime } from '../lib/priority';
import { navigate } from '../router';
import { MyReportsSection } from '../components/MyReportsCard';

const SOURCE_MAX = 10 * 1024 * 1024;   // foto original aceptada (se reduce antes de subir)
const AVATAR_MAX = 2 * 1024 * 1024;    // máximo guardado en el servidor
const CONFIRM = 'CONFIRMAR';

export function ProfilePage({ pending, onPending, onAccount }: { pending: number; onPending: () => void; onAccount: () => void }) {
  const session = useSession();
  const { profile, loading, error, reload } = useProfile();
  const [toast, setToast] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  return (
    <Page title="Perfil" sub="Tu cuenta y tus preferencias" icon={<User size={26} />}>
      {ACCOUNTS_ENABLED && !session && (
        <Card accent="primary">
          <div className="flex items-center gap-3 mb-3">
            <IconChip><LogIn size={20} /></IconChip>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-text">Cuenta de Trama</h2>
              <p className="text-xs text-text-soft">Inicia sesión para elegir tu zona, recibir en tiempo real las alertas de las autoridades y ver el historial de tus reportes. Sin cuenta, los reportes que envíes no se podrán consultar después.</p>
            </div>
          </div>
          <Button onClick={onAccount}><LogIn size={16} aria-hidden="true" />Iniciar sesión o crear cuenta</Button>
        </Card>
      )}

      {session && (
        <>
          {error && !profile && (
            <p role="alert" className="flex flex-wrap items-center justify-between gap-2 text-sm rounded-card p-3 bg-high-bg text-high-fg">
              <span>No se pudo cargar tu perfil: {error}</span><Button size="sm" variant="secondary" onClick={() => void reload()}>Reintentar</Button>
            </p>
          )}
          {loading && !profile && <p className="text-sm text-text-soft" role="status">Cargando tu perfil…</p>}
          <MyReportsSection />
          {profile && <AccountCard onToast={setToast} onDelete={() => setDeleting(true)} />}
          <Card>
            <div className="grid gap-2 sm:grid-cols-2">
              <Button variant="secondary" onClick={() => navigate('/mis-solicitudes')}><ListChecks size={16} aria-hidden="true" />Mis solicitudes de retiro</Button>
              {isStaff(session.role) && <Button variant="secondary" onClick={() => navigate('/autoridades')}><ShieldCheck size={16} aria-hidden="true" />Panel de {session.role === 'admin' ? 'administración' : 'autoridades'}</Button>}
              <Button variant="ghost" onClick={() => { signOut(); clearProfile(); navigate('/'); }}><LogOut size={16} aria-hidden="true" />Cerrar sesión</Button>
            </div>
          </Card>
        </>
      )}

      <Card>
        <h2 className="text-sm font-semibold mb-2 text-text">Tema</h2>
        <ThemeToggle />
      </Card>
      <Card>
        <h2 className="text-sm font-semibold mb-1 text-text">Envíos pendientes</h2>
        <p className="text-xs mb-2 text-text-soft">Reportes guardados en este dispositivo que esperan conexión.</p>
        <button onClick={onPending} className="flex items-center justify-between w-full min-h-touch text-sm font-medium text-primary">
          <span>{pending} pendientes de envío</span><ChevronRight size={16} aria-hidden="true" />
        </button>
      </Card>
      <Card>
        <h2 className="text-sm font-semibold mb-2 text-text">Emergencias</h2>
        <ul className="grid gap-1">
          {EMERGENCY.map(e => (
            <li key={e.tel}>
              <a href={`tel:${e.tel}`} className="flex items-center justify-between min-h-touch text-sm text-text">
                <span className="flex items-center gap-2"><Phone size={16} className="text-primary" aria-hidden="true" />{e.n}</span>
                <span className="font-semibold">{e.tel}</span>
              </a>
            </li>
          ))}
        </ul>
        <p className="text-xs mt-1 text-text-soft">Si hay riesgo para la vida, llama primero. Trama no reemplaza a los servicios de emergencia.</p>
      </Card>

      {deleting && <DeleteAccountModal onClose={() => setDeleting(false)} />}
      {toast && <Toast message={toast} onDismiss={() => setToast(null)} />}
    </Page>
  );
}

function AccountCard({ onToast, onDelete }: { onToast: (m: string) => void; onDelete: () => void }) {
  const { profile } = useProfile();
  const zones = useZones();
  const [name, setName] = useState(profile?.displayName ?? '');
  const [zone, setZone] = useState(profile?.zoneUbigeo ?? '');
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [err, setErr] = useState('');
  const [photoErr, setPhotoErr] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  if (!profile) return null;
  const dirty = (name.trim() || null) !== (profile.displayName ?? null) || (zone || null) !== (profile.zoneUbigeo ?? null);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setErr('');
    try {
      await saveProfile({ displayName: name.trim() || null, zoneUbigeo: zone || null });
      onToast('Perfil guardado');
    } catch (x) { setErr(errorText(x)); } finally { setBusy(false); }
  }

  async function pickPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoErr('');
    const bad = checkImage(file, SOURCE_MAX);
    if (bad) { setPhotoErr(bad); return; }
    setPhotoBusy(true);
    try {
      // Se reduce a 512 px (y sin metadatos de la cámara) para quedar muy por debajo del máximo.
      const small = await imageCompression(file, { maxSizeMB: 0.4, maxWidthOrHeight: 512, useWebWorker: true, fileType: 'image/jpeg' });
      const tooBig = checkImage(new File([small], 'avatar.jpg', { type: 'image/jpeg' }), AVATAR_MAX);
      if (tooBig) throw new Error(tooBig);
      const up = await authed<{ uploadUrl: string; photoKey: string }>('/api/me/photo-upload', { method: 'POST', body: JSON.stringify({ contentType: 'image/jpeg', size: small.size }) });
      await putToStorage(up.uploadUrl, new Blob([small], { type: 'image/jpeg' }));
      await saveProfile({ photoKey: up.photoKey });
      onToast('Foto de perfil actualizada');
    } catch (x) { setPhotoErr(errorText(x)); } finally { setPhotoBusy(false); }
  }

  async function removePhoto() {
    setPhotoBusy(true); setPhotoErr('');
    try { await saveProfile({ removePhoto: true }); onToast('Foto eliminada'); } catch (x) { setPhotoErr(errorText(x)); } finally { setPhotoBusy(false); }
  }

  return (
    <Card accent="primary" as="section">
      <div className="flex items-center gap-4">
        <div className="relative shrink-0">
          {profile.photoUrl
            ? <img src={profile.photoUrl} alt="Tu foto de perfil" className="w-20 h-20 rounded-full object-cover border border-border" />
            : <span className="w-20 h-20 rounded-full bg-primary-soft text-primary flex items-center justify-center" aria-hidden="true"><User size={32} /></span>}
        </div>
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-text truncate">{profile.displayName || profile.email}</h2>
          <p className="text-xs text-text-soft truncate">{profile.email}</p>
          <p className="text-xs text-text-soft">{profile.isAdmin ? 'Administración' : 'Ciudadano'} · desde {formatDateTime(profile.createdAt)}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 mt-4">
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={pickPhoto} aria-label="Elegir foto de perfil" />
        <Button size="sm" variant="secondary" loading={photoBusy} onClick={() => fileRef.current?.click()}><Camera size={16} aria-hidden="true" />{profile.photoUrl ? 'Cambiar foto' : 'Subir foto'}</Button>
        {profile.photoUrl && <Button size="sm" variant="ghost" disabled={photoBusy} onClick={() => void removePhoto()}><ImageOff size={16} aria-hidden="true" />Quitar foto</Button>}
      </div>
      <p className="text-xs text-text-soft mt-1">JPG, PNG o WebP, hasta 10 MB. Se reduce a menos de 2 MB y se quitan los datos de la cámara.</p>
      {photoErr && <p role="alert" className="text-sm rounded-card p-2 mt-2 bg-high-bg text-high-fg">{photoErr}</p>}

      <form onSubmit={save} className="grid gap-3 mt-4">
        <Field label="Nombre (opcional)">
          <input className={inputCls} value={name} maxLength={60} onChange={e => setName(e.target.value)} placeholder="Cómo quieres que te llamemos" autoComplete="name" />
        </Field>
        <div>
          <p className="flex items-center gap-1.5 text-sm font-semibold text-text mb-1"><MapPin size={14} aria-hidden="true" />Mi zona</p>
          <ZoneSelect value={zone} onChange={setZone} anyLabel="Sin elegir" idPrefix="perfil" />
          <p className="text-xs text-text-soft mt-1">{zone ? `Recibirás las alertas dirigidas a ${zoneName(zones, zone)}.` : 'Sin zona solo recibes las alertas dirigidas a todo el Perú.'}</p>
        </div>
        {err && <p role="alert" className="text-sm rounded-card p-2 bg-high-bg text-high-fg">{err}</p>}
        <Button type="submit" loading={busy} disabled={!dirty}><Save size={16} aria-hidden="true" />Guardar cambios</Button>
      </form>

      <div className="mt-5 pt-4 border-t border-border">
        <h3 className="text-sm font-semibold text-high-fg flex items-center gap-1.5"><TriangleAlert size={14} aria-hidden="true" />Eliminar cuenta</h3>
        <p className="text-xs text-text-soft mt-1">Borra tu cuenta, tu nombre, tu zona y tu foto. Tus reportes se conservan, pero sin ningún dato tuyo.</p>
        <Button variant="danger" size="sm" className="mt-2" onClick={onDelete}><Trash2 size={16} aria-hidden="true" />Eliminar mi cuenta</Button>
      </div>
    </Card>
  );
}

function DeleteAccountModal({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const match = text === CONFIRM;

  async function remove() {
    if (!match || busy) return;
    setBusy(true); setErr('');
    try {
      await authed('/api/me', { method: 'DELETE', body: JSON.stringify({ confirm: text }) });
      signOut(); clearProfile();
      onClose();
      navigate('/');
    } catch (x) { setErr(errorText(x)); setBusy(false); }
  }

  return (
    <Modal title="Eliminar cuenta" onClose={busy ? () => undefined : onClose}
      footer={<>
        <Button variant="secondary" onClick={onClose} disabled={busy}>Cancelar</Button>
        <Button variant="danger" onClick={() => void remove()} disabled={!match} loading={busy}><Trash2 size={16} aria-hidden="true" />Eliminar definitivamente</Button>
      </>}>
      <p className="text-sm text-text">Esta acción no se puede deshacer. Se borran tu cuenta, tu nombre, tu zona y tu foto de perfil. Tus reportes se conservan sin ningún dato tuyo.</p>
      <label className="block mt-4">
        <span className="block text-sm font-semibold text-text mb-1">Para confirmar, escribe <span className="font-mono text-high-fg">{CONFIRM}</span></span>
        <input className={inputCls} value={text} onChange={e => setText(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} aria-describedby="del-help" />
        <span id="del-help" className="block mt-1 text-xs text-text-soft">Mayúsculas, sin espacios. El botón se activa solo si coincide.</span>
      </label>
      {err && <p role="alert" className="text-sm rounded-card p-2 mt-3 bg-high-bg text-high-fg">{err}</p>}
    </Modal>
  );
}
