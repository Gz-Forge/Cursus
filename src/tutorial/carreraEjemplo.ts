import { BloqueHorario, EvaluacionSimple, Materia } from '../types';
import { sumarDias } from '../utils/calendario';

/** Carrera ficticia del perfil de tutorial. Las fechas salen de `hoy`, para que la semana nunca esté vacía. */

/** Materia con notas a medias, horarios y faltas: la que se abre en las lecciones de Editar materia. */
export const MATERIA_EJEMPLO = 'tut-7';

const BASICA = 'Formación Básica';
const PROFESIONAL = 'Formación Profesional';
const GENERAL = 'Formación General';

// [número, nombre, semestre, créditos, tipo, previas, nota final en %]
const PLAN: [number, string, number, number, string, number[], number?][] = [
  [1, 'Cálculo I', 1, 6, BASICA, [], 92],
  [2, 'Álgebra Lineal', 1, 6, BASICA, [], 88],
  [3, 'Física I', 1, 6, BASICA, [], 72],
  [4, 'Química General', 1, 5, BASICA, [], 86],
  [5, 'Programación I', 1, 6, PROFESIONAL, [], 97],
  [6, 'Comunicación Oral y Escrita', 1, 3, GENERAL, [], 90],
  [7, 'Cálculo II', 2, 6, BASICA, [1]],
  [8, 'Física II', 2, 6, BASICA, [3]],
  [9, 'Estadística', 2, 5, BASICA, [1, 2]],
  [10, 'Programación II', 2, 6, PROFESIONAL, [5]],
  [11, 'Química Orgánica', 2, 5, BASICA, [4], 52],
  [12, 'Inglés Técnico', 2, 3, GENERAL, [], 95],
  [13, 'Ecuaciones Diferenciales', 3, 6, BASICA, [7]],
  [14, 'Estructuras de Datos', 3, 6, PROFESIONAL, [10]],
  [15, 'Electromagnetismo', 3, 6, BASICA, [7, 8]],
  [16, 'Bases de Datos', 3, 6, PROFESIONAL, [10]],
  [17, 'Probabilidad', 3, 5, BASICA, [9]],
  [18, 'Métodos Numéricos', 4, 6, BASICA, [13]],
  [19, 'Sistemas Operativos', 4, 6, PROFESIONAL, [14]],
  [20, 'Redes de Computadoras', 4, 6, PROFESIONAL, []],
  [21, 'Inteligencia Artificial', 5, 6, PROFESIONAL, [14, 17]],
  [22, 'Proyecto Final', 5, 12, PROFESIONAL, [19, 20]],
];

/** "Una u otra": Redes pide Estructuras de Datos o Bases de Datos (en el mapa, línea punteada). */
const OPCIONES: Record<number, number[][]> = { 20: [[14, 16]] };

// [materia, día (0 = lunes), inicio, fin, tipo, salón]
const CLASES: [number, number, number, number, 'teorica' | 'practica', string][] = [
  [7, 0, 8, 10, 'teorica', 'Aula 12'],
  [7, 2, 8, 10, 'practica', 'Aula 4'],
  [8, 1, 10, 12, 'teorica', 'Aula 7'],
  [8, 3, 14, 16, 'practica', 'Laboratorio 2'],
  [10, 1, 14, 16, 'teorica', 'Aula 9'],
  [10, 4, 9, 11, 'practica', 'Sala de informática'],
];

const CURSANDO = [7, 8, 10];

export function lunesDe(iso: string): string {
  const dia = new Date(`${iso}T12:00:00`).getDay();
  return sumarDias(iso, -((dia + 6) % 7));
}

function evaluacion(id: string, nombre: string, peso: number, nota: number | null, extra: Partial<EvaluacionSimple> = {}): EvaluacionSimple {
  return { id, tipo: 'simple', nombre, pesoEnMateria: peso, tipoNota: 'numero', nota, notaMaxima: 12, ...extra };
}

export function carreraEjemplo(hoy: string): Materia[] {
  const lunes = lunesDe(hoy);
  const bloques = (numero: number): BloqueHorario[] =>
    CLASES.filter(c => c[0] === numero).flatMap(([, dia, inicio, fin, tipo, salon]) =>
      [-1, 0, 1, 2, 3].map(semana => ({
        id: `tut-b${numero}-${dia}-${semana}`,
        fecha: sumarDias(lunes, semana * 7 + dia),
        horaInicio: inicio * 60, horaFin: fin * 60, tipo, salon,
      })));

  return PLAN.map(([numero, nombre, semestre, creditos, tipo, previas, nota]) => ({
    id: `tut-${numero}`, numero, nombre, semestre,
    creditosQueDA: creditos, creditosNecesarios: 0,
    previasNecesarias: previas,
    ...(OPCIONES[numero] ? { previasOpciones: OPCIONES[numero] } : {}),
    esPreviaDe: PLAN.filter(p => p[5].includes(numero)).map(p => p[0]),
    cursando: CURSANDO.includes(numero),
    usarNotaManual: nota !== undefined, notaManual: nota ?? null, tipoNotaManual: 'numero',
    // Queda lugar (20%) para la evaluación que se agrega en la lección.
    evaluaciones: numero === 7 ? [
      evaluacion('tut-e1', 'Parcial 1', 40, 9),
      evaluacion('tut-e2', 'Parcial 2', 40, null, { fecha: sumarDias(lunes, 10), hora: 600, horaFin: 720, salon: 'Aula 12' }),
    ] : [],
    oportunidadesExamen: 3,
    tipoFormacion: tipo,
    bloques: bloques(numero),
    ...(numero === 7 ? {
      faltasMaxTeorica: 4,
      faltas: [{ id: 'tut-f1', fecha: sumarDias(lunes, -7), tipo: 'teorica' as const }],
    } : {}),
  }));
}
