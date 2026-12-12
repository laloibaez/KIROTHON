import { useState } from 'react';
import AdminLive from './AdminLive';
import AdminAlerts from './AdminAlerts';

/**
 * «Alertas»: dos tareas con nombres distintos.
 *  - En vivo: las alertas que leen las fuentes (sismos, lluvia, COEN…). Se corrigen o se retiran.
 *  - Enviar aviso: título, mensaje, nivel y zonas. Llega en tiempo real a quien tenga esa zona.
 * Con ?alerta=<id> abre directo la alerta en vivo a corregir.
 */
export default function AlertsSection() {
  const focus = new URLSearchParams(window.location.search).get('alerta') ?? undefined;
  const [tab, setTab] = useState<'vivo' | 'aviso'>('vivo');
  const tabs = [['vivo', 'En vivo'], ['aviso', 'Enviar aviso']] as const;
  return (
    <div className="grid gap-4">
      <div role="tablist" aria-label="Alertas" className="flex gap-2 overflow-x-auto no-scrollbar">
        {tabs.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={`px-5 min-h-touch rounded-full text-sm font-semibold border whitespace-nowrap transition-colors duration-fast ${tab === id ? 'bg-primary text-primary-fg border-primary shadow-glow' : 'bg-card text-text border-border hover:border-primary'}`}>{label}</button>
        ))}
      </div>
      {tab === 'vivo' ? <AdminLive focusId={focus} /> : <AdminAlerts />}
    </div>
  );
}
