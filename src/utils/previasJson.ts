/**
 * Previas de un archivo de carrera: vienen por nombre y hay que pasarlas al número de cada materia.
 */
import { Materia } from '../types';
import type { MateriaJson } from './importExport';
import { sinAcentos } from './previas';

const exacto = (s: string) => s.trim();
export const claveNombre = (s: string) => s.trim().toLowerCase();
export const plano = (s: string) => sinAcentos(s).replace(/\s+/g, ' ');

const numeroValido = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0;

/** Nombres repetidos: para esas previas el nombre solo no alcanza y se exporta también el número. */
export function nombresRepetidos(nombres: string[]): Set<string> {
  const vistos = new Set<string>();
  const repetidos = new Set<string>();
  for (const n of nombres.map(exacto)) (vistos.has(n) ? repetidos : vistos).add(n);
  return repetidos;
}

/**
 * Número de cada materia de un archivo y el orden en que se agregan. Se respetan los del archivo;
 * a las que no traen se les da uno libre, por semestre. Si hay repetidos se numeran todas de nuevo.
 */
export function numerarMaterias(datos: Pick<MateriaJson, 'numero' | 'semestre'>[]): { orden: number[]; numeros: number[] } {
  const dados = datos.map(d => (numeroValido(d.numero) ? d.numero : undefined));
  const usados = new Set(dados.filter(n => n !== undefined));
  const conNumero = dados.filter(n => n !== undefined).length;
  const orden = datos.map((_, i) => i);
  if (conNumero === datos.length && usados.size === conNumero) return { orden, numeros: dados as number[] };
  orden.sort((a, b) => datos[a].semestre - datos[b].semestre);
  const numeros = usados.size === conNumero ? [...dados] : datos.map(() => undefined);
  if (usados.size !== conNumero) usados.clear();
  let libre = 1;
  for (const i of orden) {
    if (numeros[i] !== undefined) continue;
    while (usados.has(libre)) libre++;
    usados.add(libre);
    numeros[i] = libre;
  }
  return { orden, numeros: numeros as number[] };
}

type ConNombre = { nombre: string; semestre: number };

/**
 * Empareja por nombre lo que viene (`nuevas`) con lo que hay. Si un nombre se repite ("Electiva"),
 * primero las del mismo semestre y después en orden; las que sobran quedan sin pareja.
 */
export function emparejarPorNombre<T extends ConNombre>(actuales: T[], nuevas: ConNombre[]): (T | undefined)[] {
  const pares: (T | undefined)[] = nuevas.map(() => undefined);
  let quedan = actuales;
  // Las que quedan sin pareja se buscan sin tildes ni espacios de más: "Calculo I" es "Cálculo I".
  for (const clave of [claveNombre, plano]) {
    const libres = new Map<string, T[]>();
    for (const m of quedan) libres.set(clave(m.nombre), [...(libres.get(clave(m.nombre)) ?? []), m]);
    for (const mismoSemestre of [true, false]) {
      nuevas.forEach((d, i) => {
        if (pares[i]) return;
        const lista = libres.get(clave(d.nombre)) ?? [];
        const k = lista.findIndex(m => !mismoSemestre || m.semestre === d.semestre);
        if (k >= 0) pares[i] = lista.splice(k, 1)[0];
      });
    }
    quedan = [...libres.values()].flat();
  }
  return pares;
}

export interface PreviasEnNumeros { previas?: number[]; unaDe?: number[][]; aLaVez?: number[] }

function indice<T>(lista: T[], clave: (x: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  lista.forEach(x => {
    const k = clave(x);
    const previos = out.get(k);
    if (previos) previos.push(x); else out.set(k, [x]);
  });
  return out;
}

const enumerar = (l: string[], max = 5) =>
  l.slice(0, max).join('; ') + (l.length > max ? `; y ${l.length - max} más` : '');

/**
 * Lector de previas de un archivo. `numeros[i]` es el número con el que queda la materia `i`.
 * Se busca primero el nombre exacto y después sin mayúsculas ni tildes, en el archivo y en lo que ya había.
 * Las previas que no se encuentran salen con un número negativo (para descartarlas) y quedan en los avisos.
 */
export function lectorDePrevias(datos: MateriaJson[], numeros: number[], existentes: Materia[] = []) {
  type Candidata = { nombre: string; semestre: number; numero: number; original: unknown };
  const delArchivo: Candidata[] = datos.map((d, i) => ({ nombre: d.nombre, semestre: d.semestre, numero: numeros[i], original: d.numero }));
  const deAntes: Candidata[] = existentes.map(m => ({ nombre: m.nombre, semestre: m.semestre, numero: m.numero, original: undefined }));
  const busquedas = [
    { clave: exacto, mapa: indice(delArchivo, c => exacto(c.nombre)) },
    { clave: claveNombre, mapa: indice(delArchivo, c => claveNombre(c.nombre)) },
    { clave: claveNombre, mapa: indice(deAntes, c => claveNombre(c.nombre)) },
    { clave: plano, mapa: indice(delArchivo, c => plano(c.nombre)) },
    { clave: plano, mapa: indice(deAntes, c => plano(c.nombre)) },
  ];

  const noEncontradas = new Set<string>();
  const dudosas = new Set<string>();
  const deSiMisma = new Set<string>();
  const descartadas = new Map<string, number>();
  const descartar = (nombre: string) => {
    if (!descartadas.has(nombre)) descartadas.set(nombre, -1 - descartadas.size);
    return descartadas.get(nombre)!;
  };

  const leer = (i: number): PreviasEnNumeros => {
    const d = datos[i];
    const propia = numeros[i];
    const pistas = Array.isArray(d.previas_numeros) ? [...d.previas_numeros] : [];
    const numeroDe = (nombre: string): number => {
      let candidatas: Candidata[] = [];
      for (const { clave, mapa } of busquedas) {
        candidatas = mapa.get(clave(nombre)) ?? [];
        if (candidatas.length > 0) break;
      }
      const pista = (busquedas[0].mapa.get(exacto(nombre)) ?? []).length > 1 ? pistas.shift() : undefined;
      if (candidatas.length === 0) {
        noEncontradas.add(`"${nombre.trim()}" en ${d.nombre.trim()}`);
        return descartar(nombre);
      }
      const otras = candidatas.filter(c => c.numero !== propia);
      if (otras.length === 0) {
        deSiMisma.add(d.nombre.trim());
        return descartar(nombre);
      }
      if (otras.length === 1) return otras[0].numero;
      const indicada = pista === undefined ? undefined : otras.find(c => c.original === pista);
      if (indicada) return indicada.numero;
      dudosas.add(`"${nombre.trim()}" en ${d.nombre.trim()}`);
      const anteriores = otras.filter(c => c.semestre < d.semestre);
      return (anteriores.length > 0 ? anteriores : otras).slice(-1)[0].numero;
    };
    // El orden importa: es el mismo en que se exportan los números de `previas_numeros`.
    const previas = d.previas?.map(numeroDe);
    const unaDe = d.previas_una_de?.map(g => g.map(numeroDe));
    const aLaVez = d.previas_a_la_vez?.map(numeroDe);
    return { previas, unaDe, aLaVez };
  };

  const avisos = (): string[] => {
    const out: string[] = [];
    if (noEncontradas.size > 0) out.push(`Previas que no se encontraron y no se agregan: ${enumerar([...noEncontradas])}.`);
    if (dudosas.size > 0) out.push(`Hay materias con el mismo nombre. Revisá estas previas: ${enumerar([...dudosas])}.`);
    if (deSiMisma.size > 0) out.push(`Se pedían a sí mismas como previa y se quitó: ${enumerar([...deSiMisma])}.`);
    return out;
  };

  return { leer, avisos };
}

/** Aviso de materias que no se van a poder cursar nunca; null si no hay. */
export function avisoInalcanzables(materias: Pick<Materia, 'nombre'>[]): string | null {
  if (materias.length === 0) return null;
  return `No se van a poder cursar porque sus previas se piden entre sí: ${enumerar(materias.map(m => m.nombre))}.`;
}
