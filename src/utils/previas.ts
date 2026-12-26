/**
 * Punto 6: buscador de previas y estado de cada previa.
 */
import { Materia, EstadoMateria } from '../types';
import { sinRuido } from './decimal';
import { unirConO } from './texto';
import { coincideMateria } from './busqueda';
import { creditosPorTipo, evaluarMinimos, MinimoEvaluado } from './minimosTipo';

export { unirConO };

/** Minúsculas y sin acentos, para comparar lo que escribe el usuario. */
export function sinAcentos(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
}

/**
 * Busca materias para agregar como previa: por número (que empiece con lo escrito)
 * o por nombre (como el buscador de Carrera: las palabras en cualquier orden). Excluye la propia materia y las ya agregadas.
 */
export function buscarPrevias(
  materias: Pick<Materia, 'id' | 'numero' | 'nombre'>[],
  texto: string,
  excluirId: string | undefined,
  yaAgregadas: number[],
  max = 6,
) {
  const q = sinAcentos(texto).replace(/^#\s*/, '').replace(/\s+/g, ' ');
  if (!q) return [];
  const soloNumero = /^\d+$/.test(q);
  return materias
    .filter(m => m.id !== excluirId && !yaAgregadas.includes(m.numero))
    .filter(m => String(m.numero).startsWith(q) || (soloNumero ? sinAcentos(m.nombre).includes(q) : coincideMateria(m, q)))
    .sort((a, b) => {
      // primero las que coinciden por número, después por orden de número
      const na = String(a.numero).startsWith(q) ? 0 : 1;
      const nb = String(b.numero).startsWith(q) ? 0 : 1;
      return na - nb || a.numero - b.numero;
    })
    .slice(0, max);
}

/** Una previa está cumplida si está exonerada, o aprobada cuando la configuración lo permite. */
export function previaCumplida(estado: EstadoMateria, aprobadoHabilitaPrevias: boolean): boolean {
  return estado === 'exonerado' || (aprobadoHabilitaPrevias && estado === 'aprobado');
}

/** Para una previa que se puede cursar a la vez alcanza con estar cursándola (o tener ya el curso). */
export function cumpleALaVez(estado: EstadoMateria): boolean {
  return estado === 'cursando' || estado === 'aprobado' || estado === 'exonerado';
}

/**
 * De las previas elegidas, las que a su vez necesitan esta materia (directo o por otras en el medio):
 * así no se podría cursar ninguna. No cuentan las que se pueden cursar a la vez, ni las opciones de un grupo.
 */
export function previasCruzadas(
  materias: Pick<Materia, 'numero' | 'previasNecesarias' | 'previasSimultaneas'>[],
  numero: number,
  previas: number[],
  simultaneas: number[] = [],
): number[] {
  const porNumero = new Map(materias.map(m => [m.numero, m]));
  const lleva = (desde: number, vistas: Set<number>): boolean => {
    if (vistas.has(desde)) return false;
    vistas.add(desde);
    const m = porNumero.get(desde);
    return (m?.previasNecesarias ?? []).some(p => !(m?.previasSimultaneas ?? []).includes(p) && (p === numero || lleva(p, vistas)));
  };
  return previas.filter(p => p !== numero && !simultaneas.includes(p) && lleva(p, new Set()));
}

type ConPrevias = Pick<Materia, 'previasNecesarias' | 'previasOpciones' | 'previasSimultaneas'>;

/**
 * Un grupo de previas como se lee en pantalla.
 * - Sin `juntas`: alcanza con una de las `sueltas` ("A o B").
 * - Con `juntas`: las dos juntas, o la suelta ("A y B, o C"). Se guarda como dos grupos
 *   que significan lo mismo, (A o C) y (B o C), así el formato de los datos no cambia.
 */
export interface GrupoPrevias<T> { juntas: T[]; sueltas: T[] }

/** Lee los grupos guardados. Dos grupos de a dos que comparten una materia son un "A y B, o C". */
export function leerGrupos<T>(opciones: T[][] = []): GrupoPrevias<T>[] {
  const usados = new Set<number>();
  const out: GrupoPrevias<T>[] = [];
  opciones.forEach((g, i) => {
    if (usados.has(i)) return;
    const j = g.length !== 2 ? -1 : opciones.findIndex((h, k) =>
      k > i && !usados.has(k) && h.length === 2 && h.filter(x => g.includes(x)).length === 1);
    if (j < 0) { out.push({ juntas: [], sueltas: [...g] }); return; }
    usados.add(j);
    const sola = g.find(x => opciones[j].includes(x))!;
    out.push({ juntas: [g.find(x => x !== sola)!, opciones[j].find(x => x !== sola)!], sueltas: [sola] });
  });
  return out;
}

/** Tope de opciones de un grupo "A o B o C…" en el editor. */
export const MAX_OPCIONES_GRUPO = 20;

/** ¿Se le puede sumar otra opción? Los "A y B, o C" ya están completos. */
export function admiteOtraOpcion<T>(g: GrupoPrevias<T>): boolean {
  return g.juntas.length === 0 && g.sueltas.length < MAX_OPCIONES_GRUPO;
}

/** Inverso de `leerGrupos`. */
export function escribirGrupos<T>(grupos: GrupoPrevias<T>[]): T[][] {
  return grupos.flatMap(g => (g.juntas.length > 0 ? g.juntas.map(j => [j, ...g.sueltas]) : [[...g.sueltas]]));
}

/**
 * Ordena las previas de una materia: sin repetidos, y un grupo que quedó con una sola
 * opción pasa a ser previa común. Sin grupos, `previasOpciones` queda en undefined.
 * De `simultaneas` quedan solo las que siguen siendo previas.
 */
export function ordenarPrevias(necesarias: number[], opciones: number[][] = [], simultaneas: number[] = []): {
  previasNecesarias: number[]; previasOpciones: number[][] | undefined; previasSimultaneas: number[] | undefined;
} {
  const comunes = [...necesarias];
  const grupos: number[][] = [];
  const iguales = (a: number[], b: number[]) => a.length === b.length && a.every(n => b.includes(n));
  for (const g of opciones) {
    const unicas = [...new Set(g)];
    if (unicas.length > 1) { if (!grupos.some(x => iguales(x, unicas))) grupos.push(unicas); }
    else if (unicas.length === 1 && !comunes.includes(unicas[0])) comunes.push(unicas[0]);
  }
  const aLaVez = [...new Set(simultaneas)].filter(n => comunes.includes(n) || grupos.some(g => g.includes(n)));
  return {
    previasNecesarias: comunes,
    previasOpciones: grupos.length > 0 ? grupos : undefined,
    previasSimultaneas: aLaVez.length > 0 ? aLaVez : undefined,
  };
}

/**
 * Pasa previas y grupos (por número o por nombre) a números nuevos; undefined = ya no está.
 * En "A y B, o C": sin A queda "B o C"; sin C quedan A y B como previas comunes.
 */
export function traducirPrevias<T>(
  necesarias: T[], opciones: T[][] | undefined, nuevo: (x: T) => number | undefined, simultaneas: T[] = [],
) {
  const pasar = (l: T[]) => l.map(nuevo).filter((n): n is number => n !== undefined);
  const comunes = pasar(necesarias);
  const grupos: GrupoPrevias<number>[] = [];
  for (const g of leerGrupos(opciones)) {
    const juntas = pasar(g.juntas);
    const sueltas = pasar(g.sueltas);
    if (juntas.length === 2 && sueltas.length === 0) comunes.push(...juntas);
    else if (juntas.length === 2) grupos.push({ juntas, sueltas });
    else grupos.push({ juntas: [], sueltas: [...juntas, ...sueltas] });
  }
  return ordenarPrevias([...new Set(comunes)], escribirGrupos(grupos), pasar(simultaneas));
}

/** Cambia o quita números (undefined = quitar) en las previas comunes y en los grupos. */
export function cambiarPrevias(m: ConPrevias, nuevo: (numero: number) => number | undefined) {
  return traducirPrevias(m.previasNecesarias, m.previasOpciones, nuevo, m.previasSimultaneas);
}

/**
 * Materias que no se pueden cursar nunca porque sus previas se piden entre sí (o dependen de otras así).
 * Las previas que no existen no traban, y las que se pueden cursar a la vez tampoco.
 */
export function materiasInalcanzables<T extends ConPrevias & Pick<Materia, 'numero'>>(materias: T[]): T[] {
  const existe = new Set(materias.map(m => m.numero));
  const posibles = new Set<number>();
  let quedan = materias;
  for (;;) {
    const libre = (m: T) => (n: number) => !existe.has(n) || posibles.has(n) || esALaVez(m, n);
    const siguen = quedan.filter(m =>
      !(m.previasNecesarias.every(libre(m)) && (m.previasOpciones ?? []).every(g => g.some(libre(m)))));
    if (siguen.length === quedan.length) return siguen;
    const trabadas = new Set(siguen);
    quedan.forEach(m => { if (!trabadas.has(m)) posibles.add(m.numero); });
    quedan = siguen;
  }
}

/** Una materia no puede ser previa de sí misma: nunca se podría cursar. Las que están bien conservan la referencia. */
export function sinPreviaPropia(materias: Materia[]): Materia[] {
  const sobra = (m: Materia) => todasLasPrevias(m).includes(m.numero);
  if (!materias.some(sobra)) return materias;
  return materias.map(m => (sobra(m) ? {
    ...m, ...cambiarPrevias(m, n => (n === m.numero ? undefined : n)), esPreviaDe: m.esPreviaDe.filter(n => n !== m.numero),
  } : m));
}

/** Quita las previas a números que no son de ninguna materia. Las que están bien conservan la referencia. */
export function sinPreviasInexistentes(lista: Materia[]): Materia[] {
  const materias = sinPreviaPropia(lista);
  const existe = new Set(materias.map(m => m.numero));
  const sobra = (m: Materia) => [...todasLasPrevias(m), ...(m.previasSimultaneas ?? [])].some(n => !existe.has(n));
  if (!materias.some(sobra)) return materias;
  return materias.map(m => (sobra(m) ? { ...m, ...cambiarPrevias(m, n => (existe.has(n) ? n : undefined)) } : m));
}

/** Todas las materias que menciona: previas comunes y opciones, sin repetidos. */
export function todasLasPrevias(m: ConPrevias): number[] {
  return [...new Set([...m.previasNecesarias, ...(m.previasOpciones ?? []).flat()])];
}

export function esALaVez(m: Pick<Materia, 'previasSimultaneas'>, numero: number): boolean {
  return m.previasSimultaneas?.includes(numero) ?? false;
}

/**
 * La regla para habilitar: todas las comunes y al menos una de cada grupo.
 * `cursada` (ver `cumpleALaVez`) se usa solo para las que se pueden cursar a la vez.
 */
export function previasCumplidas(
  m: ConPrevias,
  cumplida: (numero: number) => boolean,
  cursada: (numero: number) => boolean = () => false,
): boolean {
  const ok = (n: number) => cumplida(n) || (esALaVez(m, n) && cursada(n));
  return m.previasNecesarias.every(ok) && (m.previasOpciones ?? []).every(g => g.some(ok));
}

/** Un grupo en texto: "A o B", o "A y B, o C". */
export function textoGrupo<T>(g: GrupoPrevias<T>, nombre: (x: T) => string): string {
  const sueltas = unirConO(g.sueltas.map(nombre));
  return g.juntas.length > 0 ? `${g.juntas.map(nombre).join(' y ')}, o ${sueltas}` : sueltas;
}

export function grupoCumplido<T>(g: GrupoPrevias<T>, cumplida: (x: T) => boolean): boolean {
  return (g.juntas.length > 0 && g.juntas.every(cumplida)) || g.sueltas.some(cumplida);
}

/** De "A y B, o C" con A hecha, falta "B o C". */
export function loQueFalta<T>(g: GrupoPrevias<T>, cumplida: (x: T) => boolean): GrupoPrevias<T> {
  const juntas = g.juntas.filter(x => !cumplida(x));
  return juntas.length === g.juntas.length || juntas.length === 0 ? g : { juntas: [], sueltas: [...juntas, ...g.sueltas] };
}

/** Una previa sin cumplir. `aLaVez`: alcanza con empezar a cursarla. */
export interface PreviaFaltante { numero: number; materia?: Materia; aLaVez?: true }

export interface RequisitosFaltantes {
  /** Previas sin cumplir: número y, si existe, la materia. */
  previas: PreviaFaltante[];
  /** Grupos sin cumplir, sin lo que ya está hecho. Solo está si falta alguno. */
  opciones?: GrupoPrevias<PreviaFaltante>[];
  /** Créditos que faltan (0 si alcanzan). */
  creditosFaltan: number;
  /** Mínimos por tipo de formación sin alcanzar. Solo está si falta alguno. */
  minimos?: MinimoEvaluado[];
  /** Materias salvadas sin tipo, que no suman en esos mínimos. */
  sinTipo?: number;
}

/**
 * Punto 17: qué le falta a una materia para poder cursarla.
 * `estadoDe` y `creditos` vienen de calculos.ts (se pasan para no acoplar este módulo).
 */
export function requisitosFaltantes(
  materia: ConPrevias & Pick<Materia, 'creditosNecesarios' | 'creditosPorTipo'>,
  materias: Materia[],
  estadoDe: (m: Materia) => EstadoMateria,
  creditos: number,
  aprobadoHabilitaPrevias: boolean,
): RequisitosFaltantes {
  const buscar = (numero: number): PreviaFaltante => ({
    numero, materia: materias.find(m => m.numero === numero), ...(esALaVez(materia, numero) ? { aLaVez: true } : {}),
  });
  const pendiente = (p: PreviaFaltante) => {
    if (!p.materia) return true;
    const estado = estadoDe(p.materia);
    return !previaCumplida(estado, aprobadoHabilitaPrevias) && !(p.aLaVez && cumpleALaVez(estado));
  };
  const previas = materia.previasNecesarias.map(buscar).filter(pendiente);
  const opciones = leerGrupos(materia.previasOpciones)
    .map(g => ({ juntas: g.juntas.map(buscar), sueltas: g.sueltas.map(buscar) }))
    .filter(g => !grupoCumplido(g, p => !pendiente(p)))
    .map(g => loQueFalta(g, p => !pendiente(p)));
  const obtenidos = creditosPorTipo(materia.creditosPorTipo ? materias : [], estadoDe);
  const minimos = evaluarMinimos(materia.creditosPorTipo, obtenidos).filter(m => m.faltan > 0);
  return {
    previas,
    ...(opciones.length > 0 ? { opciones } : {}),
    creditosFaltan: Math.max(0, sinRuido(materia.creditosNecesarios - creditos)),
    ...(minimos.length > 0 ? { minimos, sinTipo: obtenidos.sinTipo } : {}),
  };
}

export function faltanRequisitos(r: RequisitosFaltantes): boolean {
  return r.previas.length > 0 || (r.opciones?.length ?? 0) > 0 || r.creditosFaltan > 0 || (r.minimos?.length ?? 0) > 0;
}
