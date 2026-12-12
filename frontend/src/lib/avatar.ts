/** Foto de perfil: se guarda SOLO en este dispositivo (localStorage), reducida a 256 px. */
import { useSyncExternalStore } from 'react';

const key = (user: string) => `trama-avatar:${user.toLowerCase()}`;
const subs = new Set<() => void>();
const emit = () => subs.forEach(f => f());

export function getAvatar(user: string): string | null { try { return localStorage.getItem(key(user)); } catch { return null; } }
export function removeAvatar(user: string) { try { localStorage.removeItem(key(user)); } catch { /* storage bloqueado */ } emit(); }
export const useAvatar = (user: string | undefined): string | null =>
  useSyncExternalStore(cb => { subs.add(cb); return () => { subs.delete(cb); }; }, () => (user ? getAvatar(user) : null), () => null);

/** Recorta al centro, reduce a 256×256 y guarda como JPEG. Lanza Error con mensaje listo para mostrar. */
export async function saveAvatar(user: string, file: File): Promise<void> {
  if (!file.type.startsWith('image/')) throw new Error('Elige una imagen (JPG, PNG o WebP).');
  if (file.size > 10 * 1024 * 1024) throw new Error('La imagen es muy pesada (máximo 10 MB).');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('No se pudo leer la imagen.')); i.src = url; });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const c = document.createElement('canvas'); c.width = 256; c.height = 256;
    const ctx = c.getContext('2d');
    if (!ctx) throw new Error('Tu navegador no puede procesar la imagen.');
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, 256, 256);
    const data = c.toDataURL('image/jpeg', 0.85);
    try { localStorage.setItem(key(user), data); } catch { throw new Error('No se pudo guardar la foto en este dispositivo.'); }
    emit();
  } finally { URL.revokeObjectURL(url); }
}
