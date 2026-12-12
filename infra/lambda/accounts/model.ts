/** Modelo y puertos de cuentas (perfil), alertas de la administración y usuarios registrados. */

/** Mismos niveles que las alertas en vivo: alto (rojo), medio (ámbar), informativo (gris). */
export type Level = 'high' | 'amber' | 'neutral';
export const LEVELS: Level[] = ['high', 'amber', 'neutral'];

export interface Profile {
  userId: string;            // sub de Cognito
  email: string;
  displayName?: string;
  /** Código de zona: departamento (2), provincia (4) o distrito (6 dígitos). */
  zoneUbigeo?: string;
  photoKey?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AlertRecord {
  alertId: string;
  title: string;
  message: string;
  level: Level;
  /** Códigos de zona destino; «00» = todo el Perú. */
  zones: string[];
  imageKey?: string;
  createdAt: string;
  createdBy: string;         // sub del administrador (no se publica)
}

export interface IdentityUser { userId: string; username: string; email: string; createdAt: string; status: string; enabled: boolean }

export interface ProfilesRepo {
  get(userId: string): Promise<Profile | undefined>;
  put(p: Profile): Promise<void>;
  delete(userId: string): Promise<void>;
  batchGet(userIds: string[]): Promise<Profile[]>;
}
export interface AlertsRepo {
  put(a: AlertRecord): Promise<void>;
  get(id: string): Promise<AlertRecord | undefined>;
  list(): Promise<AlertRecord[]>;
  delete(id: string): Promise<void>;
}
export interface FileStore {
  head(key: string): Promise<{ size: number; contentType: string } | undefined>;
  readStart(key: string, bytes: number): Promise<Uint8Array>;
  presignPut(key: string, contentType: string): Promise<string>;
  presignGet(key: string, seconds?: number): Promise<string>;
  remove(key: string): Promise<void>;
  removePrefix(prefix: string): Promise<number>;
}
export interface Identity {
  email(username: string): Promise<string>;
  deleteUser(username: string): Promise<void>;
  listUsers(): Promise<IdentityUser[]>;
  /** Nombres de usuario del grupo (para mostrar el rol). */
  membersOf(group: string): Promise<Set<string>>;
}
export type Role = 'admin' | 'autoridad' | 'ciudadano';
/** Quita los datos de la persona de lo que se conserva (reportes, solicitudes) y cierra sus conexiones. */
export interface Anonymizer {
  reports(userId: string): Promise<number>;
  requests(userId: string): Promise<number>;
  connections(userId: string): Promise<number>;
}
export interface AccountDeps {
  profiles: ProfilesRepo;
  alerts: AlertsRepo;
  files: FileStore;
  identity: Identity;
  anonymizer: Anonymizer;
  now: () => Date;
  newId: () => string;
}
export interface Result { status: number; body: unknown }

export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
export const ALERT_IMAGE_MAX_BYTES = 3 * 1024 * 1024;
export const CONFIRM_WORD = 'CONFIRMAR';
