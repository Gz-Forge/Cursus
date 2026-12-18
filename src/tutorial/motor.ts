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

export interface Guardado {
  /** Ya se mostró la primera ventana (o se usó el tutorial). */
  ofrecido: boolean;
  /** Ids de las lecciones terminadas. */
  hechas: string[];
  /** Lección y paso a medio hacer, por id para que aguante cambios de orden entre versiones. */
  pendiente: { leccion: string; paso: string } | null;
  /** Perfil desde el que se empezó. */
  origen: string | null;
}

export const GUARDADO_VACIO: Guardado = { ofrecido: false, hechas: [], pendiente: null, origen: null };

export function leerGuardado(raw: string | null): Guardado {
  if (!raw) return GUARDADO_VACIO;
  try {
    const g = JSON.parse(raw);
    const p = g?.pendiente;
    return {
      ofrecido: g?.ofrecido === true,
      hechas: Array.isArray(g?.hechas) ? g.hechas.filter((x: unknown) => typeof x === 'string') : [],
      pendiente: typeof p?.leccion === 'string' && typeof p?.paso === 'string' ? { leccion: p.leccion, paso: p.paso } : null,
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
