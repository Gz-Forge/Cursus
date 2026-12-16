/** Ajustes de las copias. Son del dispositivo, no de un perfil: por eso no van en Config. */
import { storage } from './storage';

const KEY = '@tabla_cursos_copias_ajustes';

export interface AjustesCopias {
  /** Cada cuántos días. 0 = desactivadas. */
  frecuenciaDias: number;
  conservar: number;
  carpeta: { uri: string; nombre: string } | null;
  /** Archivos que creó la app en la carpeta visible, del más nuevo al más viejo. Solo esos se borran. */
  archivosCarpeta: string[];
  errorCarpeta: boolean;
}

export const AJUSTES_COPIAS_DEFAULT: AjustesCopias = {
  frecuenciaDias: 3, conservar: 5, carpeta: null, archivosCarpeta: [], errorCarpeta: false,
};

export const FRECUENCIAS = [
  { dias: 0, texto: 'Desactivadas' },
  { dias: 1, texto: 'Cada día' },
  { dias: 3, texto: 'Cada 3 días' },
  { dias: 7, texto: 'Cada semana' },
  { dias: 14, texto: 'Cada 2 semanas' },
  { dias: 30, texto: 'Cada mes (30 días)' },
];

export function textoFrecuencia(dias: number): string {
  return FRECUENCIAS.find(f => f.dias === dias)?.texto ?? `Cada ${dias} días`;
}

const entero = (v: unknown, min: number, max: number, porDefecto: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : porDefecto;

export function sanitizarAjustes(v: any): AjustesCopias {
  const d = AJUSTES_COPIAS_DEFAULT;
  const c = v?.carpeta;
  return {
    frecuenciaDias: entero(v?.frecuenciaDias, 0, 365, d.frecuenciaDias),
    conservar: entero(v?.conservar, 3, 20, d.conservar),
    carpeta: typeof c?.uri === 'string' && c.uri ? { uri: c.uri, nombre: String(c.nombre ?? c.uri) } : null,
    archivosCarpeta: Array.isArray(v?.archivosCarpeta)
      ? v.archivosCarpeta.filter((x: unknown): x is string => typeof x === 'string') : [],
    errorCarpeta: v?.errorCarpeta === true,
  };
}

export async function leerAjustesCopias(): Promise<AjustesCopias> {
  try {
    const raw = await storage.getItem(KEY);
    return sanitizarAjustes(raw ? JSON.parse(raw) : null);
  } catch {
    return { ...AJUSTES_COPIAS_DEFAULT };
  }
}

export async function guardarAjustesCopias(parcial: Partial<AjustesCopias>): Promise<AjustesCopias> {
  const nuevos = sanitizarAjustes({ ...(await leerAjustesCopias()), ...parcial });
  await storage.setItem(KEY, JSON.stringify(nuevos));
  return nuevos;
}
