import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import imageCompression from 'browser-image-compression';
import { ImagePlus, Info, Send, ShieldAlert, Trash2, TriangleAlert, X } from 'lucide-react';
import { Card } from '../components/Card';
import { Button } from '../components/Button';
import { Toast } from '../components/Toast';
import { EmptyState } from '../components/EmptyState';
import { Field, inputCls } from '../components/Field';
import { ZonePicker } from '../components/ZoneSelect';
import { AlertCard, AlertGrid } from '../components/AlertCard';
import { authed, checkImage, putToStorage } from '../lib/authedApi';
import { errorText } from '../lib/api';
import { AdminAlert, Level } from '../lib/alerts';
import { ALL_PERU, useZones, zoneName } from '../lib/zones';

const SOURCE_MAX = 10 * 1024 * 1024;
const IMAGE_MAX = 3 * 1024 * 1024;
const LEVELS: { id: Level; label: string; hint: string; Icon: typeof Info; on: string }[] = [
  { id: 'high', label: 'Alto', hint: 'Peligro inmediato', Icon: ShieldAlert, on: 'border-high bg-high-bg text-high-fg' },
  { id: 'amber', label: 'Medio', hint: 'Precaución', Icon: TriangleAlert, on: 'border-amber bg-amber-bg text-amber-fg' },
  { id: 'neutral', label: 'Informativo', hint: 'Aviso general', Icon: Info, on: 'border-neutral bg-neutral-bg text-neutral-fg' },
];

/** Enviar alertas a una o varias zonas, con vista previa. Las recibe en tiempo real quien tenga esa zona en su perfil. */
export default function AdminAlerts() {
  const zones = useZones();
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [level, setLevel] = useState<Level>('amber');
  const [targets, setTargets] = useState<string[]>([]);
  const [image, setImage] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [imgErr, setImgErr] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [history, setHistory] = useState<AdminAlert[]>([]);
  const [histErr, setHistErr] = useState('');
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const loadHistory = useCallback(async () => {
    try { setHistory((await authed<{ items: AdminAlert[] }>('/api/admin/alerts')).items); setHistErr(''); } catch (e) { setHistErr(errorText(e)); }
  }, []);
  useEffect(() => { void loadHistory(); }, [loadHistory]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const zoneText = useMemo(() => (targets.length ? targets.map(c => zoneName(zones, c)).join(' · ') : 'Sin zonas elegidas'), [targets, zones]);
  const valid = title.trim().length >= 3 && message.trim().length >= 3 && targets.length > 0;

  async function pickImage(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImgErr('');
    const bad = checkImage(file, SOURCE_MAX);
    if (bad) { setImgErr(bad); return; }
    try {
      const out = file.size > IMAGE_MAX ? await imageCompression(file, { maxSizeMB: 1.5, maxWidthOrHeight: 1600, useWebWorker: true }) : file;
      if (out.size > IMAGE_MAX) throw new Error('No se pudo reducir la imagen a menos de 3 MB.');
      if (preview) URL.revokeObjectURL(preview);
      setImage(out); setPreview(URL.createObjectURL(out));
    } catch (x) { setImgErr(errorText(x)); }
  }
  const clearImage = () => { if (preview) URL.revokeObjectURL(preview); setImage(null); setPreview(null); };

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true); setErr('');
    try {
      let imageKey: string | undefined;
      if (image) {
        const up = await authed<{ uploadUrl: string; imageKey: string }>('/api/admin/alerts/upload-url', { method: 'POST', body: JSON.stringify({ contentType: image.type || 'image/jpeg' }) });
        await putToStorage(up.uploadUrl, image);
        imageKey = up.imageKey;
      }
      const created = await authed<AdminAlert>('/api/admin/alerts', { method: 'POST', body: JSON.stringify({ title: title.trim(), message: message.trim(), level, zones: targets, imageKey }) });
      setHistory(h => [created, ...h]);
      setToast(`Alerta enviada a ${created.zones.includes(ALL_PERU) ? 'todo el Perú' : `${created.zones.length} zona${created.zones.length === 1 ? '' : 's'}`}`);
      setTitle(''); setMessage(''); setTargets([]); clearImage();
    } catch (x) { setErr(errorText(x)); } finally { setBusy(false); }
  }

  async function remove(id: string) {
    try { await authed(`/api/admin/alerts/${encodeURIComponent(id)}`, { method: 'DELETE' }); setHistory(h => h.filter(a => a.alertId !== id)); setConfirmId(null); setToast('Alerta eliminada'); }
    catch (x) { setHistErr(errorText(x)); }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] items-start">
      <form onSubmit={submit} className="grid gap-4" aria-label="Enviar alerta">
        <Card as="section" className="grid gap-4">
          <h2 className="text-base font-semibold text-text">Nueva alerta</h2>
          <Field label="Título" hint={`${title.length}/100`}>
            <input className={inputCls} value={title} maxLength={100} onChange={e => setTitle(e.target.value)} placeholder="Ej: Lluvia intensa esta noche" required minLength={3} />
          </Field>
          <Field label="Mensaje" hint={`${message.length}/1000`}>
            <textarea className={`${inputCls} py-3 min-h-28 resize-y`} value={message} maxLength={1000} onChange={e => setMessage(e.target.value)} placeholder="Qué pasa, dónde y qué debe hacer la población" required minLength={3} />
          </Field>
          <fieldset>
            <legend className="text-sm font-semibold text-text mb-1">Nivel de riesgo</legend>
            <div className="grid grid-cols-3 gap-2">
              {LEVELS.map(({ id, label, hint, Icon, on }) => (
                <button key={id} type="button" aria-pressed={level === id} onClick={() => setLevel(id)}
                  className={`flex flex-col items-center gap-1 rounded-card border px-2 py-3 min-h-touch text-xs font-semibold transition-colors duration-fast ${level === id ? on : 'border-border bg-card text-text hover:border-primary'}`}>
                  <Icon size={18} aria-hidden="true" />{label}<span className="font-normal opacity-80">{hint}</span>
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="text-sm font-semibold text-text mb-1">Zonas destino</legend>
            <ZonePicker value={targets} onChange={setTargets} />
            <p className="text-xs text-text-soft mt-2">Llega en tiempo real a quien tenga en su perfil una zona dentro de estas (departamento, provincia o distrito).</p>
          </fieldset>
          <div>
            <p className="text-sm font-semibold text-text mb-1">Imagen (opcional)</p>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={pickImage} aria-label="Elegir imagen de la alerta" />
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" variant="secondary" onClick={() => fileRef.current?.click()}><ImagePlus size={16} aria-hidden="true" />{image ? 'Cambiar imagen' : 'Elegir imagen'}</Button>
              {image && <Button type="button" size="sm" variant="ghost" onClick={clearImage}><X size={16} aria-hidden="true" />Quitar</Button>}
            </div>
            <p className="text-xs text-text-soft mt-1">JPG, PNG o WebP. Se reduce a menos de 3 MB.</p>
            {imgErr && <p role="alert" className="text-sm rounded-card p-2 mt-2 bg-high-bg text-high-fg">{imgErr}</p>}
          </div>
          {err && <p role="alert" className="text-sm rounded-card p-3 bg-high-bg text-high-fg">{err}</p>}
          <Button type="submit" size="lg" loading={busy} disabled={!valid}><Send size={18} aria-hidden="true" />Enviar alerta</Button>
        </Card>
      </form>

      <div className="grid gap-6">
        <section aria-labelledby="prev" className="grid gap-2">
          <h2 id="prev" className="text-sm font-semibold text-text">Vista previa</h2>
          <div className="max-w-sm">
            <AlertCard level={level} title={title.trim() || 'Título de la alerta'} description={message.trim() || 'El mensaje aparecerá aquí.'}
              imageUrl={preview} source="Autoridades" zone={zoneText} date={new Date().toISOString()} isNew />
          </div>
        </section>
        <section aria-labelledby="enviadas" className="grid gap-2">
          <h2 id="enviadas" className="text-sm font-semibold text-text">Enviadas</h2>
          {histErr && <p role="alert" className="text-sm rounded-card p-3 bg-high-bg text-high-fg">{histErr}</p>}
          {history.length === 0 && !histErr ? <EmptyState icon={<Send size={24} />} title="Aún no enviaste alertas" />
            : <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                {history.map(a => (
                  <AlertCard key={a.alertId} level={a.level} title={a.title} description={a.message} imageUrl={a.imageUrl} source="Autoridades"
                    zone={a.zones.includes(ALL_PERU) ? 'Todo el Perú' : a.zoneLabels.join(' · ')} date={a.createdAt}
                    footer={confirmId === a.alertId
                      ? <span className="flex items-center gap-2 text-xs"><span className="text-text">¿Eliminar?</span>
                          <Button size="sm" variant="danger" onClick={() => void remove(a.alertId)}>Sí, eliminar</Button>
                          <Button size="sm" variant="ghost" onClick={() => setConfirmId(null)}>No</Button></span>
                      : <Button size="sm" variant="ghost" onClick={() => setConfirmId(a.alertId)} className="justify-self-start"><Trash2 size={14} aria-hidden="true" />Eliminar</Button>} />
                ))}
              </div>}
        </section>
      </div>
      {toast && <Toast message={toast} onDismiss={() => setToast(null)} />}
    </div>
  );
}
