/**
 * Secciones del panel único y quién entra a cada una.
 * Es solo para mostrar u ocultar: el servidor valida el grupo en cada ruta (403 si no corresponde).
 *  - trama-autoridad: reportes, estadísticas, historial y puntos de ayuda.
 *  - trama-admin: todo.
 */
import { ClipboardList, Layers, Megaphone, Users, BarChart3, History, LifeBuoy, type LucideIcon } from 'lucide-react';
import { Role, isAdminRole, isStaff } from '../lib/session';

export type SectionId = 'reportes' | 'incidentes' | 'alertas' | 'usuarios' | 'estadisticas' | 'historial' | 'puntos';
export interface Section { id: SectionId; label: string; title: string; sub: string; href: string; Icon: LucideIcon; need: 'staff' | 'admin' }

export const SECTIONS: Section[] = [
  { id: 'reportes', label: 'Reportes', title: 'Reportes', sub: 'Ver, crear, editar y descartar reportes de la gente y del personal.', href: '/autoridades', Icon: ClipboardList, need: 'staff' },
  { id: 'incidentes', label: 'Incidentes oficiales', title: 'Incidentes oficiales', sub: 'Editar título y estado, retirar y restaurar. Los cambios quedan en el historial.', href: '/autoridades/incidentes', Icon: Layers, need: 'admin' },
  { id: 'alertas', label: 'Alertas', title: 'Alertas', sub: 'Corregir o retirar alertas en vivo y enviar avisos por zona.', href: '/autoridades/alertas', Icon: Megaphone, need: 'admin' },
  { id: 'usuarios', label: 'Usuarios registrados', title: 'Usuarios registrados', sub: 'Total, conteo por rol, lista y filtros.', href: '/autoridades/usuarios', Icon: Users, need: 'admin' },
  { id: 'estadisticas', label: 'Estadísticas', title: 'Estadísticas', sub: 'Reportes por tipo, estado y revisión de fotos.', href: '/autoridades/estadisticas', Icon: BarChart3, need: 'staff' },
  { id: 'historial', label: 'Historial', title: 'Historial', sub: 'Todos los reportes de la temporada, del más reciente al más antiguo.', href: '/autoridades/historial', Icon: History, need: 'staff' },
  { id: 'puntos', label: 'Puntos de ayuda', title: 'Puntos de ayuda', sub: 'Albergues y centros de salud.', href: '/autoridades/puntos', Icon: LifeBuoy, need: 'staff' },
];

export const canSee = (s: Section, role?: Role): boolean => (s.need === 'admin' ? isAdminRole(role) : isStaff(role));
export const sectionFor = (segment: string): Section | undefined => SECTIONS.find(s => s.id === (segment || 'reportes'));
export const ROLE_LABEL: Record<Role, string> = { admin: 'Administración', authority: 'Autoridad', citizen: 'Ciudadano' };
