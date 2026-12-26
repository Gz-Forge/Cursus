/** Controles comunes al leer archivos y datos guardados. */

/** Tamaño máximo de un archivo de texto que se abre desde la app. */
export const MAX_ARCHIVO = 5 * 1024 * 1024; // 5 MB

export const esObjeto = (v: unknown): v is Record<string, any> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
