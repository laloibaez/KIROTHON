import { useSyncExternalStore } from 'react';

export type ThemeOption = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

const STORAGE_KEY = 'trama-theme';
const listeners = new Set<() => void>();

function readStored(): ThemeOption {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (v === 'light' || v === 'dark' || v === 'system') return v;
  } catch { /* storage bloqueado */ }
  return 'system';
}

let current: ThemeOption = readStored();

function systemDark(): boolean {
  try { return window.matchMedia('(prefers-color-scheme: dark)').matches; } catch { return false; }
}

export function resolve(option: ThemeOption): ResolvedTheme {
  return option === 'system' ? (systemDark() ? 'dark' : 'light') : option;
}

function apply() {
  if (resolve(current) === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
  else document.documentElement.removeAttribute('data-theme');
}

function emit() { listeners.forEach(l => l()); }

export function setTheme(next: ThemeOption) {
  current = next;
  try { localStorage.setItem(STORAGE_KEY, next); } catch { /* storage bloqueado */ }
  apply();
  emit();
}

// Seguir el sistema mientras la opción sea "Sistema".
try {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (current === 'system') { apply(); emit(); }
  });
} catch { /* sin matchMedia */ }
apply();

function subscribe(cb: () => void) { listeners.add(cb); return () => { listeners.delete(cb); }; }

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, () => current);
  return { theme, setTheme, resolvedTheme: resolve(theme) };
}
