import { todasLasPrevias } from './previas';
/**
 * Utilidades puras de la pestaña Búsqueda (Carrera).
 * Sin dependencias de React para poder testearlas.
 */

export type ModoBusqueda = 'nombre' | 'es_previa_de' | 'sus_previas';

export interface Parte {
  texto: string;
  coincide: boolean;
}

/** Sin tildes y en minúsculas, para comparar lo que se escribe con lo guardado. */
const simple = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** La materia tiene lo buscado en el nombre (sin distinguir tildes, mayúsculas ni el orden de las palabras) o en el número. */
export function coincideMateria(m: { nombre: string; numero: number }, consulta: string): boolean {
  const q = simple(consulta).trim().replace(/\s+/g, ' ');
  const nombre = simple(m.nombre);
  if (String(m.numero).includes(q) || q.split(' ').every(p => nombre.includes(p))) return true;
  // Como se ve en la lista: "3 · Álgebra".
  const conNumero = /^(\d+)[ ·.-]+(.+)$/.exec(q);
  return !!conNumero && Number(conNumero[1]) === m.numero && conNumero[2].split(' ').every(p => nombre.includes(p));
}

/**
 * Parte `texto` en tramos que coinciden o no con `consulta`
 * (sin distinguir tildes ni mayúsculas). Se usa para resaltar lo buscado.
 * Consulta vacía → un solo tramo sin resaltar.
 */
export function partirCoincidencia(texto: string, consulta: string): Parte[] {
  let q = simple(consulta).trim().replace(/\s+/g, ' ');
  // Con las palabras en otro orden no está la frase: se resalta la más larga.
  if (!simple(texto).includes(q)) q = q.split(' ').sort((a, b) => b.length - a.length)[0];
  if (!q) return [{ texto, coincide: false }];
  // Al simplificar puede cambiar el largo: se anota de qué letra del original sale cada una.
  let bajo = '';
  const origen: number[] = [];
  for (let k = 0; k < texto.length; k++) {
    const c = simple(texto[k]);
    for (let j = 0; j < c.length; j++) origen.push(k);
    bajo += c;
  }
  origen.push(texto.length);
  const partes: Parte[] = [];
  let desde = 0;
  let i = bajo.indexOf(q);
  while (i !== -1) {
    const ini = origen[i];
    const fin = Math.max(origen[i + q.length], origen[i + q.length - 1] + 1);
    if (ini > desde) partes.push({ texto: texto.slice(desde, ini), coincide: false });
    partes.push({ texto: texto.slice(Math.max(ini, desde), fin), coincide: true });
    desde = fin;
    i = bajo.indexOf(q, i + q.length);
  }
  if (desde < texto.length) partes.push({ texto: texto.slice(desde), coincide: false });
  return partes;
}

/**
 * Placeholder del buscador según el modo, con un ejemplo tomado
 * de la carrera del usuario cuando hay materias.
 */
export function placeholderBusqueda(
  modo: ModoBusqueda,
  materias: { nombre: string; numero: number; previasNecesarias: number[]; previasOpciones?: number[][] }[],
): string {
  if (modo === 'nombre') return 'Buscar por nombre o número...';
  if (modo === 'es_previa_de') {
    // Ejemplo: una materia que sea previa de otra
    const usadas = new Set(materias.flatMap(m => todasLasPrevias(m)));
    const ej = materias.find(m => usadas.has(m.numero))?.nombre ?? 'Cálculo I';
    return `¿Qué materias habilita ${ej}?`;
  }
  // sus_previas: ejemplo de una materia que tenga previas
  const ej = materias.find(m => todasLasPrevias(m).length > 0)?.nombre ?? 'Ecuaciones';
  return `¿Qué necesita ${ej}?`;
}

export type Mostrar = 'todas' | 'cursando' | 'para_cursar' | 'para_examen';

export interface FiltrosBusqueda {
  modo: ModoBusqueda;
  mostrar: Mostrar;
  estado: string | null;
  tipo: string | null;
  /** Hay texto en el buscador: en ese caso solo aplica "Buscar en". */
  hayTexto: boolean;
}

/** Qué filtros están aplicándose ahora mismo (los que se muestran como chips con ✕). */
export function filtrosAplicados(f: FiltrosBusqueda): ('modo' | 'mostrar' | 'estado' | 'tipo')[] {
  const r: ('modo' | 'mostrar' | 'estado' | 'tipo')[] = [];
  if (f.modo !== 'nombre') r.push('modo');
  if (f.hayTexto) return r;
  if (f.mostrar !== 'todas') r.push('mostrar');
  // Estado y tipo solo aplican a "Todas"
  if (f.mostrar === 'todas' && f.estado !== null) r.push('estado');
  if (f.mostrar === 'todas' && f.tipo !== null) r.push('tipo');
  return r;
}

/** Cantidad de filtros activos (para el chip "Filtros · N"). */
export function contarFiltrosActivos(f: FiltrosBusqueda): number {
  return filtrosAplicados(f).length;
}
