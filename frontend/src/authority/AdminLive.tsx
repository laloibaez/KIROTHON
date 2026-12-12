import { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, Archive, ChevronDown, ExternalLink, Pencil, RotateCcw, Save, Search, Undo2, Eraser } from 'lucide-react';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { Button } from '../components/Button';
import { EmptyState } from '../components/EmptyState';
import { Field, inputCls } from '../components/Field';
import { IconChip } from '../components/IconChip';
import { StatCard } from '../components/StatCard';
import { LiveSourcesStrip, KIND_ICON } from '../components/LiveAlertsPanel';
import { useLiveAlerts } from '../lib/liveFeeds';
import { WriteError, clearLiveOverride, notifyDataChanged, saveLiveOverride } from '../lib/writes';
import { LiveAlert, LiveOverride, LiveSeverity, LIVE_KIND_LABELS, LIVE_SEVERITY_LABELS } from '../types';
import { timeAgo } from '../lib/priority';
import { suggestPlaces, Place } from '../lib/places';
import { Megaphone, Send } from 'lucide-react';
import { MapView, PERU_VIEW } from '../components/MapView';
import { MapLegend } from '../components/MapShell';

const SEVERITIES: LiveSeverity[] = ['high', 'amber', 'neutral'];

/** Corrección de alertas en vivo: las fuentes a veces fallan (ubicación, magnitud, titular). */
export default function AdminLive({ focusId }: { focusId?: string }) {
  const live = useLiveAlerts();
  const [q, setQ] = useState('');
  const [view, setView] = useState<'all' | 'edited' | 'hidden'>('all');
  const [selId, setSelId] = useState<string | undefined>(focusId);
  const rows = live.all;
  const ql = q.trim().toLowerCase();
  const visible = useMemo(() => rows.filter(a =>
    (view === 'all' ? !a.retired : view === 'edited' ? a.edited && !a.retired : a.retired) &&
    (!ql || [a.title, a.place, a.source, a.id].some(v => v?.toLowerCase().includes(ql)))), [rows, view, ql]);
  const edited = rows.filter(a => a.edited && !a.retired).length;
  const hidden = rows.filter(a => a.retired).length;
  const rawById = useMemo(() => new Map(live.raw.map(a => [a.id, a])), [live.raw]);
  const overrideById = useMemo(() => new Map(live.overrides.map(o => [o.id, o])), [live.overrides]);
  const mapAlerts = useMemo(() => visible.filter(a => !a.retired), [visible]);
  const selected = mapAlerts.find(a => a.id === selId);
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 stagger">
        <StatCard tone="primary" icon={<Activity size={22} />} value={rows.length - hidden} title="Alertas en vivo" note="Leídas ahora" />
        <StatCard tone="verified" icon={<Pencil size={22} />} value={edited} title="Corregidas" />
        <StatCard tone="high" icon={<Archive size={22} />} value={hidden} title="Ocultas" />
      </div>
      <NewAlert />
      <LiveSourcesStrip sources={live.sources} updatedAt={live.updatedAt} loading={live.loading} onRefresh={() => void live.refresh()} />
      <p className="text-xs text-text-soft">Las correcciones se guardan en el servidor y todos las ven en el mapa. Si la fuente cambia el dato después, tu corrección se mantiene.</p>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 rounded-full px-4 border border-border bg-card min-h-touch flex-1 min-w-48 focus-within:border-primary transition-colors duration-fast">
          <Search size={14} className="text-text-soft" aria-hidden="true" />
          <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar por título, lugar o fuente" aria-label="Buscar alerta" className="flex-1 bg-transparent text-sm outline-none text-text placeholder:text-text-soft" />
        </label>
        <div className="flex gap-2" role="group" aria-label="Filtrar alertas">
          {([['all', 'Todas'], ['edited', 'Corregidas'], ['hidden', 'Ocultas']] as const).map(([id, label]) => (
            <button key={id} onClick={() => setView(id)} aria-pressed={view === id}
              className={`px-4 min-h-touch rounded-full text-xs font-semibold border ${view === id ? 'bg-primary text-primary-fg border-primary' : 'bg-card text-text border-border'}`}>{label}</button>
          ))}
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] items-start">
        <div className="isolate relative h-[24rem] lg:h-[calc(100dvh-8rem)] lg:sticky lg:top-20 overflow-hidden rounded-card border border-border shadow-card">
          <MapView alerts={mapAlerts} view={PERU_VIEW} center={PERU_VIEW.center} zoom={PERU_VIEW.zoom} zoomPosition="topleft"
            selectedAlertId={selId} onSelectAlert={a => setSelId(a.id)} onEditAlert={a => setSelId(a.id)}
            flyTo={selected && selected.lat !== null && selected.lng !== null ? [selected.lat, selected.lng] : undefined} />
          <MapLegend defaultOpen={false} />
        </div>
        <div className="grid gap-3 min-w-0">
          {visible.length === 0 && <EmptyState icon={<Activity size={26} />} title={live.loading ? 'Consultando fuentes…' : 'Sin alertas'} text="Cambia el filtro o espera la próxima lectura." />}
          {visible.map(a => <LiveRow key={`${a.id}:${overrideById.get(a.id)?.updatedAt ?? ''}`} alert={a} base={rawById.get(a.id) ?? overrideById.get(a.id)?.snapshot ?? a} override={overrideById.get(a.id)} autoOpen={a.id === selId} />)}
        </div>
      </div>
    </div>
  );
}

function LiveRow({ alert: a, base, override, autoOpen }: { alert: LiveAlert; base: LiveAlert; override?: LiveOverride; autoOpen: boolean }) {
  const [open, setOpen] = useState(autoOpen);
  const [title, setTitle] = useState(a.title);
  const [summary, setSummary] = useState(a.summary ?? '');
  const [severity, setSeverity] = useState<LiveSeverity>(a.severity);
  const [place, setPlace] = useState(a.place ?? '');
  const [lat, setLat] = useState(a.lat === null ? '' : String(a.lat));
  const [lng, setLng] = useState(a.lng === null ? '' : String(a.lng));
  const [reason, setReason] = useState('');
  const [hiding, setHiding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const Icon = KIND_ICON[a.kind];
  useEffect(() => { if (autoOpen) { setOpen(true); ref.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }); } }, [autoOpen]);

  const latN = lat.trim() === '' ? null : Number(lat); const lngN = lng.trim() === '' ? null : Number(lng);
  const coordOk = (latN === null && lngN === null) || (latN !== null && lngN !== null && Number.isFinite(latN) && Number.isFinite(lngN) && Math.abs(latN) <= 90 && Math.abs(lngN) <= 180);
  const dirty = title.trim() !== a.title || summary.trim() !== (a.summary ?? '') || severity !== a.severity || place.trim() !== (a.place ?? '') || latN !== a.lat || lngN !== a.lng;

  async function run(fn: () => Promise<unknown>, okText: string) {
    setBusy(true); setMsg(null);
    try { await fn(); setMsg({ ok: true, text: okText }); setHiding(false); setReason(''); notifyDataChanged(); }
    catch (e) { setMsg({ ok: false, text: e instanceof WriteError ? e.message : 'No se pudo guardar.' }); }
    finally { setBusy(false); }
  }
  const save = () => run(() => saveLiveOverride(a.id, {
    title: title.trim(), summary: summary.trim(), severity, place: place.trim(), lat: latN, lng: lngN,
    precision: latN === null ? 'sin_ubicacion' : (latN !== base.lat || lngN !== base.lng ? 'exacta' : a.precision), snapshot: base,
  }), 'Guardado. El mapa ya muestra la corrección.');
  const hide = () => run(() => saveLiveOverride(a.id, { retired: true, reason: reason.trim(), snapshot: base }), 'Alerta oculta del mapa.');
  const restore = () => run(() => saveLiveOverride(a.id, { retired: false, snapshot: base }), 'Alerta restaurada.');
  const reset = () => run(() => clearLiveOverride(a.id), 'Corrección quitada: vuelve el dato original de la fuente.');

  return (
    <div ref={ref}>
      <Card as="article" accent={a.retired || a.severity === 'high' ? 'high' : a.severity === 'amber' ? 'amber' : 'neutral'}>
        <div className="flex items-start gap-3">
          <IconChip size="sm" tone={a.retired ? 'high' : a.severity}><Icon size={16} /></IconChip>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-text">{a.title}</p>
            <p className="text-xs text-text-soft">{LIVE_KIND_LABELS[a.kind]} · {LIVE_SEVERITY_LABELS[a.severity]} · {a.place ?? 'Perú'}{a.metric ? ` · ${a.metric}` : ''} · {timeAgo(a.time)} · {a.source}</p>
            <p className="text-xs font-mono text-text-soft break-all">{a.id}</p>
          </div>
          {a.retired ? <Badge variant="high">Oculta</Badge> : a.edited ? <Badge variant="verified">Corregida</Badge> : <Badge variant="demo">Original</Badge>}
          <button onClick={() => setOpen(v => !v)} aria-expanded={open} aria-label={open ? 'Cerrar edición' : 'Editar'} className="min-h-touch min-w-touch flex items-center justify-center text-text-soft hover:text-primary">
            <ChevronDown size={18} className={`transition-transform duration-base ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>
        </div>
        {a.edited && override?.updatedAt && <p className="text-xs text-text-soft mt-1">Corregida {timeAgo(override.updatedAt)}{override.updatedBy ? ` por ${override.updatedBy}` : ''}.</p>}
        {open && (
          <div className="grid gap-3 mt-3 animate-fade-up">
            <Field label="Título"><input value={title} onChange={e => setTitle(e.target.value)} maxLength={140} className={inputCls} /></Field>
            <Field label="Descripción"><textarea value={summary} onChange={e => setSummary(e.target.value)} rows={3} maxLength={600} className={`${inputCls} py-3`} /></Field>
            <div className="grid sm:grid-cols-4 gap-3">
              <Field label="Prioridad"><select value={severity} onChange={e => setSeverity(e.target.value as LiveSeverity)} className={inputCls}>{SEVERITIES.map(s => <option key={s} value={s}>{LIVE_SEVERITY_LABELS[s]}</option>)}</select></Field>
              <Field label="Lugar"><input value={place} onChange={e => setPlace(e.target.value)} maxLength={80} className={inputCls} /></Field>
              <Field label="Latitud"><input value={lat} onChange={e => setLat(e.target.value)} inputMode="decimal" className={inputCls} /></Field>
              <Field label="Longitud"><input value={lng} onChange={e => setLng(e.target.value)} inputMode="decimal" className={inputCls} /></Field>
            </div>
            {!coordOk && <p role="alert" className="text-xs text-high-fg">Latitud y longitud deben ser números válidos (o las dos vacías).</p>}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2 mt-3">
          {open ? <Button onClick={save} disabled={!dirty || busy || !coordOk || title.trim().length < 3}><Save size={16} aria-hidden="true" />Guardar corrección</Button>
            : !a.retired && <Button variant="secondary" onClick={() => setOpen(true)}><Pencil size={16} aria-hidden="true" />Corregir</Button>}
          {a.retired ? <Button variant="secondary" onClick={restore} disabled={busy}><Undo2 size={16} aria-hidden="true" />Restaurar</Button>
            : <Button variant="danger" onClick={() => setHiding(v => !v)}><Archive size={16} aria-hidden="true" />Ocultar (dato erróneo)</Button>}
          {a.edited && <Button variant="ghost" onClick={reset} disabled={busy}><RotateCcw size={16} aria-hidden="true" />Quitar corrección</Button>}
          {a.url && <a href={a.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-primary min-h-touch px-2">Ver fuente <ExternalLink size={12} aria-hidden="true" /></a>}
        </div>
        {hiding && (
          <div className="mt-3 rounded-card border border-high bg-high-bg p-3 grid gap-2">
            <Field label="Motivo" hint="Mínimo 5 caracteres. Queda registrado."><textarea value={reason} onChange={e => setReason(e.target.value)} rows={2} maxLength={300} className={`${inputCls} py-3`} /></Field>
            <div className="flex gap-2">
              <Button variant="danger" onClick={hide} disabled={reason.trim().length < 5 || busy}><Eraser size={16} aria-hidden="true" />Confirmar</Button>
              <Button variant="ghost" onClick={() => { setHiding(false); setReason(''); }}>Cancelar</Button>
            </div>
          </div>
        )}
        {msg && <p role="status" className={`text-xs mt-2 ${msg.ok ? 'text-verified-fg' : 'text-high-fg'}`}>{msg.text}</p>}
      </Card>
    </div>
  );
}

const NEW_KINDS = [['evento', 'Evento / aviso general'], ['lluvia', 'Lluvia o clima'], ['emergencia', 'Emergencia']] as const;

/** Enviar una alerta propia: aparece en el mapa y en las listas de todos al instante. */
function NewAlert() {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<'evento' | 'lluvia' | 'emergencia'>('evento');
  const [severity, setSeverity] = useState<LiveSeverity>('amber');
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [url, setUrl] = useState('');
  const [placeQ, setPlaceQ] = useState('');
  const [place, setPlace] = useState<Place | null>(null);
  const [lat, setLat] = useState(''); const [lng, setLng] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const sug = place ? [] : suggestPlaces(placeQ);
  const latN = lat.trim() === '' ? null : Number(lat); const lngN = lng.trim() === '' ? null : Number(lng);
  const coordOk = (latN === null && lngN === null) || (latN !== null && lngN !== null && Number.isFinite(latN) && Number.isFinite(lngN) && Math.abs(latN) <= 90 && Math.abs(lngN) <= 180);
  const urlOk = !url.trim() || /^https?:\/\//.test(url.trim());
  const ready = title.trim().length >= 3 && summary.trim().length >= 5 && coordOk && urlOk;

  const choose = (pl: Place) => { setPlace(pl); setPlaceQ(pl.name); setLat(String(pl.lat)); setLng(String(pl.lng)); };
  async function send() {
    setBusy(true); setMsg(null);
    const id = `admin:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const precision = latN === null ? 'sin_ubicacion' : place && latN === place.lat && lngN === place.lng ? 'aproximada' : 'exacta';
    const snapshot = { kind, severity, title: title.trim(), summary: summary.trim(), lat: latN, lng: lngN, place: place?.departamento ?? (placeQ.trim() || undefined), precision, time: new Date().toISOString(), source: 'Administración Trama', url: url.trim() || undefined };
    try {
      await saveLiveOverride(id, { ...snapshot, snapshot });
      setMsg({ ok: true, text: 'Alerta publicada. Ya se ve en el mapa y en las listas.' });
      setTitle(''); setSummary(''); setUrl(''); setPlace(null); setPlaceQ(''); setLat(''); setLng('');
      notifyDataChanged();
    } catch (e) { setMsg({ ok: false, text: e instanceof WriteError ? e.message : 'No se pudo enviar.' }); }
    finally { setBusy(false); }
  }
  return (
    <Card as="section" accent="primary">
      <button type="button" onClick={() => setOpen(v => !v)} aria-expanded={open} className="w-full flex items-center gap-3 text-left min-h-touch">
        <IconChip><Megaphone size={20} /></IconChip>
        <span className="flex-1 min-w-0"><span className="block text-sm font-bold text-text">Publicar una alerta en vivo</span><span className="block text-xs text-text-soft">Sale en el mapa, el monitor y Alertas para todos. Para avisar por zona usa «Enviar aviso».</span></span>
        <ChevronDown size={18} className={`text-text-soft transition-transform duration-base ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <div className="grid gap-3 mt-3 animate-fade-up">
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Tipo"><select value={kind} onChange={e => setKind(e.target.value as typeof kind)} className={inputCls}>{NEW_KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
            <Field label="Prioridad"><select value={severity} onChange={e => setSeverity(e.target.value as LiveSeverity)} className={inputCls}>{SEVERITIES.map(s => <option key={s} value={s}>{LIVE_SEVERITY_LABELS[s]}</option>)}</select></Field>
          </div>
          <Field label="Título"><input value={title} onChange={e => setTitle(e.target.value)} maxLength={140} placeholder="Ej: Desborde del canal en Tumán" className={inputCls} /></Field>
          <Field label="Descripción" hint="Qué pasa y qué debe hacer la gente."><textarea value={summary} onChange={e => setSummary(e.target.value)} rows={3} maxLength={600} className={`${inputCls} py-3`} /></Field>
          <div className="relative">
            <Field label="Lugar" hint="Elige uno de la lista para ubicarlo en el mapa, o escribe las coordenadas.">
              <input value={placeQ} onChange={e => { setPlaceQ(e.target.value); setPlace(null); }} placeholder="Chiclayo, Tumán, Piura…" className={inputCls} />
            </Field>
            {sug.length > 0 && (
              <ul className="absolute z-modal mt-1 w-full rounded-card border border-border bg-card shadow-card-hover overflow-hidden">
                {sug.map(pl => <li key={pl.id}><button type="button" onClick={() => choose(pl)} className="w-full px-4 min-h-touch text-left text-sm text-text hover:bg-primary-soft"><span className="font-semibold">{pl.name}</span> <span className="text-xs text-text-soft">· {pl.departamento}</span></button></li>)}
              </ul>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Latitud"><input value={lat} onChange={e => setLat(e.target.value)} inputMode="decimal" className={inputCls} /></Field>
            <Field label="Longitud"><input value={lng} onChange={e => setLng(e.target.value)} inputMode="decimal" className={inputCls} /></Field>
          </div>
          <Field label="Enlace (opcional)"><input value={url} onChange={e => setUrl(e.target.value)} placeholder="https://…" className={inputCls} /></Field>
          {!coordOk && <p role="alert" className="text-xs text-high-fg">Latitud y longitud deben ser números válidos (o las dos vacías).</p>}
          {!urlOk && <p role="alert" className="text-xs text-high-fg">El enlace debe empezar con http:// o https://</p>}
          <div className="flex items-center gap-3">
            <Button onClick={send} disabled={!ready} loading={busy}><Send size={16} aria-hidden="true" />Publicar alerta</Button>
            {msg && <p role="status" className={`text-xs ${msg.ok ? 'text-verified-fg' : 'text-high-fg'}`}>{msg.text}</p>}
          </div>
        </div>
      )}
    </Card>
  );
}
