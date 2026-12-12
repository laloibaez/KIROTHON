import { useState } from 'react';
import { DEMO_ACCOUNTS } from '../data/devDemo';
import { AUTH_MODE, AuthError, signIn, signOut, useSession } from '../data/session';

const C = {
  bg: '#F5F7F3', ink: '#102F42', green: '#00685F', greenLight: '#E6F2F1',
  greenBorder: '#B2D8D5', muted: '#5A7384', border: '#D6DDE2', white: '#FFFFFF',
};

interface Props {
  onClose: () => void;
  /** Texto que explica por qué se pide la sesión (ej. «Para agregar un incidente…») */
  purpose?: string;
  /** Se llama al iniciar sesión, o al pulsar «Continuar» si ya había sesión. */
  onSignedIn?: () => void;
}

/**
 * Perfil y entrada de sesión. Con Cognito configurado inicia sesión con la cuenta
 * real; en la demo de desarrollo acepta las cuentas de prueba; si no hay ninguno,
 * conserva el aviso de autenticación pendiente.
 */
export default function SessionModal({ onClose, purpose, onSignedIn }: Props) {
  const session = useSession();
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await signIn(user, password);
      setPassword('');
      onSignedIn?.();
    } catch (err) {
      setError(err instanceof AuthError ? err.message : 'No se pudo iniciar sesión. Inténtalo de nuevo.');
    } finally {
      setBusy(false);
    }
  }

  function go(hash: string) {
    onClose();
    window.location.hash = hash;
  }

  const enabled = AUTH_MODE !== 'none';

  return (
    <div
      className="fixed inset-0 z-[2000] flex items-end sm:items-center justify-center bg-black/40 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Perfil"
    >
      {/* max-h en dvh: con el teclado abierto el contenido se desplaza en lugar de quedar oculto */}
      <div
        className="rounded-t-2xl sm:rounded-2xl shadow-2xl w-full sm:max-w-sm overflow-y-auto overscroll-contain"
        style={{ background: C.white, maxHeight: '100dvh' }}
      >
        <div className="flex justify-center pt-3 pb-1 sm:hidden">
          <div className="w-10 h-1 rounded-full bg-gray-200" />
        </div>
        <div className="p-6">
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-base font-semibold" style={{ color: C.ink }}>Perfil</h2>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors focus:outline-none focus:ring-2"
              style={{ color: C.muted }}
              aria-label="Cerrar"
            >
              <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <div className="flex flex-col items-center mb-6">
            <div className="w-16 h-16 rounded-full flex items-center justify-center mb-3" style={{ background: C.greenLight }}>
              <svg width="30" height="30" fill="none" stroke={C.green} strokeWidth="1.5" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
            </div>
            {session ? (
              <p className="text-sm text-center leading-snug" style={{ color: C.muted }}>
                Sesión iniciada como <strong style={{ color: C.ink }}>{session.user}</strong>
                <br />
                {session.role === 'admin' ? 'Administración' : 'Ciudadano'}
                {AUTH_MODE === 'demo' ? ' · cuenta de prueba' : ''}
              </p>
            ) : (
              <p className="text-sm text-center leading-snug" style={{ color: C.muted }}>
                {purpose ?? <>Inicia sesión para enviar reportes<br />y agregar observaciones.</>}
              </p>
            )}
          </div>

          {session ? (
            <div className="space-y-3">
              {onSignedIn && (
                <button
                  onClick={onSignedIn}
                  className="w-full text-white font-semibold py-3 rounded-xl text-sm focus:outline-none focus:ring-2"
                  style={{ background: C.green }}
                >
                  Continuar
                </button>
              )}
              <button
                onClick={() => go('#/mis-solicitudes')}
                className="w-full font-semibold py-3 rounded-xl text-sm border focus:outline-none focus:ring-2"
                style={{ color: C.green, borderColor: C.greenBorder, background: C.greenLight }}
              >
                Mis solicitudes
              </button>
              <button
                onClick={signOut}
                className="w-full font-semibold py-3 rounded-xl text-sm border focus:outline-none focus:ring-2"
                style={{ color: C.ink, borderColor: C.border, background: C.white }}
              >
                Cerrar sesión
              </button>
            </div>
          ) : enabled ? (
            <form onSubmit={submit} className="space-y-3">
              <input
                value={user}
                onChange={(e) => setUser(e.target.value)}
                placeholder={AUTH_MODE === 'cognito' ? 'Correo electrónico' : 'Usuario'}
                aria-label="Usuario"
                type={AUTH_MODE === 'cognito' ? 'email' : 'text'}
                autoComplete="username"
                className="w-full border rounded-xl px-4 py-3 text-base sm:text-sm focus:outline-none focus:ring-2"
                style={{ borderColor: C.border, color: C.ink }}
              />
              <input
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                type="password"
                placeholder="Contraseña"
                aria-label="Contraseña"
                autoComplete="current-password"
                className="w-full border rounded-xl px-4 py-3 text-base sm:text-sm focus:outline-none focus:ring-2"
                style={{ borderColor: C.border, color: C.ink }}
              />
              {error && <p role="alert" className="text-xs" style={{ color: '#B91C1C' }}>{error}</p>}
              <button
                type="submit"
                disabled={busy}
                className="w-full text-white font-semibold py-3 rounded-xl text-sm focus:outline-none focus:ring-2 disabled:opacity-60"
                style={{ background: C.green }}
              >
                {busy ? 'Iniciando sesión…' : 'Iniciar sesión'}
              </button>
              {AUTH_MODE === 'demo' && (
                <p
                  className="text-[11px] leading-snug rounded-lg px-3 py-2 border"
                  style={{ background: '#F3E8FF', color: '#6B21A8', borderColor: '#E9D5FF' }}
                >
                  Demo de desarrollo · acceso de prueba: <strong>{DEMO_ACCOUNTS.citizen.user}</strong> /{' '}
                  <strong>{DEMO_ACCOUNTS.citizen.password}</strong>
                </p>
              )}
            </form>
          ) : (
            <div className="space-y-3">
              <input disabled placeholder="Correo electrónico" className="w-full border rounded-xl px-4 py-3 text-sm bg-gray-50" style={{ borderColor: C.border }} />
              <input disabled type="password" placeholder="Contraseña" className="w-full border rounded-xl px-4 py-3 text-sm bg-gray-50" style={{ borderColor: C.border }} />
              <button disabled className="w-full text-white font-semibold py-3 rounded-xl opacity-40 cursor-not-allowed text-sm" style={{ background: C.green }}>
                Iniciar sesión
              </button>
              <p className="text-xs text-center" style={{ color: C.muted }}>Autenticación disponible próximamente</p>
            </div>
          )}

          <div className="mt-5 pt-4 border-t flex items-center justify-between" style={{ borderColor: C.border }}>
            <button
              onClick={() => go('#/admin')}
              className="text-sm font-medium underline-offset-2 hover:underline focus:outline-none"
              style={{ color: C.green }}
            >
              Administración
            </button>
            <button onClick={onClose} className="text-sm font-medium focus:outline-none" style={{ color: C.muted }}>
              Cerrar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
