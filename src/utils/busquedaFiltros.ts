/**
 * Lógica pura de los filtros a la vista del panel Búsqueda (Carrera) y del
 * criterio de "Materias disponibles". Sin dependencias de React.
 */
import type { Mostrar } from './busqueda';
import { todasLasPrevias } from './previas';

export interface FiltrosVista {
  mostrar: Mostrar;
  /** Solo se usa en "Todas". Vacío = todos los estados. */
  estados: string[];
  /** Vacío = todos los tipos de formación. */
  tipos: string[];
}

/** Agrega o quita `x` de la lista (selección múltiple). */
export function alternarEnLista<T>(lista: T[], x: T): T[] {
  return lista.includes(x) ? lista.filter(y => y !== x) : [...lista, x];
}

/**
 * ¿La materia entra en la vista actual?
 * `disponibles` = números de materias habilitadas para cursar (previas y créditos ok).
 */
export function pasaFiltrosVista(
  m: { numero: number; tipoFormacion?: string },
  estado: string,
  f: FiltrosVista,
  disponibles: Set<number>,
  usarEstadoAprobado: boolean,
): boolean {
  if (f.tipos.length > 0 && !(m.tipoFormacion && f.tipos.includes(m.tipoFormacion))) return false;
  switch (f.mostrar) {
    case 'cursando':
      return estado === 'cursando';
    case 'para_cursar':
      if (estado === 'cursando') return false;
      return disponibles.has(m.numero) || (usarEstadoAprobado && estado === 'aprobado');
    case 'para_examen':
      return estado === 'reprobado' || estado === 'aprobado';
    default:
      return f.estados.length === 0 || f.estados.includes(estado);
  }
}

export type RelacionPrevias = 'previa_de' | 'sus_previas';

/**
 * Relación de una materia marcada:
 * - 'previa_de': materias que la tienen como previa.
 * - 'sus_previas': las previas que ella necesita.
 */
export function materiasRelacionadas<T extends { numero: number; previasNecesarias: number[]; previasOpciones?: number[][] }>(
  materias: T[],
  marcada: { numero: number; previasNecesarias: number[]; previasOpciones?: number[][] },
  relacion: RelacionPrevias,
): T[] {
  if (relacion === 'previa_de') return materias.filter(m => todasLasPrevias(m).includes(marcada.numero));
  const ids = new Set(todasLasPrevias(marcada));
  return materias.filter(m => ids.has(m.numero));
}

export interface OpcionesDisponibles {
  porCursar: boolean;
  recursar: boolean;
  aprobado: boolean;
  usarEstadoAprobado: boolean;
}

/** ¿Un estado cuenta como "disponible" según los interruptores del modal? */
export function estadoCuentaComoDisponible(estado: string, o: OpcionesDisponibles): boolean {
  if (estado === 'por_cursar') return o.porCursar;
  if (estado === 'recursar') return o.recursar;
  if (estado === 'aprobado') return o.usarEstadoAprobado && o.aprobado;
  return false;
}

/**
 * Texto del botón de un filtro: sin selección "Estado: Todos"; una opción "Estado: <nombre>";
 * dos o más "Estado: N". `etiqueta` traduce la clave a su nombre visible.
 */
export function textoPillFiltro(prefijo: string, seleccion: string[], etiqueta: (x: string) => string = x => x): string {
  if (seleccion.length === 0) return `${prefijo}: Todos`;
  if (seleccion.length === 1) return `${prefijo}: ${etiqueta(seleccion[0])}`;
  return `${prefijo}: ${seleccion.length}`;
}

/** Cantidad de materias por estado. */
export function contarPorEstado(estados: string[]): Record<string, number> {
  const r: Record<string, number> = {};
  for (const e of estados) r[e] = (r[e] ?? 0) + 1;
  return r;
}

/** Cantidad de materias por tipo de formación (las sin tipo no cuentan). */
export function contarPorTipoFormacion(materias: { tipoFormacion?: string }[]): Record<string, number> {
  const r: Record<string, number> = {};
  for (const m of materias) {
    if (m.tipoFormacion) r[m.tipoFormacion] = (r[m.tipoFormacion] ?? 0) + 1;
  }
  return r;
}
