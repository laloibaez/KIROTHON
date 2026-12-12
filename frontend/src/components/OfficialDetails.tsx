import { formatDateTime } from '../data/demoData';
import type { ContextLinkInfo, OfficialExtras } from '../data/provenance';
import ProvenanceBadge from './ProvenanceBadge';

interface SourceLike {
  id: string;
  institution: string;
  title: string;
  url: string;
  date: string;
  retrievedAt: string;
  publishedAt?: string;
  originalId?: string;
  lastSuccessAt?: string | null;
  recordType?: string;
}

export interface OfficialIncidentLike {
  procedencia?: string;
  eventDate: string;
  simulatedVerification?: boolean;
  scope?: string;
  precision?: string;
  ubigeo?: string;
  statusOriginal?: string | null;
  coordEstimated?: boolean;
  lat?: number;
  sources: SourceLike[];
  contextLinks?: ContextLinkInfo[];
  correlation?: { rule?: string; reasons?: string[] } | null;
  extras?: OfficialExtras;
}

const C = { ink: '#102F42', muted: '#5A7384', border: '#E5E7EB', green: '#00685F' };
const dt = (iso?: string | null) => (iso ? formatDateTime(iso) : 'No informada');
const short = (h: string) => (h ? `${h.slice(0, 12)}…${h.slice(-6)}` : 'sin hash');

function List({ title, items, field }: { title: string; items?: string[] | null; field: string }) {
  if (!items || items.length === 0) return null;
  return (
    <div data-field={field}>
      <p className="font-semibold mb-1" style={{ color: C.ink }}>{title}</p>
      <ul className="list-disc pl-5 space-y-0.5" style={{ color: C.muted }}>{items.map((d, i) => <li key={i}>{d}</li>)}</ul>
    </div>
  );
}

/** Ficha: procedencia, IDs originales, fechas separadas, daños, provincia por fuente, originales, prensa y contexto. */
export default function OfficialDetails({ incident }: { incident: OfficialIncidentLike }) {
  const x = incident.extras;
  const traced = incident.sources.filter((s) => s.originalId);
  const links = incident.contextLinks ?? [];
  if (traced.length === 0 && !x && links.length === 0) return null;
  const scope = x?.scope ?? incident.scope;
  const hasPoint = Number.isFinite(incident.lat);

  return (
    <div className="bg-white rounded-2xl border border-gray-200 p-5 space-y-4 text-xs" data-section="trazabilidad">
      <div className="flex items-center gap-2 flex-wrap">
        <h3 className="text-sm font-semibold text-gray-900">Trazabilidad del registro</h3>
        <ProvenanceBadge incident={incident} />
      </div>

      {(scope || incident.precision) && (
        <p className="rounded-lg px-3 py-2" style={{ background: '#F1F5F9', color: C.ink }} data-field="alcance">
          {scope === 'distrito' && <><strong>Alcance de distrito.</strong> La fuente no da coordenadas. </>}
          {scope === 'lugar' && <><strong>Solo nombre de lugar.</strong> La fuente no indica distrito ni coordenadas; no se dibuja en el mapa. </>}
          {scope === 'departamento' && <><strong>Ámbito departamental o regional.</strong> No es un punto. </>}
          {incident.coordEstimated && hasPoint && <><strong>Punto estimado.</strong> </>}
          {incident.precision}
        </p>
      )}

      {traced.length > 0 && (
        <div className="space-y-2">
          {traced.map((s) => (
            <div key={s.id} className="rounded-xl border p-3 space-y-1" style={{ borderColor: C.border }} data-field="fuente" data-record-type={s.recordType ?? ''}>
              <div className="flex items-center gap-2 flex-wrap">
                <p className="font-semibold" style={{ color: C.ink }}>{s.institution} · ID original <span className="font-mono">{s.originalId}</span></p>
                {s.recordType && <ProvenanceBadge incident={{ procedencia: s.recordType === 'oficial' ? 'oficial' : s.recordType, eventDate: incident.eventDate }} small />}
              </div>
              <p style={{ color: C.ink }}>{s.title}</p>
              <p style={{ color: C.muted }}>
                Fecha del hecho: {dt(s.date)} · Publicación de la fuente: {dt(s.publishedAt)} · Última consulta exitosa: {dt(s.lastSuccessAt ?? s.retrievedAt)}
              </p>
              <a href={s.url} target="_blank" rel="noopener noreferrer" className="font-medium hover:underline" style={{ color: C.green }}>Abrir el original →</a>
            </div>
          ))}
        </div>
      )}

      {x && (
        <div className="space-y-3" data-field="reporte">
          <p style={{ color: C.muted }}>
            <span className="font-semibold" style={{ color: C.ink }}>{x.reportLabel}</span>
            {x.vigencia ? <> · vigencia {x.vigencia}</> : <> · hecho {dt(x.eventLocal)} (hora de Lima)</>}
          </p>
          {x.provinceBySource.length > 0 && (
            <div data-field="provincia">
              <p className="font-semibold mb-1" style={{ color: C.ink }}>Provincia, según cada fuente (no se unifica)</p>
              <ul className="list-disc pl-5 space-y-0.5" style={{ color: C.muted }}>
                {x.provinceBySource.map((p, i) => <li key={i}><strong style={{ color: C.ink }}>{p.source}:</strong> {p.province} <span>({p.where})</span></li>)}
              </ul>
            </div>
          )}
          <List title="Daños informados" items={x.damages} field="danos" />
          <List title="Cuadros de daños no interpretados" items={x.damagesNotes} field="danos-sin-interpretar" />
          <List title="Lo que dice el reporte" items={x.context} field="contexto-reporte" />
          {x.sinpad && <p data-field="sinpad" style={{ color: C.muted }}>{x.sinpad}</p>}
          <List title="Lugares nombrados (sin coordenadas)" items={x.places} field="lugares" />
          {x.closure && (
            <p data-field="cierre" className="rounded-lg px-3 py-2" style={{ background: '#F0FDF4', color: C.ink }}>
              <strong>Cierre del reporte.</strong> {x.closure}
              <span className="block mt-1" style={{ color: C.muted }}>Un reporte cerrado no demuestra que el peligro terminó ni que toda vía es transitable.</span>
            </p>
          )}
          {x.discrepancies && x.discrepancies.length > 0 && (
            <div data-field="discrepancias" className="rounded-lg px-3 py-2 border" style={{ background: '#FFFBEB', borderColor: '#FDE68A' }}>
              <p className="font-semibold mb-1" style={{ color: '#92400E' }}>Discrepancias registradas, sin resolver</p>
              <ul className="list-disc pl-5 space-y-0.5" style={{ color: C.ink }}>{x.discrepancies.map((d, i) => <li key={i}>{d}</li>)}</ul>
            </div>
          )}
          {x.decree && <p style={{ color: C.muted }} data-field="decreto">Contexto: el distrito fue {x.decree}</p>}
          {x.press && x.press.length > 0 && (
            <div data-field="prensa" className="rounded-lg px-3 py-2 border" style={{ background: '#FFF7ED', borderColor: '#FED7AA' }}>
              <p className="font-semibold mb-1" style={{ color: '#9A3412' }}>Prensa · no es una fuente oficial</p>
              <ul className="space-y-2">
                {x.press.map((p, i) => (
                  <li key={i}>
                    <p style={{ color: C.ink }}><strong>{p.medio}</strong> · publicado {p.publishedAt.length > 10 ? dt(p.publishedAt) : p.publishedAt}</p>
                    <ul className="list-disc pl-5" style={{ color: C.muted }}>{p.hechos.map((h, k) => <li key={k}>{h}</li>)}</ul>
                    <p style={{ color: C.muted }}>Capturado {dt(p.capturedAt)} · <span className="font-mono" title={p.sha256}>SHA-256 {short(p.sha256)}</span> · <a href={p.url} target="_blank" rel="noopener noreferrer" className="font-medium hover:underline" style={{ color: C.green }}>Abrir la nota →</a></p>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {x.originals.length > 0 && (
            <div data-field="originales">
              <p className="font-semibold mb-1" style={{ color: C.ink }}>Originales conservados</p>
              <ul className="space-y-2">
                {x.originals.map((o, i) => (
                  <li key={i} className="rounded-lg border p-2" style={{ borderColor: C.border }}>
                    <p style={{ color: C.ink }} className="font-medium">{o.label}</p>
                    <p style={{ color: C.muted }}>Capturado: {dt(o.capturedAt)}{o.bytes ? ` · ${o.bytes.toLocaleString('es-PE')} bytes` : ''}</p>
                    {o.sha256 && <p style={{ color: C.muted }} className="font-mono break-all" title={o.sha256}>SHA-256 {short(o.sha256)}</p>}
                    <p className="flex flex-wrap gap-3 mt-1">
                      <a href={o.url} target="_blank" rel="noopener noreferrer" className="font-medium hover:underline" style={{ color: C.green }}>Abrir en la fuente →</a>
                      {o.copy && <a href={o.copy} target="_blank" rel="noopener noreferrer" className="font-medium hover:underline" style={{ color: C.green }}>Copia conservada →</a>}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {x.note && <p style={{ color: C.muted }}>{x.note}</p>}
        </div>
      )}

      {incident.correlation?.reasons && incident.correlation.reasons.length > 0 && (
        <div data-field="correlacion">
          <p className="font-semibold mb-1" style={{ color: C.ink }}>Por qué se asociaron los registros</p>
          {incident.correlation.rule && <p className="mb-1" style={{ color: C.muted }}>Regla: {incident.correlation.rule}</p>}
          <ul className="list-disc pl-5 space-y-0.5" style={{ color: C.muted }}>{incident.correlation.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
        </div>
      )}

      {links.length > 0 && (
        <div className="rounded-xl border p-3" style={{ borderColor: '#FDE68A', background: '#FFFBEB' }} data-field="contexto-preventivo">
          <p className="font-semibold mb-1" style={{ color: '#92400E' }}>Contexto preventivo · no es un evento ocurrido</p>
          <ul className="space-y-1">
            {links.map((l, i) => (
              <li key={i}><a href={l.url} target="_blank" rel="noopener noreferrer" className="font-medium hover:underline" style={{ color: C.green }}>{l.institution}: {l.title} →</a></li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
