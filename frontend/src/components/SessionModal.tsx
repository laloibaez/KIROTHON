import { FormEvent, useState } from 'react';
import { LogOut, ListChecks, ShieldCheck, UserRound, Mail } from 'lucide-react';
import { SheetModal } from './SheetModal';
import { Button } from './Button';
import { IconChip } from './IconChip';
import { inputCls } from './Field';
import { ACCOUNTS_ENABLED } from '../config';
import { AuthError, signIn, signUp, confirmSignUp, resendCode, signOut, useSession, isStaff } from '../lib/session';
import { navigate } from '../router';

interface Props {
  onClose: () => void;
  /** Por qué se pide la sesión (ej. «Para recibir alertas de tu zona…»). */
  purpose?: string;
  /** Se llama al iniciar sesión, o al pulsar «Continuar» si ya había sesión. */
  onSignedIn?: () => void;
}
type Mode = 'signin' | 'signup' | 'confirm';

/** Entrada de sesión ciudadana: iniciar sesión, crear cuenta con correo verificado, o ver la cuenta activa. */
export default function SessionModal({ onClose, purpose, onSignedIn }: Props) {
  const session = useSession();
  const [mode, setMode] = useState<Mode>('signin');
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const fail = (err: unknown) => setError(err instanceof AuthError ? err.message : 'No se pudo completar la operación. Inténtalo de nuevo.');

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError(''); setInfo('');
    try {
      if (mode === 'signin') { await signIn(user, password); setPassword(''); onSignedIn?.(); }
      else if (mode === 'signup') { await signUp(user, password); setMode('confirm'); setInfo('Te enviamos un código al correo. Escríbelo para activar tu cuenta.'); }
      else { await confirmSignUp(user, code); await signIn(user, password); setPassword(''); setCode(''); onSignedIn?.(); }
    } catch (err) { fail(err); } finally { setBusy(false); }
  }
  async function resend() { try { await resendCode(user); setInfo('Enviamos un código nuevo a tu correo.'); setError(''); } catch (err) { fail(err); } }
  const go = (href: string) => { onClose(); navigate(href); };

  return (
    <SheetModal title={session ? 'Tu cuenta' : mode === 'signup' ? 'Crear cuenta' : mode === 'confirm' ? 'Confirma tu correo' : 'Iniciar sesión'} onClose={onClose} size="sm">
      <div className="p-5 grid gap-4">
        <div className="flex flex-col items-center gap-2 text-center">
          <IconChip size="lg">{session ? <UserRound size={28} /> : <Mail size={28} />}</IconChip>
          {session ? (
            <p className="text-sm text-text-soft leading-snug">Sesión iniciada como <strong className="text-text">{session.user}</strong><br />{session.role === 'admin' ? 'Administración' : session.role === 'authority' ? 'Autoridad' : 'Ciudadano'}</p>
          ) : (
            <p className="text-sm text-text-soft leading-snug">{purpose ?? 'Inicia sesión para elegir tu zona y recibir en tiempo real las alertas de las autoridades. Consultar el mapa y reportar un incidente no requiere cuenta.'}</p>
          )}
        </div>
        {session ? (
          <div className="grid gap-2">
            {onSignedIn && <Button size="lg" fullWidth onClick={onSignedIn}>Continuar</Button>}
            <Button variant="secondary" fullWidth onClick={() => go('/mis-solicitudes')}><ListChecks size={16} aria-hidden="true" />Mis solicitudes</Button>
            {isStaff(session.role) && <Button variant="secondary" fullWidth onClick={() => go('/autoridades')}><ShieldCheck size={16} aria-hidden="true" />Panel {session.role === 'admin' ? 'de administración' : 'de autoridades'}</Button>}
            <Button variant="ghost" fullWidth onClick={() => { signOut(); onClose(); }}><LogOut size={16} aria-hidden="true" />Cerrar sesión</Button>
          </div>
        ) : ACCOUNTS_ENABLED ? (
          <form onSubmit={submit} className="grid gap-3">
            <input value={user} onChange={e => setUser(e.target.value)} placeholder="Correo electrónico" aria-label="Correo electrónico" type="email" autoComplete="username" className={inputCls} disabled={mode === 'confirm'} />
            <input value={password} onChange={e => setPassword(e.target.value)} type="password" placeholder="Contraseña" aria-label="Contraseña" autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} className={inputCls} />
            {mode === 'signup' && <p className="text-xs text-text-soft">Mínimo 8 caracteres, con números y minúsculas.</p>}
            {mode === 'confirm' && <input value={code} onChange={e => setCode(e.target.value)} inputMode="numeric" placeholder="Código de 6 dígitos" aria-label="Código de confirmación" autoComplete="one-time-code" className={inputCls} />}
            {error && <p role="alert" className="text-xs rounded-card px-3 py-2 bg-high-bg text-high-fg">{error}</p>}
            {info && <p role="status" className="text-xs rounded-card px-3 py-2 bg-verified-bg text-verified-fg">{info}</p>}
            <Button type="submit" size="lg" fullWidth loading={busy}>{mode === 'signin' ? 'Iniciar sesión' : mode === 'signup' ? 'Crear cuenta' : 'Confirmar y entrar'}</Button>
            <div className="flex items-center justify-between text-sm">
              {mode === 'signin' ? <button type="button" onClick={() => { setMode('signup'); setError(''); }} className="font-semibold text-primary min-h-touch">Crear una cuenta</button>
                : <button type="button" onClick={() => { setMode('signin'); setError(''); setInfo(''); }} className="font-semibold text-primary min-h-touch">Ya tengo cuenta</button>}
              {mode === 'confirm' && <button type="button" onClick={resend} className="text-text-soft min-h-touch">Reenviar código</button>}
            </div>
          </form>
        ) : (
          <p role="status" className="text-xs rounded-card px-3 py-2 bg-amber-bg text-amber-fg">Las cuentas no están conectadas en esta instalación. Faltan VITE_USER_POOL_ID y VITE_USER_POOL_CLIENT_ID.</p>
        )}
      </div>
    </SheetModal>
  );
}
