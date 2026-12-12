/**
 * Solo se muestran registros del año en curso (hora de Lima).
 * Los de años anteriores se descartan en el cliente aunque la API los devuelva.
 */
const LIMA = 'America/Lima';

export function yearInLima(d: Date): number {
  return Number(new Intl.DateTimeFormat('en-CA', { timeZone: LIMA, year: 'numeric' }).format(d));
}

export function isCurrentYear(iso?: string | null, now: Date = new Date()): boolean {
  if (!iso) return true; // sin fecha: no se puede afirmar que sea viejo
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return true;
  return yearInLima(d) === yearInLima(now);
}

export function currentSeasonLabel(now: Date = new Date()): string {
  return `Temporada ${yearInLima(now)}`;
}
