/**
 * Funciones puras de los formularios de materia (versión 1.5.0).
 */
import { normalizarTipo } from './importExport';
import { asignadoGrupo } from './calculos';
import { unirConY } from './texto';
import type { BloqueHorario, Evaluacion, Materia } from '../types';

type BloqueEscrito = Pick<BloqueHorario, 'fecha' | 'horaInicio' | 'horaFin' | 'tipo'> & { salon?: string; descripcion?: string };

/** El formulario de una clase tiene algo escrito que todavía no se agregó ni se guardó. Sin `original`, es una clase nueva. */
export function bloqueSinGuardar(b: BloqueEscrito, original?: BloqueEscrito): boolean {
  const o: BloqueEscrito = original ?? { fecha: '', horaInicio: 480, horaFin: 600, tipo: 'teorica' };
  return b.fecha !== o.fecha || b.horaInicio !== o.horaInicio || b.horaFin !== o.horaFin || b.tipo !== o.tipo
    || (b.salon ?? '').trim() !== (o.salon ?? '').trim() || (b.descripcion ?? '').trim() !== (o.descripcion ?? '').trim();
}

export type NivelContador = 'normal' | 'cerca' | 'lleno';

/**
 * Punto 60: en qué tramo está un contador de caracteres.
 * "cerca" desde el 80 % del máximo (80/100), "lleno" al llegar al máximo.
 */
export function nivelContador(largo: number, maximo: number): NivelContador {
  if (maximo <= 0) return 'normal';
  if (largo >= maximo) return 'lleno';
  if (largo >= Math.ceil(maximo * 0.8)) return 'cerca';
  return 'normal';
}

/**
 * Punto 22: chips de tipo de formación. Son los de la configuración y, si la
 * materia tiene uno que no está en la lista (por ejemplo, de un archivo
 * importado), ese también, al final, para poder verlo y quitarlo.
 */
export function opcionesTipoFormacion(tipos: string[], actual: string | undefined): string[] {
  if (!actual || tipos.some(t => normalizarTipo(t) === normalizarTipo(actual))) return tipos;
  return [...tipos, actual];
}

/**
 * Punto 22: valida un tipo nuevo escrito a mano. Devuelve el tipo existente
 * si ya está (sin distinguir mayúsculas ni tildes) para no duplicarlo.
 */
export function resolverTipoNuevo(texto: string, tipos: string[]): { tipo: string; esNuevo: boolean } | null {
  const t = texto.trim();
  if (!t) return null;
  const existente = tipos.find(x => normalizarTipo(x) === normalizarTipo(t));
  return existente ? { tipo: existente, esNuevo: false } : { tipo: t, esNuevo: true };
}

const mismo = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Las dos versiones de una materia tienen los mismos datos. */
export function mismaMateria(a: Materia, b: Materia): boolean {
  return ([...new Set([...Object.keys(a), ...Object.keys(b)])] as (keyof Materia)[]).every(k => mismo(a[k], b[k]));
}

type ConId = { id: string };
/** La lista si todos sus elementos tienen id (vacía si no hay); null si no es una lista así. */
const conIds = (v: unknown): ConId[] | null =>
  (v === undefined ? [] : Array.isArray(v) && v.every(x => typeof x?.id === 'string') ? v : null);

/** De cada elemento manda la versión que cambió (la de acá si cambiaron las dos); lo borrado o agregado en cualquier lado, también. */
function unirListas(base: ConId[], editada: ConId[], guardada: ConId[]): ConId[] {
  const de = (l: ConId[], id: string) => l.find(x => x.id === id);
  const juntas = editada.flatMap(x => {
    const antes = de(base, x.id);
    if (!antes || !mismo(antes, x)) return [x];
    return de(guardada, x.id) ?? [];
  });
  return [...juntas, ...guardada.filter(x => !de(base, x.id) && !de(juntas, x.id))];
}

/**
 * Junta lo que se está editando con una versión guardada desde otro lado (otra pestaña): de cada dato, manda lo
 * que se cambió acá respecto de `base`; el resto se toma de `guardada`. Misma referencia si no cambia nada.
 */
export function unirCambios(base: Materia, editada: Materia, guardada: Materia): Materia {
  const cambios: Record<string, unknown> = {};
  for (const k of new Set([...Object.keys(base), ...Object.keys(editada), ...Object.keys(guardada)]) as Set<keyof Materia>) {
    if (mismo(editada[k], guardada[k]) || mismo(base[k], guardada[k])) continue;
    if (mismo(base[k], editada[k])) { cambios[k] = guardada[k]; continue; }
    // Se tocó en los dos lados: las evaluaciones, clases y faltas se juntan de a una.
    const listas = [base[k], editada[k], guardada[k]].map(conIds);
    if (listas.some(l => l === null)) continue;
    const juntas = unirListas(listas[0]!, listas[1]!, listas[2]!);
    if (!mismo(juntas, editada[k])) cambios[k] = juntas;
  }
  return Object.keys(cambios).length > 0 ? { ...editada, ...cambios } : editada;
}

/** Punto 31: cuántas materias usan cada tipo de formación. Las claves van normalizadas (ver `normalizarTipo`). */
export function contarMateriasPorTipo(materias: { tipoFormacion?: string }[]): Record<string, number> {
  // Sin prototipo: un tipo llamado "Constructor" ya existía en un objeto común.
  const r: Record<string, number> = Object.create(null);
  for (const m of materias) {
    const t = normalizarTipo(m.tipoFormacion ?? '');
    if (t) r[t] = (r[t] ?? 0) + 1;
  }
  return r;
}

/**
 * Tipos que usan las materias y no están en la lista. Orden de primera aparición;
 * ignora vacíos y no repite (sin distinguir mayúsculas, tildes ni espacios).
 */
export function tiposFaltantesDeMaterias(materias: Pick<Materia, 'tipoFormacion' | 'creditosPorTipo'>[], tipos: string[]): string[] {
  const vistos = new Set(tipos.map(normalizarTipo));
  const faltantes: string[] = [];
  const usados = materias.flatMap(m => [m.tipoFormacion, ...(m.creditosPorTipo ?? []).flatMap(x => x.tipos)]);
  for (const usado of usados) {
    const t = typeof usado === 'string' ? usado.trim() : '';
    if (!t) continue;
    const norm = normalizarTipo(t);
    if (vistos.has(norm)) continue;
    vistos.add(norm);
    faltantes.push(t);
  }
  return faltantes;
}

const PREFIJO_GRUPO = '% del grupo "';

/** Faltante que representa un grupo cuyas pruebas suman más que su %: `% del grupo "Prácticos"`. */
export const esFaltanteGrupo = (f: string): boolean => f.startsWith(PREFIJO_GRUPO);

/** Nombres de los grupos (reparto individual) cuyas pruebas suman más que el % del grupo. */
export function gruposQueExceden(evaluaciones: Evaluacion[]): string[] {
  return (evaluaciones ?? [])
    .filter(ev => ev.tipo === 'grupo' && asignadoGrupo(ev).excede)
    .map(ev => ev.nombre);
}

/** Un faltante por cada grupo que se pasa de su %: `% del grupo "Prácticos"`. */
export function faltantesGrupos(evaluaciones: Evaluacion[]): string[] {
  return gruposQueExceden(evaluaciones).map(n => n.trim() || 'sin nombre').map(n => `${PREFIJO_GRUPO}${n}"`);
}

/**
 * Punto 79: título de la ventana al salir con campos obligatorios vacíos.
 * ["Semestre"] → "Falta el semestre"; ["Nombre", "Semestre"] → "Faltan el nombre y el semestre".
 * Con grupos que se pasan de su %: '% del grupo "Prácticos"' → "Revisá el % del grupo Prácticos".
 */
export function tituloFaltantes(faltantes: string[]): string {
  const grupos = faltantes.filter(esFaltanteGrupo).map(f => f.slice(PREFIJO_GRUPO.length, -1));
  const campos = faltantes.filter(f => !esFaltanteGrupo(f));
  const partes = campos.map(f => `el ${f.toLowerCase()}`);
  let titulo = '';
  if (partes.length === 1) titulo = `Falta ${partes[0]}`;
  else if (partes.length > 1) titulo = `Faltan ${unirConY(partes)}`;
  if (grupos.length === 0) return titulo;
  const rev = grupos.length === 1
    ? `el % del grupo ${grupos[0]}`
    : `el % de los grupos ${unirConY(grupos)}`;
  return titulo ? `${titulo}. Revisá ${rev}` : `Revisá ${rev}`;
}

/** Campos que se comparan con el formulario recién abierto, porque pueden venir ya completados. */
const CAMPOS_SUELTOS = [
  'semestre', 'creditosQueDA', 'creditosNecesarios', 'oportunidadesExamen', 'tipoFormacion', 'cursando',
  'usarNotaManual', 'notaManual', 'esNotaExamen',
  'faltasMaxTeorica', 'faltasMaxPractica', 'asistenciaMinTeorica', 'asistenciaMinPractica',
] as const;

/**
 * Qué hacer al salir de Crear materia sin tocar "Crear materia":
 * nada si no se cargó nada, avisar lo que falta, o preguntar si se guarda cuando ya está completa.
 */
export function salidaDeCrear(form: Materia, faltantes: string[], inicial?: Materia): 'salir' | 'faltan' | 'preguntar' {
  const tocada = !!form.nombre.trim() || (form.bloques ?? []).length > 0 || form.evaluaciones.length > 0
    || form.previasNecesarias.length > 0 || (form.previasOpciones ?? []).length > 0 || (form.creditosPorTipo ?? []).length > 0
    || (form.faltas ?? []).length > 0
    || (inicial !== undefined && CAMPOS_SUELTOS.some(k => (form[k] ?? null) !== (inicial[k] ?? null)));
  if (!tocada) return 'salir';
  return faltantes.length > 0 ? 'faltan' : 'preguntar';
}
