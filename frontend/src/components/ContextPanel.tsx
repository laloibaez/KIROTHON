import { useEffect, useState } from 'react';

interface Link { institution: string; title: string; url: string; kind: string; label: string; check: string }

/** Enlaces de contexto (riesgo, estaciones, vías, comunicados). No son eventos ni puntos del mapa. */
export default function ContextPanel() {
  const [open, setOpen] = useState(false);
  const [links, setLinks] = useState<Link[] | null>(null);
  useEffect(() => {
    if (!open || links) return;
    fetch('/data/context-links.json').then((r) => (r.ok ? r.json() : { links: [] })).then((j: { links?: Link[] }) => setLinks(j.links ?? [])).catch(() => setLinks([]));
  }, [open, links]);
  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="text-xs font-semibold rounded-full px-3 py-1.5 border"
        style={{ background: '#E0F2FE', color: '#075985', borderColor: '#BAE6FD' }}
      >
        Contexto
      </button>
      {open && (
        <div role="dialog" aria-label="Contexto" className="absolute right-0 mt-2 w-80 max-w-[90vw] rounded-xl border shadow-lg bg-white p-3 z-[1500] space-y-2 text-xs" style={{ borderColor: '#BAE6FD' }}>
          <p className="font-semibold" style={{ color: '#075985' }}>Contexto · no son eventos ocurridos</p>
          {!links && <p style={{ color: '#5A7384' }}>Cargando…</p>}
          {links?.map((l, i) => (
            <div key={i} className="rounded-lg border p-2" style={{ borderColor: '#E5E7EB' }} data-context-kind={l.kind}>
              <p className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full border" style={{ background: l.kind === 'riesgo' ? '#F1F5F9' : '#E0F2FE', color: l.kind === 'riesgo' ? '#334155' : '#075985', borderColor: '#CBD5E1' }}>{l.label}</span>
                <span className="font-semibold" style={{ color: '#102F42' }}>{l.institution}</span>
              </p>
              <a href={l.url} target="_blank" rel="noopener noreferrer" className="font-medium hover:underline" style={{ color: '#00685F' }}>{l.title} →</a>
              <p className="mt-0.5" style={{ color: '#5A7384' }}>{l.check}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
