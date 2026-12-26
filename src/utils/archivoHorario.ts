import { BloqueHorario, Evaluacion, Materia } from '../types';
import { conIdsNuevos } from './evaluacionesQr';
import { esFormatoMultiMateriaEval, MAX_EVALS_IMPORT, normalizarEvaluacionesImportadas, repartirEvaluaciones } from './importExport';
import {
  FilaParseada, MateriaConBloques, normTxt, parsearCSV, parsearJSONMateria, parsearJSONMultiMateria, repartirHorarios, sumarBloques,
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
  | { tipo: 'materias'; materias: MateriaConBloques[] };

const NO_RECONOCIDO = `No reconocimos el contenido. Sirve: ${FORMATOS_HORARIO}.`;

/** Un PDF, una planilla de Excel, una imagen o una página web: no tienen texto que se pueda leer como horario. */
const ES_OTRO_ARCHIVO = /^(%PDF|PK\u0003|<|\{\\rtf|\uFFFD?PNG|GIF8)|\u0000/;

/** Con una fecha completa o una hora ya parece una tabla: se muestran sus errores, que dicen qué corregir. */
const PARECE_TABLA = /\d{1,4}[/.-]\d{1,2}[/.-]\d{2,4}|\d{1,2}:\d{2}/;

export function interpretarHorario(texto: string): ArchivoHorario {
  const limpio = texto.replace(/^\uFEFF/, '').trim();
  if (ES_OTRO_ARCHIVO.test(limpio)) throw new Error(NO_RECONOCIDO);
  if (/^BEGIN:(VCALENDAR|VEVENT)\b/im.test(limpio)) return { tipo: 'calendario' };
  if (/^(```|[[{])/.test(limpio)) return interpretarJson(limpio);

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
    const materias = parsearJSONMultiMateria(JSON.stringify({ materias: lista }))
      .map(m => ({ ...m, evaluaciones: evaluacionesConFecha(m.evaluaciones ?? []) }))
      .filter(m => m.bloques.length > 0 || m.evaluaciones.length > 0);
    if (materias.length === 0) throw new Error('El archivo no trae clases ni evaluaciones con fecha.');
    return { tipo: 'materias', materias };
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
    .filter(tieneFecha)
    .slice(0, MAX_EVALS_IMPORT);
}

/** Suma las que faltan. A la que ya estaba sin fecha se le pone la del archivo; la nota no se toca. */
function sumarEvaluaciones(m: Materia, llegan: Evaluacion[]): Materia {
  const actuales = [...m.evaluaciones];
  const igual = (a: Evaluacion, b: Evaluacion) => a.tipo === 'simple' && b.tipo === 'simple'
    && normTxt(a.nombre) === normTxt(b.nombre) && a.pesoEnMateria === b.pesoEnMateria;
  let completo = false;
  const faltan: Evaluacion[] = [];
  for (const e of llegan) {
    const i = e.tipo === 'simple' && !actuales.some(a => igual(a, e) && a.tipo === 'simple' && a.fecha === e.fecha)
      ? actuales.findIndex(a => igual(a, e) && a.tipo === 'simple' && !a.fecha) : -1;
    if (i < 0 || e.tipo !== 'simple') { faltan.push(e); continue; }
    const { fecha, hora, horaFin, salon } = e;
    actuales[i] = {
      ...actuales[i], fecha, ...(hora !== undefined ? { hora } : {}), ...(horaFin !== undefined ? { horaFin } : {}), ...(salon ? { salon } : {}),
    } as Evaluacion;
    completo = true;
  }
  const conFechas = completo ? { ...m, evaluaciones: actuales } : m;
  const nuevas = repartirEvaluaciones([conFechas], [{ materia: m.numero, evaluaciones: faltan }]).porMateria.get(m.id) ?? [];
  return nuevas.length === 0 ? conFechas : { ...conFechas, evaluaciones: [...actuales, ...conIdsNuevos(nuevas)] };
}

/** Suma a la materia las clases y evaluaciones que le faltan. Misma referencia si no cambia nada. */
export const sumarHorario = (m: Materia, imp: MateriaConBloques): Materia =>
  sumarEvaluaciones(sumarBloques(m, imp.bloques), imp.evaluaciones ?? []);

export const repartirArchivo = (materias: Materia[], importadas: MateriaConBloques[]) => repartirHorarios(materias, importadas, sumarHorario);

/** Por qué no sirvió ninguna fila de la tabla. */
export const textoFilasMal = (filas: FilaParseada[]): string =>
  `Ninguna fila se pudo leer. ${[...new Set(filas.map(f => f.error))].slice(0, 3).join('. ')}.`;

/** Las del archivo que no están en la carrera; '' si están todas. */
export const textoSinMateria = (nombres: string[]): string => (nombres.length === 0 ? ''
  : `No están en tu carrera con ese nombre: ${nombres.slice(0, 5).join(', ')}${nombres.length > 5 ? ` y ${nombres.length - 5} más` : ''}.`);

/** De un archivo abierto dentro de una materia, lo que es de esa materia. Con una sola no importa cómo se llame. */
export function deEstaMateria(materia: Materia, importadas: MateriaConBloques[]): MateriaConBloques {
  if (importadas.length === 1) return importadas[0];
  const iguales = importadas.filter(x => normTxt(x.nombre) === normTxt(materia.nombre));
  const mia = iguales.length > 1 ? iguales.find(x => x.numero === materia.numero) : iguales[0];
  if (!mia) {
    throw new Error(`El archivo trae ${importadas.length} materias y ninguna es "${materia.nombre}". Importalo desde la pantalla Horarios, que le suma a cada una lo suyo.`);
  }
  return mia;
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
