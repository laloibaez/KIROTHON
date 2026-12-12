/** Errores de dominio con estado HTTP y mensaje en español apto para la interfaz. */
export class HttpError extends Error {
  constructor(public readonly status: number, message: string, public readonly code?: string) {
    super(message);
    this.name = 'HttpError';
  }
}

/** Una escritura condicional no se cumplió (duplicado, versión, estado). */
export class ConflictError extends Error {
  constructor(message = 'conflict') {
    super(message);
    this.name = 'ConflictError';
  }
}

export const isConditionalFailure = (e: unknown): boolean =>
  e instanceof ConflictError ||
  (typeof e === 'object' && e !== null && 'name' in e &&
    (e as { name: string }).name === 'ConditionalCheckFailedException');
