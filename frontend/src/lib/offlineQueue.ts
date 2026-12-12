/** Cola de reportes pendientes en IndexedDB (nativo, sin dependencias). */
import type { DeclaredPhotoMeta } from './photoMeta';

export interface PendingReport {
  id: string;
  createdAt: string;
  description: string;
  latitude: number;
  longitude: number;
  reporterLatitude?: number;
  reporterLongitude?: number;
  reporterAccuracy?: number;
  photo?: Blob;
  photoName?: string;
  photoMeta?: DeclaredPhotoMeta;
  attempts: number;
  nextAttemptAt: string | null;
  lastError: string | null;
}

const DB = 'trama-offline';
const STORE = 'pending';
export const QUEUE_EVENT = 'trama:queue-changed';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' }); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => { db.close(); if (mode === 'readwrite') window.dispatchEvent(new Event(QUEUE_EVENT)); };
  });
}

/** Normaliza ítems guardados por versiones anteriores (sin contador de intentos). */
function normalize(p: Partial<PendingReport> & { id: string }): PendingReport {
  return { attempts: 0, nextAttemptAt: null, lastError: null, createdAt: new Date().toISOString(), description: '', latitude: 0, longitude: 0, ...p } as PendingReport;
}

export async function enqueue(item: Omit<PendingReport, 'id' | 'createdAt'>): Promise<PendingReport> {
  const full: PendingReport = { ...item, id: crypto.randomUUID(), createdAt: new Date().toISOString() };
  await run('readwrite', s => s.put(full));
  return full;
}

export const savePending = (p: PendingReport) => run('readwrite', s => s.put(p));
export const listPending = async (): Promise<PendingReport[]> => (await run<PendingReport[]>('readonly', s => s.getAll())).map(normalize);
export const removePending = (id: string) => run('readwrite', s => s.delete(id));
export const countPending = async (): Promise<number> => run<number>('readonly', s => s.count());
