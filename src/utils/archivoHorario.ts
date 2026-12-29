import { BloqueHorario, Evaluacion, Materia } from '../types';
import { conIdsNuevos } from './evaluacionesQr';
import { esFormatoMultiMateriaEval, MAX_EVALS_IMPORT, normalizarEvaluacionesImportadas } from './importExport';
import {
  bloquesDeFilas, EventoICS, expandirEventosICS, FilaParseada, juntarEntradas, MateriaConBloques, normTxt, parsearCSV, parsearJSONMateria,
  parsearJSONMultiMateria, repartirHorarios, sumarBloques,
} from './horarioImportExport';
import { leerJson } from './json';
import { esObjeto } from './validar';
import { nombreEvaluacion } from './vistaMes';

/** 2.2.1: un solo "Elegir archivo" para horarios. Acá se reconoce qué trae, por el contenido y no por el nombre. */

export const FORMATOS_HORARIO = 'Calendario (.ics), tabla (.csv) o archivo de Cursus (.json)';
export const EXTENSIONES_HORARIO = ['.ics', '.csv', '.txt', '.json'];

export type ArchivoHorario =
  | { tipo: 'calendario' }
  | { tipo: 'tabla'; filas: FilaParseada[] }
  /** Clases que no dicen de qué materia son. */
  | { tipo: 'bloques'; bloques: BloqueHorario[] }
  /** Exportado de Cursus: cada una dice de qué materia es. */
  | { tipo: 'materias'; materias: MateriaConBloques[]; avisos: string[] };

const NO_RECONOCIDO = `No reconocimos el contenido. Sirve: ${FORMATOS_HORARIO}.`;

/** Un PDF, una planilla de Excel, una imagen o una página web: no tienen texto que se pueda leer como horario. */
const ES_OTRO_ARCHIVO = /^(%PDF|PK\u0003|<|\{\\rtf|\uFFFD?PNG|GIF8)|\u0000/;

/** Con una fecha completa o una hora ya parece una tabla: se muestran sus errores, que dicen qué corregir. */
const PARECE_TABLA = /\d{1,4}[/.-]\d{1,2}[/.-]\d{2,4}|\d{1,2}:\d{2}/;

export function interpretarHorario(texto: string): ArchivoHorario {
  const limpio = texto.replace(/^\uFEFF/, '').trim();
  if (ES_OTRO_ARCHIVO.test(limpio)) throw new Error(NO_RECONOCIDO);
  if (/^BEGIN:(VCALENDAR|VEVENT)\b/im.test(limpio)) return { tipo: 'calendario' };
  // Un corchete solo no alcanza: "[Horario 2027]" es el título de una tabla.
  if (/^(```|\{|\[\s*[[{\]"])/.test(limpio)) return interpretarJson(limpio);

  const filas = parsearCSV(limpio);
  if (filas.some(f => !f.error)) return { tipo: 'tabla', filas };
  // Una IA suele poner un saludo antes del JSON.
  if (/[[{]\s*["{]/.test(limpio)) return interpretarJson(limpio);
  if (PARECE_TABLA.test(limpio)) return { tipo: 'tabla', filas };
  throw new Error(NO_RECONOCIDO);
}

function interpretarJson(texto: string): ArchivoHorario {
  let datos: unknown;
  try { datos = leerJson(texto); } catch { throw new Error('El archivo .json está dañado o incompleto. Exportalo de nuevo.'); }

  const lista = Array.isArray(datos) ? datos : esObjeto(datos) && Array.isArray(datos.materias) ? datos.materias
    : esObjeto(datos) && datos.nombre && (datos.bloques || datos.evaluaciones) ? [datos] : [];
  if (esFormatoMultiMateriaEval(lista) || lista.some(x => esObjeto(x) && 'pesoEnMateria' in x)) {
    throw new Error('Ese archivo trae solo evaluaciones. Importalo desde la pestaña Evaluaciones de una materia.');
  }
  if (lista.some(x => esObjeto(x) && x.nombre && !('fecha' in x))) {
    const recortadas = new Set<string>();
    const materias = parsearJSONMultiMateria(JSON.stringify({ materias: lista }))
      .map(m => {
        const evaluaciones = evaluacionesConFecha(m.evaluaciones ?? []);
        if (evaluaciones.length > MAX_EVALS_IMPORT) recortadas.add(m.nombre);
        return { ...m, evaluaciones: evaluaciones.slice(0, MAX_EVALS_IMPORT) };
      })
      .filter(m => m.bloques.length > 0 || m.evaluaciones.length > 0);
    if (materias.length === 0) throw new Error('El archivo no trae clases ni evaluaciones con fecha.');
    return {
      tipo: 'materias', materias,
      avisos: recortadas.size > 0 ? [`Entran hasta ${MAX_EVALS_IMPORT} evaluaciones por materia: faltaron de ${[...recortadas].join(', ')}.`] : [],
    };
  }
  const bloques = parsearJSONMateria(texto);
  if (bloques.length === 0) throw new Error('El archivo no trae clases.');
  return { tipo: 'bloques', bloques };
}

const tieneFecha = (e: Evaluacion): boolean => (e.tipo === 'grupo' ? e.subEvaluaciones.some(s => !!s.fecha) : !!e.fecha);

/** Las que van en un horario, siempre sin nota. Un grupo entra entero: sin una de sus pruebas cambiaría lo que vale cada una. */
function evaluacionesConFecha(evaluaciones: Evaluacion[]): Evaluacion[] {
  return normalizarEvaluacionesImportadas(evaluaciones)
    .map((e): Evaluacion => (e.tipo === 'grupo' ? { ...e, subEvaluaciones: e.subEvaluaciones.map(s => ({ ...s, nota: null })) } : { ...e, nota: null }))
    .filter(tieneFecha);
}

type ConFecha = { fecha?: string; hora?: number; horaFin?: number; salon?: string };

/** Le pone la fecha, la hora y el salón del archivo. La hora de fin va con su hora. Misma referencia si no cambia nada. */
function conFechaDelArchivo<T extends ConFecha>(actual: T, { fecha, hora, horaFin, salon }: ConFecha): T {
  const r: T = { ...actual, ...(fecha ? { fecha } : {}), ...(salon ? { salon } : {}) };
  if (hora !== undefined) {
    r.hora = hora;
    const fin = horaFin ?? (actual.hora === hora ? actual.horaFin : undefined);
    if (fin !== undefined) r.horaFin = fin; else delete r.horaFin;
  }
  return r.fecha === actual.fecha && r.hora === actual.hora && r.horaFin === actual.horaFin && r.salon === actual.salon ? actual : r;
}

/** Lo mismo con cada prueba de un grupo, por su nombre. */
function completar(actual: Evaluacion, llega: Evaluacion): Evaluacion {
  if (actual.tipo === 'simple') return llega.tipo === 'simple' ? conFechaDelArchivo(actual, llega) : actual;
  if (llega.tipo !== 'grupo') return actual;
  const quedan = [...llega.subEvaluaciones];
  const subEvaluaciones = actual.subEvaluaciones.map(s => {
    const i = quedan.findIndex(x => normTxt(x.nombre) === normTxt(s.nombre));
    return i < 0 ? s : conFechaDelArchivo(s, quedan.splice(i, 1)[0]);
  });
  return subEvaluaciones.some((s, i) => s !== actual.subEvaluaciones[i]) ? { ...actual, subEvaluaciones } : actual;
}

/**
 * Suma las que faltan. A la que ya estaba se le pone la fecha, la hora y el salón del archivo; la nota no se toca.
 * Con otra fecha es la misma solo si queda una de cada lado: si no, no se sabe cuál se movió.
 */
function sumarEvaluaciones(m: Materia, llegan: Evaluacion[]): Materia {
  const clave = (e: Evaluacion) => [e.tipo, normTxt(e.nombre), e.pesoEnMateria].join('|');
  const fechaDe = (e: Evaluacion) => (e.tipo === 'simple' ? e.fecha ?? '' : '');
  const actuales = [...m.evaluaciones];
  const libres = new Set(actuales.keys());
  let faltan = llegan;
  const emparejar = (vale: (a: Evaluacion, e: Evaluacion) => boolean) => {
    faltan = faltan.filter(e => {
      const i = [...libres].find(k => clave(actuales[k]) === clave(e) && vale(actuales[k], e));
      if (i === undefined) return true;
      libres.delete(i);
      actuales[i] = completar(actuales[i], e);
      return false;
    });
  };
  emparejar((a, e) => fechaDe(a) === fechaDe(e));
  emparejar(a => fechaDe(a) === '');
  const unica = (e: Evaluacion) => faltan.filter(x => clave(x) === clave(e)).length === 1
    && [...libres].filter(k => clave(actuales[k]) === clave(e)).length === 1;
  const movidas = new Set(faltan.filter(unica));
  emparejar((_, e) => movidas.has(e));
  if (faltan.length === 0 && actuales.every((e, i) => e === m.evaluaciones[i])) return m;
  return { ...m, evaluaciones: [...actuales, ...conIdsNuevos(faltan)] };
}

/** Suma a la materia las clases y evaluaciones que le faltan. Misma referencia si no cambia nada. */
export const sumarHorario = (m: Materia, imp: MateriaConBloques): Materia =>
  sumarEvaluaciones(sumarBloques(m, imp.bloques), imp.evaluaciones ?? []);

export const repartirArchivo = (materias: Materia[], importadas: MateriaConBloques[]) => repartirHorarios(materias, importadas, sumarHorario);

/** Por qué no sirvió ninguna fila de la tabla. */
export const textoFilasMal = (filas: FilaParseada[]): string =>
  `Ninguna fila se pudo leer. ${[...new Set(filas.map(f => f.error))].slice(0, 3).join('. ')}.`;

const hasta5 = (nombres: string[]): string => `${nombres.slice(0, 5).join(', ')}${nombres.length > 5 ? ` y ${nombres.length - 5} más` : ''}`;

/** Las del archivo que no están en la carrera, y las que no se sabe cuál es de las que tienen ese nombre; '' si están todas. */
export const textoSinMateria = (nombres: string[], repetidas: string[] = []): string => [
  nombres.length > 0 && `No están en tu carrera con ese nombre: ${hasta5(nombres)}.`,
  repetidas.length > 0 && `Tenés más de una con el mismo nombre y no sabemos cuál es: ${hasta5(repetidas)}.`,
].filter(Boolean).join('\n\n');

/** Clases que dicen de qué materia son, agrupadas por materia. */
function agrupar(clases: { materia: string; bloques: BloqueHorario[] }[]): MateriaConBloques[] {
  const grupos = new Map<string, MateriaConBloques>();
  for (const { materia, bloques } of clases) {
    const g = grupos.get(normTxt(materia));
    if (g) g.bloques.push(...bloques);
    else grupos.set(normTxt(materia), { id: '', nombre: materia, numero: 0, bloques: [...bloques] });
  }
  return [...grupos.values()];
}

/** Las clases de un calendario que exportó la app, por materia; null si algún evento no dice de cuál es. */
export function materiasDeCalendario(eventos: EventoICS[], nombres: Parameters<typeof expandirEventosICS>[2]): MateriaConBloques[] | null {
  if (eventos.some(e => !e.materia || e.esRecurrente)) return null;
  return agrupar(eventos.map(e => ({ materia: e.materia!, bloques: expandirEventosICS([e], 1, nombres) })));
}

/** Las clases de una tabla con columna de materia, y las filas que quedan afuera; null si no tiene esa columna. */
export function materiasDeTabla(filas: FilaParseada[]): { materias: MateriaConBloques[]; avisos: string[] } | null {
  const con = filas.filter(f => f.materia);
  if (con.length === 0) return null;
  const mal = filas.filter(f => f.error).length;
  const sin = filas.length - mal - con.length;
  return {
    materias: agrupar(con.map(f => ({ materia: f.materia!, bloques: bloquesDeFilas([f]) }))),
    avisos: [
      mal > 0 && (mal === 1 ? '1 fila tiene un error y no entra.' : `${mal} filas tienen errores y no entran.`),
      sin > 0 && (sin === 1 ? '1 fila no dice la materia y no entra.' : `${sin} filas no dicen la materia y no entran.`),
    ].filter(a => a !== false),
  };
}

/** De un archivo abierto dentro de una materia, lo que es de esa materia. Con una sola no importa cómo se llame. */
export function deEstaMateria(materia: Materia, importadas: MateriaConBloques[]): MateriaConBloques {
  if (importadas.length === 1) return importadas[0];
  const iguales = importadas.filter(x => normTxt(x.nombre) === normTxt(materia.nombre));
  // Con números distintos son materias distintas que se llaman igual.
  const varias = new Set(iguales.map(x => x.numero)).size > 1;
  const mias = varias ? iguales.filter(x => x.numero === materia.numero) : iguales;
  if (mias.length === 0) {
    throw new Error(`El archivo trae ${importadas.length} materias y ninguna es "${materia.nombre}". Importalo desde la pantalla Horarios, que le suma a cada una lo suyo.`);
  }
  return juntarEntradas(mias);
}

export interface EvaluacionNueva { id: string; materia: string; nombre: string; fecha: string; hora?: number; horaFin?: number; salon?: string }

/** Qué cambia entre las materias de antes y las de después, para mostrarlo antes de confirmar. */
export interface CambiosHorario {
  bloques: BloqueHorario[];
  /** Nombre de la materia de cada clase, por id de la clase. */
  materiaDe: Record<string, string>;
  evaluaciones: EvaluacionNueva[];
  /** Clases y evaluaciones que ya estaban y reciben el salón, la nota o la fecha que les faltaba. */
  completadas: number;
}

const conFechaDe = (e: Evaluacion, materia: string): EvaluacionNueva[] => (e.tipo === 'grupo'
  ? e.subEvaluaciones.map(s => ({ ...s, nombre: nombreEvaluacion(e.nombre, s.nombre) }))
  : [{ ...e, nombre: nombreEvaluacion(e.nombre) }]
).filter(x => !!x.fecha).map(({ id, nombre, fecha, hora, horaFin, salon }) => ({ id, materia, nombre, fecha: fecha!, hora, horaFin, salon }));

export function cambiosDeHorario(antes: Materia[], despues: Materia[]): CambiosHorario {
  const r: CambiosHorario = { bloques: [], materiaDe: {}, evaluaciones: [], completadas: 0 };
  for (const m of despues) {
    const vieja = antes.find(x => x.id === m.id);
    const previos = new Map<string, unknown>([...(vieja?.bloques ?? []), ...(vieja?.evaluaciones ?? [])].map(x => [x.id, x]));
    for (const b of m.bloques ?? []) {
      if (!previos.has(b.id)) { r.bloques.push(b); r.materiaDe[b.id] = m.nombre; }
      else if (previos.get(b.id) !== b) r.completadas++;
    }
    for (const e of m.evaluaciones) {
      if (!previos.has(e.id)) r.evaluaciones.push(...conFechaDe(e, m.nombre));
      else if (previos.get(e.id) !== e) r.completadas++;
    }
  }
  r.evaluaciones.sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.hora ?? 0) - (b.hora ?? 0));
  return r;
}

export const hayCambios = (c: CambiosHorario): boolean => c.bloques.length + c.evaluaciones.length + c.completadas > 0;

/** Las materias que tienen algo para exportar: clases o, si se incluyen, evaluaciones con fecha. */
export const materiasConHorario = (materias: Materia[], incluirEvaluaciones: boolean): Materia[] =>
  materias.filter(m => (m.bloques ?? []).length > 0 || (incluirEvaluaciones && m.evaluaciones.some(tieneFecha)));

/** Cuántas evaluaciones con fecha tiene, contando las pruebas de los grupos. */
export const cuantasEvaluaciones = (m: Materia): number => m.evaluaciones.flatMap(e => conFechaDe(e, '')).length;
