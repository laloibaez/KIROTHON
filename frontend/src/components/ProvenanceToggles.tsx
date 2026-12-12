import { setToggle, useProvenanceToggles } from '../data/provenance';

/** Interruptores para mostrar lo que está oculto por defecto: demostración e históricos. */
export default function ProvenanceToggles() {
  const t = useProvenanceToggles();
  const box = 'inline-flex items-center gap-1.5 text-[11px] font-medium cursor-pointer select-none';
  return (
    <div className="flex items-center gap-3 text-[11px]" role="group" aria-label="Qué procedencias mostrar" style={{ color: '#5A7384' }}>
      <label className={box}>
        <input type="checkbox" checked={t.historico} onChange={(e) => setToggle('historico', e.target.checked)} aria-label="Mostrar registros históricos" />
        Históricos
      </label>
      <label className={box}>
        <input type="checkbox" checked={t.demo} onChange={(e) => setToggle('demo', e.target.checked)} aria-label="Mostrar datos de demostración" />
        Demostración
      </label>
    </div>
  );
}
