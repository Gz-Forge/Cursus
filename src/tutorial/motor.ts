import { LECCIONES, LeccionTutorial, PasoTutorial } from './tipos';

/** Dónde va el tutorial. Funciones puras. */
export interface Lugar { leccion: number; paso: number }

export function pasoEn(l: Lugar, lecciones: LeccionTutorial[] = LECCIONES): PasoTutorial | null {
  return lecciones[l.leccion]?.pasos[l.paso] ?? null;
}

/** El paso que sigue, o null si se terminó la lección. */
export function siguiente(l: Lugar, lecciones: LeccionTutorial[] = LECCIONES): Lugar | null {
  return l.paso + 1 < (lecciones[l.leccion]?.pasos.length ?? 0) ? { ...l, paso: l.paso + 1 } : null;
}

export function anterior(l: Lugar): Lugar {
  return { ...l, paso: Math.max(0, l.paso - 1) };
}

export const ultimaBasica = (lecciones: LeccionTutorial[] = LECCIONES): number =>
  lecciones.reduce((u, l, i) => (l.opcional ? u : i), 0);

/** Temas marcados al abrir la lista: los básicos que faltan. */
export const temasPorDefecto = (hechas: string[], lecciones: LeccionTutorial[] = LECCIONES): string[] =>
  lecciones.filter(l => !l.opcional && !hechas.includes(l.id)).map(l => l.id);

/** "6 temas, 33 pasos". */
export function resumenTemas(ids: string[], lecciones: LeccionTutorial[] = LECCIONES): string {
  const temas = lecciones.filter(l => ids.includes(l.id));
  const pasos = temas.reduce((n, l) => n + l.pasos.length, 0);
  return `${temas.length} ${temas.length === 1 ? 'tema' : 'temas'}, ${pasos} ${pasos === 1 ? 'paso' : 'pasos'}`;
}

/**
 * Qué sigue al terminar una lección: la próxima de las elegidas, o null si era la última.
 * Sin lista elegida (se abrió suelta desde Ajustes) sigue la de abajo.
 */
export function trasLeccion(indice: number, elegidas: string[], lecciones: LeccionTutorial[] = LECCIONES): { sigue: number | null; elegidas: string[] } {
  const resto = lecciones.filter(l => elegidas.includes(l.id) && l.id !== lecciones[indice]?.id).map(l => l.id);
  if (resto.length > 0) return { sigue: lecciones.findIndex(l => l.id === resto[0]), elegidas: resto };
  return { sigue: elegidas.length === 0 && indice + 1 < lecciones.length ? indice + 1 : null, elegidas: [] };
}

export interface Guardado {
  /** Ya se mostró la primera ventana (o se usó el tutorial). */
  ofrecido: boolean;
  /** Ids de las lecciones terminadas. */
  hechas: string[];
  /** Lección y paso a medio hacer, por id para que aguante cambios de orden entre versiones. */
  pendiente: { leccion: string; paso: string } | null;
  /** Temas elegidos en la lista que faltan terminar, con el que está en curso. Vacío = lección suelta. */
  elegidas: string[];
  /** Perfil desde el que se empezó. */
  origen: string | null;
}

export const GUARDADO_VACIO: Guardado = { ofrecido: false, hechas: [], pendiente: null, elegidas: [], origen: null };

export function leerGuardado(raw: string | null): Guardado {
  if (!raw) return GUARDADO_VACIO;
  try {
    const g = JSON.parse(raw);
    const p = g?.pendiente;
    const textos = (x: unknown) => (Array.isArray(x) ? x.filter((t): t is string => typeof t === 'string') : []);
    return {
      ofrecido: g?.ofrecido === true,
      hechas: textos(g?.hechas),
      pendiente: typeof p?.leccion === 'string' && typeof p?.paso === 'string' ? { leccion: p.leccion, paso: p.paso } : null,
      elegidas: textos(g?.elegidas),
      origen: typeof g?.origen === 'string' ? g.origen : null,
    };
  } catch {
    return GUARDADO_VACIO;
  }
}

export function aLugar(p: Guardado['pendiente'], lecciones: LeccionTutorial[] = LECCIONES): Lugar | null {
  if (!p) return null;
  const leccion = lecciones.findIndex(l => l.id === p.leccion);
  if (leccion < 0) return null;
  return { leccion, paso: Math.max(0, lecciones[leccion].pasos.findIndex(x => x.id === p.paso)) };
}

export function aPendiente(l: Lugar, lecciones: LeccionTutorial[] = LECCIONES): Guardado['pendiente'] {
  const paso = pasoEn(l, lecciones);
  return paso ? { leccion: lecciones[l.leccion].id, paso: paso.id } : null;
}

/** Ajustes que se pueden llevar del tutorial a la carrera propia: solo los que se cambiaron. */
const LLEVABLES = [
  'notaMaxima', 'umbralExoneracion', 'umbralAprobacion', 'umbralPorExamen', 'umbralExamenExoneracion', 'usarEstadoAprobado',
  'tema', 'temaPersonalizado', 'temasGuardados', 'temaGuardadoActivoId',
] as const;

export function ajustesElegidos<C extends Partial<Record<(typeof LLEVABLES)[number], unknown>>>(inicial: C, actual: C): Partial<C> {
  const out: Partial<C> = {};
  for (const k of LLEVABLES) {
    if (JSON.stringify(inicial[k]) !== JSON.stringify(actual[k])) (out as any)[k] = actual[k];
  }
  return out;
}
