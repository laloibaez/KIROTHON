import { useState } from 'react';
import { ArrowLeft, LogIn } from 'lucide-react';
import { Logo } from '../components/Logo';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { EnvErrorScreen } from '../components/EnvErrorScreen';
import { missingEnv, signIn } from '../lib/auth';

interface Props {
  onToken: (t: string) => void;
  onBack: () => void;
}

export default function AuthorityLogin({ onToken, onBack }: Props) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const missing = missingEnv();
  if (missing.length) return <EnvErrorScreen missing={missing} />;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(''); setBusy(true);
    try { onToken(await signIn(email.trim(), password)); }
    catch (err) { setError(err instanceof Error ? err.message : 'No se pudo ingresar'); }
    finally { setBusy(false); }
  };

  const field = 'w-full rounded-card border px-3 min-h-[44px] text-sm';
  const fieldStyle = { backgroundColor: 'var(--color-card)', borderColor: 'var(--color-border)', color: 'var(--color-text)' };

  return (
    <div className="min-h-[100dvh] flex flex-col items-center justify-center px-4" style={{ backgroundColor: 'var(--color-bg)' }}>
      <Logo size="lg" className="mb-6" />
      <Card padding="lg" className="w-full max-w-sm">
        <h1 className="text-xl font-bold mb-1" style={{ color: 'var(--color-text)' }}>Acceso de autoridades</h1>
        <p className="text-sm mb-4" style={{ color: 'var(--color-text-soft)' }}>Solo personal autorizado.</p>
        <form onSubmit={submit} className="grid gap-3">
          <label className="grid gap-1 text-sm" style={{ color: 'var(--color-text)' }}>Correo electrónico
            <input type="email" required autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} className={field} style={fieldStyle} disabled={busy} />
          </label>
          <label className="grid gap-1 text-sm" style={{ color: 'var(--color-text)' }}>Contraseña
            <input type="password" required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} className={field} style={fieldStyle} disabled={busy} />
          </label>
          {error && <p role="alert" className="text-sm rounded-card p-2" style={{ backgroundColor: 'var(--color-high-bg)', color: 'var(--color-high-fg)' }}>{error}</p>}
          <Button type="submit" size="lg" fullWidth loading={busy}><LogIn size={16} aria-hidden="true" />Ingresar</Button>
        </form>
        <button onClick={onBack} className="mt-3 flex items-center gap-1 text-sm min-h-[44px]" style={{ color: 'var(--color-text-soft)' }}>
          <ArrowLeft size={14} aria-hidden="true" />Volver
        </button>
      </Card>
    </div>
  );
}
