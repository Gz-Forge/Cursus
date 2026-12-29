import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { BloqueHorario, Config, Evaluacion, Materia, TipoBloque } from '../types';
import { isTauri } from './platform';
import { leerBloque, MINUTOS_DIA, problemaDeBloque } from './bloques';
import { esIsoValida, fechaCercana, hoyIso } from './calendario';
import { leerJson } from './json';
import { enUnRenglon, sinTildes } from './texto';
import { idNuevo } from './ids';
import { nombreTipo } from './tiposBloque';
import { MAX_ARCHIVO } from './validar';
import { contar } from './cantidad';
import { leerTextoBlob, leerTextoTelefono } from './textoArchivo';

// ── Helpers internos ──────────────────────────────────────────────────

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function normTxt(s: string): string {
  return sinTildes(s).trim();
}

function parsearTipoTabla(s: string): TipoBloque {
  // Se miran palabras completas: por la primera letra, "Taller" era teórica y "Prueba", práctica.
  const palabras = normTxt(s).split(/[^a-z0-9]+/);
  const hay = (re: RegExp) => palabras.some(p => re.test(p));
  if (hay(/^(parc|parcial(es)?|ex|exam|examen(es)?|pruebas?|final(es)?)$/)) return 'parcial';
  if (hay(/^(t|th|teo[a-z]*)$/)) return 'teorica';
  if (hay(/^(p|pr|prac[a-z]*|lab|laboratorios?)$/)) return 'practica';
  return 'otro';
}

function parsearHoraFlex(s: string): number | null {
  s = s.trim().replace(/\s*(?:hs?|hrs?|horas?)\.?$/i, '');
  const m12 = s.match(/^(\d{1,2})(?:[:.](\d{2})(?::\d{2})?)?([ap])m$/i);
  if (m12) {
    const h = +m12[1], min = +(m12[2] ?? 0);
    return h < 1 || h > 12 || min > 59 ? null : ((h % 12) + (m12[3].toLowerCase() === 'p' ? 12 : 0)) * 60 + min;
  }
  // Las planillas copian la hora con segundos ("8:00:00"), y también se escribe sin separador ("0800").
  const m1 = s.match(/^(\d{1,2})[:.](\d{2})(?::\d{2})?$/) ?? s.match(/^(\d{2})(\d{2})$/);
  if (m1) {
    const h = parseInt(m1[1], 10), min = parseInt(m1[2], 10);
    // 24:00 vale como fin del día.
    return h * 60 + min > MINUTOS_DIA || min > 59 ? null : h * 60 + min;
  }
  const m2 = s.match(/^(\d{1,2})$/);
  if (m2) { const h = parseInt(m2[1], 10); return h > 24 ? null : h * 60; }
  return null;
}

const DIA_DELANTE = /^\s*(lun(es)?|mar(tes)?|mi[eé](rcoles)?|jue(ves)?|vie(rnes)?|s[aá]b(ado)?|dom(ingo)?)[.\s,;]+(?=\d)/i;

function parsearFechaFlex(s: string): string | null {
  s = s.trim().replace(DIA_DELANTE, '');
  const m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{4}|\d{2}))?$/);
  // asume DD/MM (convención local); sin año, el más cercano a hoy: en diciembre, "10/03" es marzo que viene
  if (m && !m[3]) return fechaCercana(+m[1], +m[2], hoyIso());
  const conAnio = s.match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})$/);
  const iso = m ? `${m[3].padStart(4, '20')}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
    : conAnio ? `${conAnio[1]}-${conAnio[2].padStart(2, '0')}-${conAnio[3].padStart(2, '0')}` : s;
  return esIsoValida(iso) ? iso : null;
}

// ── Tipos exportados ──────────────────────────────────────────────────

export interface FilaParseada {
  raw: string;
  fecha?: string;
  horaInicio?: number;
  horaFin?: number;
  tipo?: TipoBloque;
  salon?: string;
  /** Si la tabla tiene una columna con la materia. */
  materia?: string;
  error?: string;
}

export interface MateriaConBloques {
  id: string;
  nombre: string;
  numero: number;
  bloques: BloqueHorario[];
  /** Tal como vienen en el archivo: hay que normalizarlas. */
  evaluaciones?: Evaluacion[];
}

const HORA = '\\d{1,2}(?:[:.]\\d{2}(?::\\d{2})?)?(?:[ap]m)?';
const RE_RANGO = new RegExp(`^(${HORA})\\s*[-–]\\s*(${HORA})$`, 'i');
/** "08:00 - 10:00" o "8:00 a 10:00": los espacios del medio no separan columnas. */
const RE_RANGO_SUELTO = /(\d{1,2}[:.]\d{2}(?::\d{2})?(?:[ap]m)?|\d{1,2}[ap]m)\s*(?:[-–]|\sa\s)\s*(?=\d{1,2}(?:[:.]\d{2}(?::\d{2})?(?:[ap]m)?|[ap]m)(?![\d:.]))/i;
/** "8:00 a. m." → "8:00am", para que el espacio no separe columnas. */
const RE_AM_PM = /(\d)\s*([ap])\.?\s?m\b\.?/gi;
/** "10:00 hs": la palabra sobra y, separada por un espacio, ocupaba la columna del tipo. */
const RE_HS = /(\d[:.]\d{2})\s*(?:hs?|hrs?|horas?)\b\.?/gi;

// ── Parser CSV / texto pegado ─────────────────────────────────────────

/** Celdas de una línea. Entre comillas, el separador es parte del texto y `""` es una comilla. */
function celdasDe(linea: string, sep: string): string[] {
  if (!linea.includes('"')) return linea.split(sep);
  const celdas = [''];
  let entreComillas = false;
  for (let i = 0; i < linea.length; i++) {
    const c = linea[i];
    if (c === '"') {
      if (entreComillas && linea[i + 1] === '"') { celdas[celdas.length - 1] += '"'; i++; }
      else entreComillas = !entreComillas;
    } else if (c === sep && !entreComillas) celdas.push('');
    else celdas[celdas.length - 1] += c;
  }
  return celdas;
}

const comillas = (l: string) => l.split('"').length - 1;

/** Filas del texto. Una celda entre comillas puede tener saltos de línea: hasta 5 renglones más, y sin pisar otra fecha. */
function filasDeTexto(texto: string): string[] {
  const lineas = texto.trim().split(/\r\n?|\n/);
  const filas: string[] = [];
  for (let i = 0; i < lineas.length; i++) {
    let fila = lineas[i];
    if (comillas(fila) % 2 === 1) {
      let junta = fila;
      for (let j = i + 1; j < lineas.length && j <= i + 5 && !/^\W*\d{1,4}[/.-]\d{1,2}/.test(lineas[j]); j++) {
        junta += ' ' + lineas[j].trim();
        if (comillas(junta) % 2 === 0) { fila = junta; i = j; break; }
      }
    }
    if (fila.trim()) filas.push(fila);
  }
  return filas;
}

const separadorDe = (l: string) => (l.includes('\t') ? '\t' : l.includes(';') ? ';' : l.includes(',') ? ',' : ' ');

const esHora = (c: string) => RE_RANGO.test(c) || parsearHoraFlex(c) !== null;

/** Una fila de clase: una celda con la fecha y otra con la hora. */
function esFilaDeClase(linea: string): boolean {
  const celdas = celdasDe(linea, separadorDe(linea)).map(c => c.trim());
  const f = celdas.findIndex(c => parsearFechaFlex(c) !== null);
  return f >= 0 && celdas.some((c, i) => i !== f && esHora(c));
}

/** Posición de cada columna según su nombre, o null si el encabezado no dice dónde están la fecha y las horas. */
function columnasDe(encabezado: string): { fecha: number; horas: number[]; tipo: number; salon: number; materia: number; diaAparte: boolean } | null {
  const sep = separadorDe(encabezado);
  if (sep === ' ') return null;
  const nombres = celdasDe(encabezado, sep).map(c => normTxt(c).replace(/[^a-z]/g, ''));
  const buscar = (re: RegExp) => nombres.findIndex(n => re.test(n));
  const fecha = buscar(/^(fecha|date)/);
  const dia = buscar(/^(dia|day)/);
  const inicio = buscar(/^(hora)?(de)?(inicio|desde|comienzo|entrada|start)/);
  const fin = buscar(/^(hora)?(de)?(fin|hasta|termin|salida|end)/);
  const rango = buscar(/^(horas?|horarios?|time)$/);
  const horas = inicio >= 0 && fin >= 0 ? [inicio, fin] : rango >= 0 ? [rango] : [];
  if ((fecha < 0 && dia < 0) || horas.length === 0) return null;
  return {
    fecha: fecha >= 0 ? fecha : dia, diaAparte: fecha >= 0 && dia >= 0, horas,
    tipo: buscar(/^(tipo|type|clase|modalidad)/), salon: buscar(/^(salon|aula|lugar|ubicacion|room|location)/),
    materia: buscar(/^(nombre(dela)?)?(materia|asignatura|unidadcurricular|curso|subject|course)/),
  };
}

export function parsearCSV(texto: string): FilaParseada[] {
  const lineas = filasDeTexto(texto).map(l => l.replace(RE_AM_PM, '$1$2m').replace(RE_HS, '$1').replace(RE_RANGO_SUELTO, '$1-'));
  if (!lineas.length) return [];

  // El separador es el de la primera clase: antes puede haber un título o un encabezado escrito de otra forma.
  const primera = Math.max(0, lineas.findIndex(esFilaDeClase));
  const sep = separadorDe(lineas[primera]);

  // Encabezado: por el nombre de la primera columna, o una fila sin ningún número.
  // Cualquier otra primera fila es un dato, y si no se entiende se muestra el error.
  const esEncabezado = (l: string) => columnasDe(l) !== null
    || ['fecha', 'dia', 'date', 'day', 'evento'].includes(normTxt(celdasDe(l, separadorDe(l))[0])) || !/\d/.test(l);
  // Un título con números ("Horario de Álgebra 2027") tampoco es una clase.
  const esTitulo = (l: string) => !/\d[/.:-]\d/.test(l) && (sep === ' ' || celdasDe(l, sep).filter(c => c.trim()).length < 3);
  const dataLineas = lineas.filter((l, i) => (i >= primera && i > 0) || !(esEncabezado(l) || (i < primera && esTitulo(l))));
  const columnas = sep === ' ' ? null : lineas.slice(0, primera).map(columnasDe).filter(c => c !== null).pop() ?? null;

  return dataLineas.map(original => {
    // "Lunes 10/03/2026": el día de la semana sobra y corría las columnas, salvo que tenga una propia.
    const linea = columnas?.diaAparte ? original : original.replace(DIA_DELANTE, '');
    let celdas = celdasDe(linea, sep).map(c => c.trim());
    const materia = columnas ? celdas[columnas.materia] ?? '' : '';
    if (columnas) {
      const en = (i: number) => celdas[i] ?? '';
      const horas = columnas.horas.map(en);
      celdas = [en(columnas.fecha), ...(RE_RANGO.test(horas[0]) ? [horas[0]] : horas), en(columnas.tipo), en(columnas.salon)];
    }
    // Las vacías sobran hasta la hora; después cuentan: sin tipo, el salón no puede ocupar su lugar.
    // Son dos horas (o un rango): un salón "1205" también parece una hora.
    let horas = 0;
    const finHoras = celdas.reduce((i, c, j) => {
      const suma = horas >= 2 ? 0 : RE_RANGO.test(c) ? 2 : parsearHoraFlex(c) !== null ? 1 : 0;
      horas += suma;
      return suma > 0 ? j : i;
    }, 0);
    const cols = celdas.filter((c, j) => c || (sep !== ' ' && j > finHoras));
    if (cols.length < 2) return { raw: linea, error: 'Pocas columnas' };

    const fecha = parsearFechaFlex(cols[0]);
    if (!fecha && esHora(cols[0])) return { raw: linea, error: 'Falta la fecha de la clase, como 15/03/2026' };
    if (!fecha) return { raw: linea, error: `Fecha inválida: "${cols[0]}"` };

    let horaInicio: number | null = null;
    let horaFin: number | null = null;
    let resto: string[];

    const rangoMatch = cols[1].match(RE_RANGO);
    if (rangoMatch) {
      horaInicio = parsearHoraFlex(rangoMatch[1]);
      horaFin    = parsearHoraFlex(rangoMatch[2]);
      resto      = cols.slice(2);
    } else {
      horaInicio = parsearHoraFlex(cols[1]);
      horaFin    = cols[2] ? parsearHoraFlex(cols[2]) : null;
      resto      = cols.slice(3);
    }

    if (horaInicio === null) return { raw: linea, error: `Hora inicio inválida: "${cols[1]}"` };
    if (horaFin === null)    return { raw: linea, error: `Hora fin inválida: "${cols[2] ?? ''}"` };
    // "22:00 a 00:00" termina a la medianoche.
    if (horaFin === 0 && horaInicio > 0) horaFin = MINUTOS_DIA;
    if (horaFin <= horaInicio) return { raw: linea, error: 'La hora de fin debe ser posterior al inicio' };

    // Después del tipo va el salón. Separado por espacios, puede ocupar varias columnas: "Aula 3".
    const salon = (sep === ' ' ? resto.slice(1).join(' ') : resto[1] ?? '').slice(0, 100);
    return { raw: linea, fecha, horaInicio, horaFin, tipo: parsearTipoTabla(resto[0] || 'otro'), ...(salon ? { salon } : {}), ...(materia ? { materia } : {}) };
  });
}

/** Las filas sin error, como clases. */
export function bloquesDeFilas(filas: FilaParseada[]): BloqueHorario[] {
  return filas.filter(f => !f.error).map(f => ({
    id: idNuevo(), fecha: f.fecha!, horaInicio: f.horaInicio!, horaFin: f.horaFin!, tipo: f.tipo!,
    ...(f.salon ? { salon: f.salon } : {}),
  }));
}

// ── Parser JSON por materia ───────────────────────────────────────────

function mapearBloque(b: unknown, idx: string): BloqueHorario {
  const problema = problemaDeBloque(b);
  if (problema) throw new Error(`Bloque ${idx}: ${problema}`);
  return leerBloque(b, `${Date.now()}_${idx}`)!;
}

export function parsearJSONMateria(texto: string): BloqueHorario[] {
  let data: unknown;
  try {
    data = leerJson(texto);
  } catch {
    throw new Error('El archivo no es JSON válido');
  }
  if (!data || typeof data !== 'object') throw new Error('JSON inválido');
  let origen = data as Record<string, unknown>;
  if (Array.isArray(origen.materias)) {
    if (origen.materias.length !== 1) {
      throw new Error(`El archivo trae el horario de ${origen.materias.length} materias. Importalo desde la pantalla Horarios, que le suma a cada una el suyo.`);
    }
    origen = (origen.materias[0] ?? {}) as Record<string, unknown>;
  }
  const bloques = Array.isArray(data) ? data : origen.bloques;
  if (!Array.isArray(bloques)) throw new Error('El archivo no trae una lista de clases ("bloques")');
  return (bloques as unknown[]).map((b, i) => mapearBloque(b, String(i + 1)));
}

// ── Parser JSON multi-materia ─────────────────────────────────────────

export function parsearJSONMultiMateria(texto: string): MateriaConBloques[] {
  let data: unknown;
  try {
    data = leerJson(texto);
  } catch {
    throw new Error('El archivo no es JSON válido');
  }
  if (!data || typeof data !== 'object' || !('materias' in data) || !Array.isArray((data as Record<string, unknown>).materias))
    throw new Error('Formato inválido: se esperaba { "materias": [...] }');
  return ((data as Record<string, unknown>).materias as unknown[]).map((m, i) => {
    if (!m || typeof m !== 'object' || !('nombre' in m) || !(m as Record<string, unknown>).nombre)
      throw new Error(`Materia ${i + 1} sin nombre`);
    const mat = m as Record<string, unknown>;
    if (mat.bloques != null && !Array.isArray(mat.bloques)) throw new Error(`Materia "${mat.nombre}": "bloques" tiene que ser una lista`);
    const rawBloques: unknown[] = mat.bloques as unknown[] ?? [];
    const bloques: BloqueHorario[] = rawBloques.map((b, j) => mapearBloque(b, `${i + 1}.${j + 1}`));
    return { id: typeof mat.id === 'string' ? mat.id : '', nombre: String(mat.nombre), numero: typeof mat.numero === 'number' ? mat.numero : 0, bloques,
      ...(Array.isArray(mat.evaluaciones) ? { evaluaciones: mat.evaluaciones as Evaluacion[] } : {}) };
  });
}

/** Un id que no comparte con ningún otro bloque, aunque el mismo horario vaya a varias materias. */

const claveBloque = (b: BloqueHorario) => `${b.fecha}|${b.horaInicio}|${b.horaFin}|${b.tipo}`;

/**
 * Suma a la materia los bloques que no tiene, con ids propios. A los que ya tiene les pone el salón y la nota
 * que traiga el archivo. Misma referencia si no cambia nada.
 */
export function sumarBloques(materia: Materia, bloques: BloqueHorario[]): Materia {
  const actuales = [...(materia.bloques ?? [])];
  const lugar = new Map(actuales.map((b, i) => [claveBloque(b), i]));
  const vistos = new Set<string>();
  let cambio = false;
  for (const b of bloques) {
    const clave = claveBloque(b);
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    const i = lugar.get(clave);
    if (i === undefined) {
      actuales.push({ ...b, id: idNuevo() });
      cambio = true;
      continue;
    }
    const antes = actuales[i];
    const salon = b.salon || antes.salon;
    const descripcion = b.descripcion || antes.descripcion;
    if (salon === antes.salon && descripcion === antes.descripcion) continue;
    actuales[i] = { ...antes, ...(salon ? { salon } : {}), ...(descripcion ? { descripcion } : {}) };
    cambio = true;
  }
  return cambio ? { ...materia, bloques: actuales } : materia;
}

/** Aviso de lo importado que ya estaba: qué se actualizó y qué no se agregó de nuevo. null si todo era nuevo. */
export function avisoRepetidas(antes: Materia, despues: Materia, importadas: number, origen = 'archivo'): string | null {
  const viejos = antes.bloques ?? [];
  const nuevos = despues.bloques ?? [];
  const actualizadas = viejos.filter((b, i) => nuevos[i] !== b).length;
  const repetidas = importadas - (nuevos.length - viejos.length) - actualizadas;
  return [
    actualizadas > 0 && (actualizadas === 1
      ? `1 clase ya estaba cargada: se actualizó con el salón y la nota del ${origen}.`
      : `${actualizadas} clases ya estaban cargadas: se actualizaron con el salón y la nota del ${origen}.`),
    repetidas > 0 && (repetidas === 1
      ? '1 clase ya estaba cargada y no se agregó de nuevo.'
      : `${repetidas} clases ya estaban cargadas y no se agregaron de nuevo.`),
  ].filter(Boolean).join('\n\n') || null;
}

/**
 * A qué materia corresponde una del archivo. Manda el nombre; el número solo desempata entre nombres
 * iguales, porque en otra carrera ese número es de otra materia. Por id se reconoce una renombrada,
 * salvo los `importada_…` de versiones viejas, que se repiten entre carreras.
 */
function materiaDelArchivo(materias: Materia[], imp: MateriaConBloques): Materia | undefined {
  const iguales = materias.filter(m => normTxt(m.nombre) === normTxt(imp.nombre));
  if (iguales.length === 1) return iguales[0];
  if (iguales.length > 1) return iguales.find(m => imp.id !== '' && m.id === imp.id) ?? iguales.find(m => m.numero === imp.numero);
  return imp.id && !imp.id.startsWith('importada_') ? materias.find(m => m.id === imp.id) : undefined;
}

/** El nombre para elegirla de una lista: con el número si hay otra que se llama igual. */
export const nombreEntreMaterias = (m: Materia, materias: Materia[]): string =>
  (materias.some(x => x.id !== m.id && normTxt(x.nombre) === normTxt(m.nombre)) ? `${m.nombre} (N° ${m.numero})` : m.nombre);

/**
 * A qué materia va el horario de un QR. Entre nombres iguales decide el número y, si no viene (QR de versiones
 * viejas), la única en curso. `repetida`: hay varias con ese nombre y no se sabe cuál.
 */
export function materiaDelQr(materias: Materia[], qr: { nombre?: unknown; numero?: unknown }): { materia?: Materia; repetida: boolean } {
  const iguales = materias.filter(m => normTxt(m.nombre) === normTxt(String(qr.nombre ?? '')));
  if (iguales.length <= 1) return { materia: iguales[0], repetida: false };
  const enCurso = iguales.filter(m => m.cursando);
  const materia = iguales.find(m => m.numero === qr.numero) ?? (enCurso.length === 1 ? enCurso[0] : undefined);
  return { materia, repetida: true };
}

/**
 * Junta en una sola las entradas de la misma materia. Una evaluación que está en dos entradas es la misma; dos
 * iguales dentro de una entrada son dos.
 */
export function juntarEntradas(entradas: MateriaConBloques[]): MateriaConBloques {
  if (entradas.length === 1) return entradas[0];
  const clave = (e: Evaluacion) => [e.tipo, normTxt(e.nombre), e.pesoEnMateria, e.tipo === 'simple' ? e.fecha : ''].join('|');
  const evaluaciones: Evaluacion[] = [];
  for (const x of entradas) {
    const quedan = evaluaciones.map(clave);
    for (const e of x.evaluaciones ?? []) {
      const i = quedan.indexOf(clave(e));
      if (i >= 0) quedan.splice(i, 1); else evaluaciones.push(e);
    }
  }
  return { ...entradas[0], bloques: entradas.flatMap(x => x.bloques), evaluaciones };
}

/**
 * Reparte los horarios de un archivo entre las materias. `cambiadas` trae solo las que hay que guardar, y
 * `repetidas`, los nombres que tienen varias materias sin que se sepa cuál es.
 */
export function repartirHorarios(
  materias: Materia[], importadas: MateriaConBloques[],
  sumar: (m: Materia, imp: MateriaConBloques) => Materia = (m, imp) => sumarBloques(m, imp.bloques),
): {
  cambiadas: Materia[]; encontradas: number; sinMateria: string[]; repetidas: string[];
} {
  const deCada = new Map<Materia, MateriaConBloques[]>();
  const sinMateria = new Set<string>();
  const repetidas = new Set<string>();
  for (const imp of importadas) {
    const m = materiaDelArchivo(materias, imp);
    if (m) deCada.set(m, [...(deCada.get(m) ?? []), imp]);
    else (materias.some(x => normTxt(x.nombre) === normTxt(imp.nombre)) ? repetidas : sinMateria).add(imp.nombre);
  }
  // El archivo puede traer la misma materia más de una vez.
  const cambiadas = [...deCada].map(([m, entradas]) => ({ m, despues: sumar(m, juntarEntradas(entradas)) }))
    .filter(x => x.despues !== x.m).map(x => x.despues);
  return { cambiadas, encontradas: deCada.size, sinMateria: [...sinMateria], repetidas: [...repetidas] };
}

// ── Parser ICS ────────────────────────────────────────────────────────

/** Una hora de pared de `zona`, en la hora del dispositivo. */
function aHoraLocal(pared: Date, zona: string): Date | null {
  const i = instanteEnZona(pared, zona);
  return i && new Date(Date.UTC(i.getFullYear(), i.getMonth(), i.getDate(), i.getHours(), i.getMinutes()));
}

/** Momento real de una hora de pared en `zona` ("Europe/Madrid"); null si el dispositivo no conoce esa zona. */
function instanteEnZona(pared: Date, zona: string): Date | null {
  try {
    const formato = new Intl.DateTimeFormat('en-US', {
      timeZone: zona, hour12: false, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric',
    });
    const paredEn = (t: number) => {
      const p = new Map(formato.formatToParts(new Date(t)).map(x => [x.type, Number(x.value)]));
      return Date.UTC(p.get('year')!, p.get('month')! - 1, p.get('day')!, p.get('hour')! % 24, p.get('minute')!);
    };
    let t = pared.getTime();
    // La segunda vuelta corrige los días de cambio de hora.
    for (let i = 0; i < 2; i++) t += pared.getTime() - paredEn(t);
    return isNaN(t) ? null : new Date(t);
  } catch {
    return null;
  }
}

/**
 * Las fechas se manejan como "hora de pared" guardada en los campos UTC de un Date.
 * Si termina en Z es hora universal, y con `zona` (TZID) es la de ese lugar: se pasa a la del dispositivo.
 * `corrimiento` dice cuántos días se movió, y `origen` guarda la hora sin pasar. null si la fecha no existe (31/02).
 */
function parsearFechaICS(valor: string, zona?: string): { fecha: Date; soloDia: boolean; corrimiento: number; origen?: OrigenICS } | null {
  const m = valor.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})\d{0,2}(Z)?)?/);
  if (!m) return null;
  const [, y, mo, d, h, min, z] = m;
  const fecha = new Date(Date.UTC(+y, +mo - 1, +d, +(h ?? 0), +(min ?? 0)));
  if (fecha.getUTCMonth() !== +mo - 1 || fecha.getUTCDate() !== +d || +(h ?? 0) > 23 || +(min ?? 0) > 59) return null;
  const zonaOrigen = z ? 'UTC' : h !== undefined ? zona : undefined;
  const local = zonaOrigen ? aHoraLocal(fecha, zonaOrigen) : null;
  if (!local) return { fecha, soloDia: h === undefined, corrimiento: 0 };
  return { fecha: local, soloDia: false, corrimiento: diaDe(local) - diaDe(fecha), origen: { pared: fecha, zona: zonaOrigen! } };
}

const MS_DIA = 24 * 60 * 60 * 1000;
/** Número de día desde 1970. El día 0 fue jueves. */
const diaDe = (d: Date) => Math.floor(d.getTime() / MS_DIA);
/** 0 = lunes … 6 = domingo. */
const diaSemana = (dia: number) => (((dia + 3) % 7) + 7) % 7;
const DIAS_ICS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];

function isoFromDate(d: Date): string {
  const y = d.getUTCFullYear();
  const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${mo}-${day}`;
}

function tipoDesSummary(summary: string): TipoBloque {
  // Palabras completas: "Derecho Laboral" no es un laboratorio ni "Imparcialidad", un parcial.
  const palabras = normTxt(summary).split(/[^a-z0-9]+/);
  const hay = (re: RegExp) => palabras.some(p => re.test(p));
  if (hay(/^teo(r[a-z]*)?$/)) return 'teorica';
  if (hay(/^(prac|practic[ao]s?|lab|labs|laboratorios?)$/)) return 'practica';
  if (hay(/^(parc|parcial(es)?|exam|exams|examen(es)?)$/)) return 'parcial';
  return 'otro';
}

/** Nombres de los tipos de clase según Ajustes. */
type NombresTipo = Partial<Record<TipoBloque, string>>;

function tipoPorNombre(texto: string, nombres: NombresTipo): TipoBloque | null {
  const n = normTxt(texto);
  const propio = (Object.keys(nombres) as TipoBloque[]).find(t => normTxt(nombres[t] ?? '') === n);
  if (propio) return propio;
  const tipo = tipoDesSummary(texto);
  return tipo !== 'otro' || n === 'otro' ? tipo : null;
}

/**
 * Tipo de un evento. Los que exportó la app lo dicen en la descripción o al final del título: mirar primero
 * el título entero hacía teórica a la práctica de "Teoría de números".
 */
function tipoDeEvento(ev: EventoICS, nombres: NombresTipo): TipoBloque {
  if (ev.tipo !== undefined) return tipoPorNombre(ev.tipo, nombres) ?? 'otro';
  const partes = ev.summary.split(' · ');
  const tipo = (partes.length > 1 ? tipoPorNombre(partes[partes.length - 1], nombres) : null) ?? tipoDesSummary(ev.summary);
  return tipo === 'otro' && !ev.esRecurrente && esPrueba(ev.summary) ? 'parcial' : tipo;
}

/**
 * "Prueba 1", "Final de Física" o "Cálculo - Final". Solo al empezar o después de un separador, y en un evento que no
 * se repite: "Proyecto Final" y "Pruebas de Software" son materias.
 */
const esPrueba = (summary: string): boolean => /(^|[-–—:|·(])\s*(prueba|final)\b/.test(normTxt(summary));

/** Lo que dice la descripción que escribe la app: "Materia: …", "Tipo: …" y la nota de la clase. Vacío si es de otro calendario. */
function datosEscritos(texto: string | null): Pick<EventoICS, 'materia' | 'tipo' | 'descripcion'> {
  const [primera, ...resto] = (texto ?? '').replace(/\\(.)/g, (_, c) => (/n/i.test(c) ? '\n' : c)).split('\n');
  if (primera.startsWith('Evaluación de ')) return { materia: primera.slice(14).trim(), tipo: 'Parcial' };
  if (!primera.startsWith('Materia: ')) return {};
  const i = resto.findIndex(l => l.startsWith('Tipo: '));
  const descripcion = resto.slice(i + 1).join('\n').trim().slice(0, 150);
  return { materia: primera.slice(9).trim(), ...(i >= 0 ? { tipo: resto[i].slice(6) } : {}), ...(descripcion ? { descripcion } : {}) };
}

/** Regla de repetición de un calendario (RRULE): diaria, semanal o mensual. */
interface ReglaICS {
  frecuencia: 'DAILY' | 'WEEKLY' | 'MONTHLY';
  intervalo: number;
  /** Día con el que empieza la semana del calendario (WKST, 0 = lunes): decide qué semanas toca "cada dos". */
  inicioSemana: number;
  /** 0 = lunes. Vacío = el mismo día de la semana que la primera. */
  dias: number[];
  veces?: number;
  hasta?: Date;
  /** Solo mensual: "2TU" (segundo martes, -1 = el último, 0 = todos) y días del mes (-1 = el último). */
  ordinales?: { n: number; dia: number }[];
  diasMes?: number[];
  /** BYMONTH: solo en estos meses (1 a 12). */
  meses?: number[];
  /** Días que se corrió la fecha al pasarla a la hora local. */
  corrimiento?: number;
}

/** Hora escrita en el calendario y su zona, cuando no es la del dispositivo. */
interface OrigenICS { pared: Date; zona: string }

export interface EventoICS {
  dtstart: Date;
  dtend: Date;
  summary: string;
  esRecurrente: boolean;
  /** Tipo de clase, si el calendario lo exportó la app. */
  tipo?: string;
  /** Materia y nota de la clase, si el calendario lo exportó la app. */
  materia?: string;
  descripcion?: string;
  salon?: string;
  regla?: ReglaICS;
  /** Días (desde 1970) en los que la clase no se da o se movió. */
  excluidos?: number[];
  origen?: OrigenICS;
}

function leerRegla(rrule: string | null, corrimiento: number): ReglaICS | undefined {
  if (!rrule) return undefined;
  const partes = new Map(rrule.toUpperCase().split(';').map(p => p.split('=') as [string, string]));
  const frecuencia = partes.get('FREQ');
  if (frecuencia !== 'DAILY' && frecuencia !== 'WEEKLY' && frecuencia !== 'MONTHLY') return undefined;
  const porDia = (partes.get('BYDAY') ?? '').split(',')
    .map(d => ({ n: parseInt(d, 10) || 0, dia: DIAS_ICS.indexOf(d.slice(-2)) })).filter(d => d.dia >= 0);
  const mensual = frecuencia === 'MONTHLY';
  if (['BYSETPOS', 'BYYEARDAY', 'BYWEEKNO', ...(mensual ? [] : ['BYMONTHDAY'])].some(k => partes.has(k))) return undefined;
  const meses = (partes.get('BYMONTH') ?? '').split(',').map(Number).filter(n => n >= 1 && n <= 12);
  const entero = (k: string) => { const n = parseInt(partes.get(k) ?? '', 10); return n > 0 ? n : undefined; };
  const limite = parsearFechaICS(partes.get('UNTIL') ?? '');
  return {
    frecuencia,
    intervalo: entero('INTERVAL') ?? 1,
    // Con hora universal el día también puede cambiar: jueves 01:00Z es miércoles en Uruguay.
    dias: mensual ? [] : porDia.map(d => (d.dia + corrimiento + 7) % 7),
    ...(mensual ? {
      ordinales: porDia,
      diasMes: (partes.get('BYMONTHDAY') ?? '').split(',').map(Number).filter(n => Number.isInteger(n) && n !== 0),
    } : {}),
    ...(meses.length > 0 ? { meses } : {}),
    ...(corrimiento !== 0 ? { corrimiento } : {}),
    inicioSemana: (Math.max(0, DIAS_ICS.indexOf(partes.get('WKST') ?? 'MO')) + corrimiento + 7) % 7,
    veces: entero('COUNT'),
    ...(limite ? { hasta: limite.soloDia ? new Date(limite.fecha.getTime() + MS_DIA - 1) : limite.fecha } : {}),
  };
}

/** Minutos de una duración como "PT1H30M" o "P1D"; null si no se entiende. */
function leerDuracion(v: string | null): number | null {
  const m = v?.match(/^\+?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:\d+S)?)?$/i);
  if (!m) return null;
  const [semanas, dias, horas, minutos] = m.slice(1).map(x => parseInt(x ?? '0', 10));
  return ((semanas * 7 + dias) * 24 + horas) * 60 + minutos;
}

/** El lugar del evento, en un renglón y con el largo que acepta un salón. */
const salonDeICS = (lugar: string | null): string =>
  enUnRenglon((lugar ?? '').replace(/\\([nN,;\\])/g, (_, c) => (/n/i.test(c) ? ' ' : c))).slice(0, 100).trim();

/** Eventos de un calendario que sirven como clases, y qué quedó afuera o entró a medias. */
export function leerICS(texto: string): { eventos: EventoICS[]; avisos: string[] } {
  let sinHorario = 0;
  let sinRepetir = 0;
  let sinFecha = 0;
  const eventos: (EventoICS & { uid: string | null })[] = [];
  const sueltas: typeof eventos = [];
  /** Clases movidas o canceladas: reemplazan a ese día de la serie con el mismo UID. */
  const cambios: { uid: string; dia: number }[] = [];
  // Las líneas largas vienen cortadas y siguen en la próxima, que empieza con un espacio.
  const bloques = texto.replace(/\r?\n[ \t]/g, '').split('BEGIN:VEVENT').slice(1);
  for (const crudo of bloques) {
    // Los recordatorios (VALARM) tienen su propia DURATION.
    const bloque = crudo.split('END:VEVENT')[0].replace(/BEGIN:VALARM[\s\S]*?END:VALARM/g, '');
    const valores = (key: string): string[] =>
      [...bloque.matchAll(new RegExp(`^${escapeRegExp(key)}(?:;(?:"[^"]*"|[^:"\\r\\n])*)?:([^\\r\\n]+)`, 'gm'))].map(m => m[1].trim());
    const getVal = (key: string): string | null => valores(key)[0] ?? null;
    const zonaDe = (key: string): string | undefined =>
      bloque.match(new RegExp(`^${key}(?:;[^:\\r\\n]*)?;TZID="?([^":;\\r\\n]+)`, 'm'))?.[1].trim();
    const fechaDe = (key: string) => parsearFechaICS(getVal(key) ?? '', zonaDe(key));

    const uid = getVal('UID');
    const reemplaza = fechaDe('RECURRENCE-ID');
    if (uid && reemplaza) cambios.push({ uid, dia: diaDe(reemplaza.fecha) });
    if (getVal('STATUS')?.toUpperCase() === 'CANCELLED') continue;

    const inicio = fechaDe('DTSTART');
    if (!inicio) { sinFecha++; continue; }
    const dtstart = inicio.fecha;
    // Un feriado o un congreso de varios días no es una clase: ocuparía el día entero en el horario.
    if (inicio.soloDia) { sinHorario++; continue; }
    // Sin hora de fin ni duración: una hora.
    const minutos = leerDuracion(getVal('DURATION')) ?? 60;
    const dtend = fechaDe('DTEND')?.fecha ?? new Date(dtstart.getTime() + minutos * 60000);
    if (dtend.getTime() <= dtstart.getTime()) continue;
    if (dtend.getTime() - dtstart.getTime() > MS_DIA) { sinHorario++; continue; }

    const regla = leerRegla(getVal('RRULE'), inicio.corrimiento);
    if (!regla && getVal('RRULE')) sinRepetir++;
    const escrito = datosEscritos(getVal('DESCRIPTION'));
    const salon = salonDeICS(getVal('LOCATION'));
    const excluidos = valores('EXDATE').flatMap(v => v.split(','))
      .map(v => parsearFechaICS(v, zonaDe('EXDATE'))).filter(f => f !== null).map(f => diaDe(f.fecha));
    eventos.push({
      uid, dtstart, dtend, summary: getVal('SUMMARY') ?? '', esRecurrente: regla !== undefined,
      ...escrito, ...(salon ? { salon } : {}),
      ...(regla ? { regla } : {}),
      ...(excluidos.length > 0 ? { excluidos } : {}),
      ...(inicio.origen ? { origen: inicio.origen } : {}),
    });
    // Días sueltos que se suman (RDATE). Sin hora, a la misma que la primera.
    for (const v of valores('RDATE').flatMap(x => x.split(','))) {
      const f = parsearFechaICS(v, zonaDe('RDATE'));
      if (!f) { sinFecha++; continue; }
      const desde = f.soloDia ? f.fecha.getTime() + dtstart.getTime() - diaDe(dtstart) * MS_DIA : f.fecha.getTime();
      if (desde === dtstart.getTime() || excluidos.includes(diaDe(new Date(desde)))) continue;
      sueltas.push({
        uid, dtstart: new Date(desde), dtend: new Date(desde + dtend.getTime() - dtstart.getTime()), summary: getVal('SUMMARY') ?? '',
        esRecurrente: false, ...escrito, ...(salon ? { salon } : {}),
      });
    }
  }
  eventos.push(...sueltas.filter(e => !cambios.some(c => c.uid === e.uid && c.dia === diaDe(e.dtstart))));
  const avisos: string[] = [];
  if (sinHorario > 0) avisos.push(sinHorario === 1
    ? '1 evento de todo el día o de varios días no se importó: no es una clase con horario.'
    : `${sinHorario} eventos de todo el día o de varios días no se importaron: no son clases con horario.`);
  if (sinRepetir > 0) avisos.push(sinRepetir === 1
    ? '1 evento se repite de una forma que la app no lee: entra solo la primera vez.'
    : `${sinRepetir} eventos se repiten de una forma que la app no lee: entra solo la primera vez de cada uno.`);
  if (sinFecha > 0) avisos.push(sinFecha === 1
    ? '1 fecha no se importó: no existe en el calendario.'
    : `${sinFecha} fechas no se importaron: no existen en el calendario.`);
  return {
    eventos: eventos.map(({ uid, ...ev }) => {
      const movidos = ev.regla ? cambios.filter(c => c.uid === uid).map(c => c.dia) : [];
      return movidos.length > 0 ? { ...ev, excluidos: [...(ev.excluidos ?? []), ...movidos] } : ev;
    }),
    avisos,
  };
}

const mesDeDia = (dia: number) => { const f = new Date(dia * MS_DIA); return f.getUTCFullYear() * 12 + f.getUTCMonth(); };

/** Si una regla mensual cae ese día. `dia` y `primero` van en la hora del calendario, sin correr. */
function caeEnElMes(regla: ReglaICS, dia: number, primero: number): boolean {
  const f = new Date(dia * MS_DIA);
  const d = f.getUTCDate();
  const ultimo = new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth() + 1, 0)).getUTCDate();
  const { ordinales = [], diasMes = [] } = regla;
  if (diasMes.length > 0 && !diasMes.some(n => (n > 0 ? n : ultimo + 1 + n) === d)) return false;
  if (ordinales.length > 0) {
    return ordinales.some(o => o.dia === diaSemana(dia)
      && (o.n === 0 || (o.n > 0 ? Math.ceil(d / 7) === o.n : Math.ceil((ultimo + 1 - d) / 7) === -o.n)));
  }
  return diasMes.length > 0 || d === new Date(primero * MS_DIA).getUTCDate();
}

/** Comienzo de cada clase de un evento, hasta `semanas` semanas desde la primera. */
function comienzosDeEvento(ev: EventoICS, semanas: number): Date[] {
  const primero = diaDe(ev.dtstart);
  const { regla, origen } = ev;
  if (!regla) return [ev.dtstart];
  // Cada una se pasa a la hora local por separado: con el cambio de hora del otro país, la diferencia no es la misma.
  const comienzo = (dia: number): Date => {
    const corrido = (dia - primero) * MS_DIA;
    return (origen && aHoraLocal(new Date(origen.pared.getTime() + corrido), origen.zona)) ?? new Date(ev.dtstart.getTime() + corrido);
  };
  const dias = regla.dias.length > 0 ? regla.dias : regla.frecuencia === 'WEEKLY' ? [diaSemana(primero)] : null;
  const inicioSemana = primero - (diaSemana(primero) - regla.inicioSemana + 7) % 7;
  const out: Date[] = [];
  let veces = 0;
  for (let dia = primero; dia < primero + semanas * 7; dia++) {
    const corrido = regla.corrimiento ?? 0;
    const pasos = regla.frecuencia === 'WEEKLY' ? Math.floor((dia - inicioSemana) / 7)
      : regla.frecuencia === 'MONTHLY' ? mesDeDia(dia - corrido) - mesDeDia(primero - corrido) : dia - primero;
    // La primera cuenta siempre, aunque no caiga en los días de la regla.
    if (dia !== primero && (pasos % regla.intervalo !== 0 || (dias && !dias.includes(diaSemana(dia)))
      || (regla.meses && !regla.meses.includes(new Date((dia - corrido) * MS_DIA).getUTCMonth() + 1))
      || (regla.frecuencia === 'MONTHLY' && !caeEnElMes(regla, dia - corrido, primero - corrido)))) continue;
    if (regla.veces !== undefined && veces >= regla.veces) break;
    veces++;
    const inicio = comienzo(dia);
    if (regla.hasta && inicio.getTime() > regla.hasta.getTime()) break;
    if (!ev.excluidos?.includes(diaDe(inicio))) out.push(inicio);
  }
  return out;
}

/** Eventos de un calendario, con sus avisos ya mostrados. Vacío si no hay nada para importar. */
export function eventosDeCalendario(texto: string, avisar: (titulo: string, detalle: string) => void): EventoICS[] {
  const { eventos, avisos } = leerICS(texto);
  if (eventos.length === 0) avisar('Sin clases', avisos.join('\n\n') || 'No se encontraron eventos en el archivo ICS.');
  else if (avisos.length > 0) avisar('Revisá el calendario', avisos.join('\n\n'));
  return eventos;
}

/** Cuántas semanas repetir los eventos recurrentes (1 a 52), o el texto de qué está mal. */
export function semanasDeTexto(texto: string): number | string {
  const n = parseInt(texto, 10);
  if (isNaN(n) || n < 1) return 'Ingresá un número mayor a 0.';
  return n > 52 ? 'El máximo permitido es 52 semanas.' : n;
}

export function expandirEventosICS(eventos: EventoICS[], semanas: number, nombres: NombresTipo = {}): BloqueHorario[] {
  const bloques: BloqueHorario[] = [];
  for (const ev of eventos) {
    const duracion = Math.round((ev.dtend.getTime() - ev.dtstart.getTime()) / 60000);
    const tipo = tipoDeEvento(ev, nombres);
    const agregar = (dia: number, desde: number, hasta: number) => bloques.push({
      id: `${Date.now()}_${bloques.length}`,
      fecha: isoFromDate(new Date(dia * MS_DIA)),
      horaInicio: desde,
      horaFin: hasta,
      tipo,
      ...(ev.salon ? { salon: ev.salon } : {}),
      ...(ev.descripcion ? { descripcion: ev.descripcion } : {}),
    });
    for (const inicio of comienzosDeEvento(ev, semanas)) {
      const dia = diaDe(inicio);
      const horaInicio = inicio.getUTCHours() * 60 + inicio.getUTCMinutes();
      const fin = horaInicio + duracion;
      agregar(dia, horaInicio, Math.min(MINUTOS_DIA, fin));
      // Si pasa la medianoche, lo que queda va en el día siguiente.
      if (fin > MINUTOS_DIA) agregar(dia + 1, 0, fin - MINUTOS_DIA);
    }
  }
  return bloques;
}

// ── Serializers JSON ──────────────────────────────────────────────────

export function exportarJSONMateria(materia: Materia): string {
  return JSON.stringify({
    nombre: materia.nombre,
    // Desempata al leer el QR si hay dos materias con el mismo nombre.
    numero: materia.numero,
    bloques: (materia.bloques ?? []).map(({ id: _id, ...b }) => b),
  }, null, 2);
}

/** Sin nota ni id: el horario se suele compartir. Un grupo va entero para que cada prueba siga valiendo lo mismo. */
function evaluacionesParaCompartir(evaluaciones: Evaluacion[]): object[] {
  const limpia = ({ id: _id, nota: _nota, ocultarCuentaRegresiva: _o, ...resto }: any) => resto;
  return evaluaciones
    .filter(e => (e.tipo === 'grupo' ? e.subEvaluaciones.some(s => s.fecha) : e.fecha))
    .map(e => (e.tipo === 'grupo' ? { ...limpia(e), subEvaluaciones: e.subEvaluaciones.map(limpia) } : limpia(e)));
}

export function exportarJSONMultiMateria(materias: Materia[], incluirEvaluaciones = false): string {
  return JSON.stringify({
    materias: materias.map(m => ({
      nombre: m.nombre,
      // Desempata al importar si hay dos materias con el mismo nombre.
      numero: m.numero,
      bloques: (m.bloques ?? []).map(({ id: _id, ...b }) => b),
      ...(incluirEvaluaciones ? { evaluaciones: evaluacionesParaCompartir(m.evaluaciones) } : {}),
    })),
  }, null, 2);
}

// ── Ejemplos descargables ─────────────────────────────────────────────

export function generarEjemploCSV(): string {
  return [
    'fecha,horaInicio,horaFin,tipo,salon',
    '15/03/2026,08:00,10:00,Teorica,Aula 3',
    '17/03/2026,14:00,16:00,Practica,',
    '25/03/2026,09:00,11:00,Otro,',
  ].join('\n');
}

export function generarEjemploJSONMateria(): string {
  return JSON.stringify({
    nombre: 'Cálculo I',
    bloques: [
      { fecha: '2026-03-15', horaInicio: 480, horaFin: 600, tipo: 'teorica', salon: 'Aula 3', descripcion: 'Repaso del tema 3' },
      { fecha: '2026-03-17', horaInicio: 840, horaFin: 960, tipo: 'practica' },
    ],
  }, null, 2);
}

export function generarPromptHorario(config: Config): string {
  return `Usando la información que te proporcione sobre los horarios de las diferentes materias, crea un archivo .json con la siguiente estructura exacta:

{
  "materias": [
    {
      "nombre": "Nombre de la materia",
      "bloques": [
        {
          "fecha": "YYYY-MM-DD",
          "horaInicio": 480,
          "horaFin": 600,
          "tipo": "teorica",
          "salon": "Aula 3",
          "descripcion": "Repaso del tema 3"
        }
      ]
    }
  ]
}

Reglas:
- "fecha": formato ISO YYYY-MM-DD (ej: "2026-03-15")
- "horaInicio" y "horaFin": minutos desde las 00:00 (ej: 480 = 8:00, 600 = 10:00, 720 = 12:00)
- "tipo": usá exactamente uno de estos valores:
  - "teorica"  → para clases de tipo ${nombreTipo(config, 'teorica')}
  - "practica" → para clases de tipo ${nombreTipo(config, 'practica')}
  - "otro"     → para cualquier otro tipo (${nombreTipo(config, 'otro')})
- "salon" (opcional): nombre del salón o aula donde ocurre la clase (ej: "Aula 3", "Lab 201"). Omitilo si no está disponible.
- "descripcion" (opcional): nota libre de hasta 150 caracteres sobre esa clase (ej: tema a ver, qué llevar). Omitila si no hay nada que aclarar.
- No uses "parcial" como tipo de bloque; los exámenes y evaluaciones se registran aparte desde la sección Evaluaciones.

Pasame solamente el .json para descargar, sin explicaciones adicionales.`;
}

// ── I/O de archivos ───────────────────────────────────────────────────

async function leerArchivoTauri(tipos: string[]): Promise<string | null> {
  const { open } = await import('@tauri-apps/plugin-dialog');
  const { leerTextoEscritorio } = await import('./textoArchivoEscritorio');
  const extensions: string[] = [];
  if (tipos.some(t => t.includes('json'))) extensions.push('json');
  if (tipos.some(t => t.includes('csv') || t.includes('plain'))) extensions.push('csv', 'txt');
  if (tipos.some(t => t.includes('calendar'))) extensions.push('ics');
  if (tipos.includes('*/*') || extensions.length === 0) extensions.push('json', 'csv', 'txt', 'ics');
  const ruta = await open({ multiple: false, filters: [{ name: 'Archivo', extensions }] });
  if (!ruta || typeof ruta !== 'string') return null;
  return leerTextoEscritorio(ruta);
}

async function compartirArchivoTauri(nombre: string, contenido: string): Promise<void> {
  const { save } = await import('@tauri-apps/plugin-dialog');
  const { writeTextFile } = await import('@tauri-apps/plugin-fs');
  const ext = nombre.includes('.') ? nombre.split('.').pop()! : 'json';
  const ruta = await save({
    defaultPath: nombre,
    filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
  });
  if (ruta) await writeTextFile(ruta, contenido);
}

export const ARCHIVO_VACIO = 'El archivo está vacío. Elegí otro o generalo de nuevo.';

/** null si se canceló; un archivo vacío es un error, para que no parezca que no pasó nada. */
export async function leerArchivo(tipos: string[]): Promise<string | null> {
  const texto = await elegirArchivo(tipos);
  if (texto !== null && !texto.trim()) throw new Error(ARCHIVO_VACIO);
  return texto;
}

async function elegirArchivo(tipos: string[]): Promise<string | null> {
  if (isTauri()) return leerArchivoTauri(tipos);
  const resultado = await DocumentPicker.getDocumentAsync({ type: tipos });
  if (resultado.canceled) return null;
  if (!resultado.assets || resultado.assets.length === 0) return null;
  const uri = resultado.assets[0].uri;
  let texto: string;
  if (Platform.OS === 'web') {
    try {
      const response = await fetch(uri);
      texto = await leerTextoBlob(await response.blob());
    } catch (e) {
      throw new Error('No se pudo leer el archivo seleccionado.');
    }
  } else {
    texto = await leerTextoTelefono(FileSystem.readAsStringAsync, uri);
  }
  if (texto.length > MAX_ARCHIVO) {
    throw new Error('El archivo es demasiado grande (máximo 5 MB).');
  }
  return texto;
}

export async function compartirArchivo(
  nombre: string,
  contenido: string,
  mimeType: string,
): Promise<void> {
  if (isTauri()) return compartirArchivoTauri(nombre, contenido);
  if (Platform.OS === 'web') {
    const blob = new Blob([contenido], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nombre;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return;
  }
  const ruta = (FileSystem.documentDirectory ?? '') + nombre;
  await FileSystem.writeAsStringAsync(ruta, contenido, {
    encoding: FileSystem.EncodingType.UTF8,
  });
  await Sharing.shareAsync(ruta, { mimeType, dialogTitle: `Exportar ${nombre}` });
}

/** Las cinco primeras filas y todas las que tienen un error: esas no se importan y hay que verlas. */
export function filasDeVistaPrevia(filas: FilaParseada[]): FilaParseada[] {
  return filas.filter((f, i) => i < 5 || !!f.error);
}

/** Por qué no se ven las clases recién importadas de estas materias; '' si no hay ninguna. */
export const avisoSinCursar = (nombres: string[], cursando: string): string => (nombres.length === 0 ? ''
  : `Horarios muestra solo las materias en "${cursando}". Para ver estas clases, marcá: ${nombres.join(', ')}.`);

/** Qué decir después de importar clases. `sinCursar`: materias elegidas que no están en curso. */
export function textoImportados(total: number, conError: number, sinCursar: string[], cursando = 'Cursando'): { titulo: string; texto: string } {
  const partes = [total > 0
    ? `${contar(total, 'bloque agregado', 'bloques agregados')}.`
    : 'Esas clases ya estaban en el horario.'];
  if (conError > 0) {
    partes.push(conError === 1 ? '1 fila no se importó porque tenía errores.' : `${conError} filas no se importaron porque tenían errores.`);
  }
  if (total > 0 && sinCursar.length > 0) partes.push(avisoSinCursar(sinCursar, cursando));
  return { titulo: total === 0 ? 'No hay nada nuevo' : conError > 0 ? 'Importado en parte' : 'Importado', texto: partes.join('\n\n') };
}
