/** Identificador para algo que se crea en la app: una clase, una evaluación o una falta. */
export const idNuevo = (): string => `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
