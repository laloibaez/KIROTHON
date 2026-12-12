import { ReactNode } from 'react';
import { Clock, Info, MapPin, ShieldAlert, TriangleAlert } from 'lucide-react';
import { Badge } from './Badge';
import { formatDateTime, timeAgo } from '../lib/priority';

export type CardLevel = 'high' | 'amber' | 'neutral';
const LEVEL: Record<CardLevel, { label: string; tone: string; stripe: string; Icon: typeof Info }> = {
  high: { label: 'Riesgo alto', tone: 'bg-high-bg text-high-fg', stripe: 'border-t-high', Icon: ShieldAlert },
  amber: { label: 'Riesgo medio', tone: 'bg-amber-bg text-amber-fg', stripe: 'border-t-amber', Icon: TriangleAlert },
  neutral: { label: 'Informativo', tone: 'bg-neutral-bg text-neutral-fg', stripe: 'border-t-neutral', Icon: Info },
};

interface Props {
  level: CardLevel;
  title: string;
  zone?: string | null;
  date?: string | null;
  description?: string | null;
  imageUrl?: string | null;
  /** Etiqueta de origen: «Autoridades», «IGP», «Vecinos»… */
  source?: string;
  /** Texto del nivel si no es el estándar (por ejemplo «Emergencia»). */
  levelLabel?: string;
  onClick?: () => void;
  isNew?: boolean;
  footer?: ReactNode;
}

/** Alerta en tarjeta: nivel (color + ícono + texto), título, zona, fecha, descripción corta e imagen si hay. */
export function AlertCard({ level, title, zone, date, description, imageUrl, source, levelLabel, onClick, isNew, footer }: Props) {
  const L = LEVEL[level];
  const body = (
    <>
      {imageUrl && (
        <img src={imageUrl} alt={`Imagen de la alerta: ${title}`} loading="lazy" className="w-full aspect-video object-cover bg-bg" />
      )}
      <div className="p-4 grid gap-2 content-start flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold leading-none ${L.tone}`}>
            <L.Icon size={14} aria-hidden="true" />{levelLabel ?? L.label}
          </span>
          {isNew && <Badge variant="primary">Nueva</Badge>}
          {source && <span className="text-xs text-text-soft">{source}</span>}
        </div>
        <h3 className="text-base font-semibold text-text leading-snug">{title}</h3>
        {description && <p className="text-sm text-text-soft line-clamp-3">{description}</p>}
        <div className="mt-auto pt-1 grid gap-1 text-xs text-text-soft">
          {zone && <p className="flex items-center gap-1.5"><MapPin size={13} className="shrink-0" aria-hidden="true" /><span className="truncate">{zone}</span></p>}
          {date && <p className="flex items-center gap-1.5"><Clock size={13} className="shrink-0" aria-hidden="true" /><time dateTime={date} title={formatDateTime(date)}>{timeAgo(date)} · {formatDateTime(date)}</time></p>}
        </div>
        {footer}
      </div>
    </>
  );
  const cls = `flex flex-col overflow-hidden rounded-card border border-border border-t-4 ${L.stripe} bg-card shadow-card text-left w-full h-full transition-[box-shadow,transform] duration-base`;
  return onClick
    ? <button type="button" onClick={onClick} className={`${cls} hover:shadow-card-hover hover:-translate-y-0.5`}>{body}</button>
    : <article className={cls}>{body}</article>;
}

/** Rejilla responsive: 1 columna en celular, 2 en tablet, 3 en PC. */
export function AlertGrid({ children, label }: { children: ReactNode; label: string }) {
  return <div role="list" aria-label={label} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">{children}</div>;
}
