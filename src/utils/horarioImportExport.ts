import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { BloqueHorario, Config, Materia, TipoBloque } from '../types';
import { isTauri } from './platform';
import { leerBloque, MINUTOS_DIA, problemaDeBloque } from './bloques';
import { esIsoValida } from './calendario';

// ── Helpers internos ──────────────────────────────────────────────────

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normTxt(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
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
  s = s.trim();
  const m1 = s.match(/^(\d{1,2}):(\d{2})$/);
  if (m1) {
    const h = parseInt(m1[1], 10), min = parseInt(m1[2], 10);
    return h > 23 || min > 59 ? null : h * 60 + min;
  }
  const m2 = s.match(/^(\d{1,2})$/);
  if (m2) { const h = parseInt(m2[1], 10); return h > 23 ? null : h * 60; }
  return null;
}

const DIA_DELANTE = /^\s*(lun(es)?|mar(tes)?|mi[eé](rcoles)?|jue(ves)?|vie(rnes)?|s[aá]b(ado)?|dom(ingo)?)[.\s,;]+(?=\d)/i;

function parsearFechaFlex(s: string): string | null {
  s = s.trim().replace(DIA_DELANTE, '');
  const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{4}))?$/);
  // asume DD/MM (convención local); sin año, el actual
  const iso = m ? `${m[3] ?? new Date().getFullYear()}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : s;
  return esIsoValida(iso) ? iso : null;
}

// ── Tipos exportados ──────────────────────────────────────────────────

export interface FilaParseada {
  raw: string;
  fecha?: string;
  horaInicio?: number;
  horaFin?: number;
  tipo?: TipoBloque;
  error?: string;
}

export interface MateriaConBloques {
  id: string;
  nombre: string;
  numero: number;
  bloques: BloqueHorario[];
}

// ── Parser CSV / texto pegado ─────────────────────────────────────────

export function parsearCSV(texto: string): FilaParseada[] {
  // "Lunes 10/03/2026": el día de la semana sobra y, separado por espacios, corría las columnas.
  const lineas = texto.trim().split('\n').filter(l => l.trim()).map(l => l.replace(DIA_DELANTE, ''));
  if (!lineas.length) return [];

  const sep = lineas[0].includes('\t') ? '\t'
    : lineas[0].includes(';') ? ';'
    : lineas[0].includes(',') ? ','
    : ' ';

  // Encabezado: por el nombre de la primera columna, o una fila sin ningún número.
  // Cualquier otra primera fila es un dato, y si no se entiende se muestra el error.
  const primeraCelda = normTxt(lineas[0].split(sep)[0]);
  const esHeader = ['fecha', 'dia', 'date', 'day', 'evento'].includes(primeraCelda) || !/\d/.test(lineas[0]);
  const dataLineas = esHeader ? lineas.slice(1) : lineas;

  return dataLineas.map(linea => {
    const cols = linea.split(sep).map(c => c.trim()).filter(c => c);
    if (cols.length < 2) return { raw: linea, error: 'Pocas columnas' };

    const fecha = parsearFechaFlex(cols[0]);
    if (!fecha) return { raw: linea, error: `Fecha inválida: "${cols[0]}"` };

    let horaInicio: number | null = null;
    let horaFin: number | null = null;
    let tipoStr = '';

    const rangoMatch = cols[1].match(/^(\d{1,2}:\d{2})\s*[-–]\s*(\d{1,2}:\d{2})$/);
    if (rangoMatch) {
      horaInicio = parsearHoraFlex(rangoMatch[1]);
      horaFin    = parsearHoraFlex(rangoMatch[2]);
      tipoStr    = cols[2] ?? '';
    } else {
      horaInicio = parsearHoraFlex(cols[1]);
      horaFin    = cols[2] ? parsearHoraFlex(cols[2]) : null;
      tipoStr    = cols[3] ?? '';
    }

    if (horaInicio === null) return { raw: linea, error: `Hora inicio inválida: "${cols[1]}"` };
    if (horaFin === null)    return { raw: linea, error: `Hora fin inválida: "${cols[2] ?? ''}"` };
    if (horaFin <= horaInicio) return { raw: linea, error: 'La hora de fin debe ser posterior al inicio' };

    return { raw: linea, fecha, horaInicio, horaFin, tipo: parsearTipoTabla(tipoStr || 'otro') };
  });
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
    data = JSON.parse(texto);
  } catch {
    throw new Error('El archivo no es JSON válido');
  }
  if (!data || typeof data !== 'object') throw new Error('JSON inválido');
  const bloques: unknown[] = Array.isArray(data) ? data : ((data as Record<string, unknown>).bloques as unknown[] ?? []);
  return (bloques as unknown[]).map((b, i) => mapearBloque(b, String(i + 1)));
}

// ── Parser JSON multi-materia ─────────────────────────────────────────

export function parsearJSONMultiMateria(texto: string): MateriaConBloques[] {
  let data: unknown;
  try {
    data = JSON.parse(texto);
  } catch {
    throw new Error('El archivo no es JSON válido');
  }
  if (!data || typeof data !== 'object' || !('materias' in data) || !Array.isArray((data as Record<string, unknown>).materias))
    throw new Error('Formato inválido: se esperaba { "materias": [...] }');
  return ((data as Record<string, unknown>).materias as unknown[]).map((m, i) => {
    if (!m || typeof m !== 'object' || !('nombre' in m) || !(m as Record<string, unknown>).nombre)
      throw new Error(`Materia ${i + 1} sin nombre`);
    const mat = m as Record<string, unknown>;
    const rawBloques: unknown[] = Array.isArray(mat.bloques) ? mat.bloques : [];
    const bloques: BloqueHorario[] = rawBloques.map((b, j) => mapearBloque(b, `${i + 1}.${j + 1}`));
    return { id: typeof mat.id === 'string' ? mat.id : '', nombre: String(mat.nombre), numero: typeof mat.numero === 'number' ? mat.numero : 0, bloques };
  });
}

/** Un id que no comparte con ningún otro bloque, aunque el mismo horario vaya a varias materias. */
export const idBloqueNuevo = (): string => `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

const claveBloque = (b: BloqueHorario) => `${b.fecha}|${b.horaInicio}|${b.horaFin}|${b.tipo}`;

/** Suma a la materia los bloques que no tiene, con ids propios. Misma referencia si no hay nada nuevo. */
export function sumarBloques(materia: Materia, bloques: BloqueHorario[]): Materia {
  const vistos = new Set((materia.bloques ?? []).map(claveBloque));
  const nuevos: BloqueHorario[] = [];
  for (const b of bloques) {
    if (vistos.has(claveBloque(b))) continue;
    vistos.add(claveBloque(b));
    nuevos.push({ ...b, id: idBloqueNuevo() });
  }
  return nuevos.length > 0 ? { ...materia, bloques: [...(materia.bloques ?? []), ...nuevos] } : materia;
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

/** Reparte los horarios de un archivo entre las materias. `cambiadas` trae solo las que hay que guardar. */
export function repartirHorarios(materias: Materia[], importadas: MateriaConBloques[]): {
  cambiadas: Materia[]; encontradas: number; sinMateria: string[];
} {
  const actuales = new Map<string, Materia>();
  const encontradas = new Set<string>();
  const sinMateria: string[] = [];
  for (const imp of importadas) {
    const m = materiaDelArchivo(materias, imp);
    if (!m) { if (!sinMateria.includes(imp.nombre)) sinMateria.push(imp.nombre); continue; }
    encontradas.add(m.id);
    // Sobre lo ya sumado: el archivo puede traer la misma materia más de una vez.
    const antes = actuales.get(m.id) ?? m;
    const despues = sumarBloques(antes, imp.bloques);
    if (despues !== antes) actuales.set(m.id, despues);
  }
  return { cambiadas: [...actuales.values()], encontradas: encontradas.size, sinMateria };
}

// ── Parser ICS ────────────────────────────────────────────────────────

/**
 * Las fechas se manejan como "hora de pared" guardada en los campos UTC de un Date.
 * Si termina en Z es hora universal y se pasa a la del dispositivo; `corrimiento` dice cuántos días se movió.
 */
function parsearFechaICS(valor: string): { fecha: Date; soloDia: boolean; corrimiento: number } | null {
  const m = valor.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})\d{0,2}(Z)?)?/);
  if (!m) return null;
  const [, y, mo, d, h, min, z] = m;
  const fecha = new Date(Date.UTC(+y, +mo - 1, +d, +(h ?? 0), +(min ?? 0)));
  if (!z) return { fecha, soloDia: h === undefined, corrimiento: 0 };
  const local = new Date(Date.UTC(fecha.getFullYear(), fecha.getMonth(), fecha.getDate(), fecha.getHours(), fecha.getMinutes()));
  return { fecha: local, soloDia: false, corrimiento: diaDe(local) - diaDe(fecha) };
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
  const n = normTxt(summary);
  if (/teor/.test(n)) return 'teorica';
  if (/prac|lab/.test(n)) return 'practica';
  if (/parc|exam/.test(n)) return 'parcial';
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
  return (partes.length > 1 ? tipoPorNombre(partes[partes.length - 1], nombres) : null) ?? tipoDesSummary(ev.summary);
}

/** Lo que dice la descripción que escribe la app ("Materia: …", "Tipo: …"); undefined si es de otro calendario. */
function tipoEscrito(descripcion: string | null): string | undefined {
  if (!descripcion) return undefined;
  if (descripcion.startsWith('Evaluación de ')) return 'Parcial';
  if (!descripcion.startsWith('Materia: ')) return undefined;
  const linea = descripcion.split(/\\n/i).find(l => l.startsWith('Tipo: '));
  return linea?.slice(6).replace(/\\(.)/g, '$1');
}

/** Regla de repetición de un calendario (RRULE): diaria, semanal o mensual. */
interface ReglaICS {
  frecuencia: 'DAILY' | 'WEEKLY' | 'MONTHLY';
  intervalo: number;
  /** 0 = lunes. Vacío = el mismo día de la semana que la primera. */
  dias: number[];
  veces?: number;
  hasta?: Date;
  /** Solo mensual: "2TU" (segundo martes, -1 = el último, 0 = todos) y días del mes (-1 = el último). */
  ordinales?: { n: number; dia: number }[];
  diasMes?: number[];
  /** Solo mensual: días que se corrió la fecha al pasarla a la hora local. */
  corrimiento?: number;
}

export interface EventoICS {
  dtstart: Date;
  dtend: Date;
  summary: string;
  esRecurrente: boolean;
  /** Tipo de clase, si el calendario lo exportó la app. */
  tipo?: string;
  regla?: ReglaICS;
  /** Días (desde 1970) en los que la clase no se da o se movió. */
  excluidos?: number[];
}

function leerRegla(rrule: string | null, corrimiento: number): ReglaICS | undefined {
  if (!rrule) return undefined;
  const partes = new Map(rrule.toUpperCase().split(';').map(p => p.split('=') as [string, string]));
  const frecuencia = partes.get('FREQ');
  if (frecuencia !== 'DAILY' && frecuencia !== 'WEEKLY' && frecuencia !== 'MONTHLY') return undefined;
  const porDia = (partes.get('BYDAY') ?? '').split(',')
    .map(d => ({ n: parseInt(d, 10) || 0, dia: DIAS_ICS.indexOf(d.slice(-2)) })).filter(d => d.dia >= 0);
  const mensual = frecuencia === 'MONTHLY';
  if (mensual && partes.has('BYSETPOS')) return undefined;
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
      corrimiento,
    } : {}),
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

export function extraerEventosICS(texto: string): EventoICS[] {
  return leerICS(texto).eventos;
}

/** Eventos de un calendario que sirven como clases, y qué quedó afuera o entró a medias. */
export function leerICS(texto: string): { eventos: EventoICS[]; avisos: string[] } {
  let sinHorario = 0;
  let sinRepetir = 0;
  const eventos: (EventoICS & { uid: string | null })[] = [];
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

    const uid = getVal('UID');
    const reemplaza = parsearFechaICS(getVal('RECURRENCE-ID') ?? '');
    if (uid && reemplaza) cambios.push({ uid, dia: diaDe(reemplaza.fecha) });
    if (getVal('STATUS')?.toUpperCase() === 'CANCELLED') continue;

    const inicio = parsearFechaICS(getVal('DTSTART') ?? '');
    if (!inicio) continue;
    const dtstart = inicio.fecha;
    // Un feriado o un congreso de varios días no es una clase: ocuparía el día entero en el horario.
    if (inicio.soloDia) { sinHorario++; continue; }
    // Sin hora de fin ni duración: una hora.
    const minutos = leerDuracion(getVal('DURATION')) ?? 60;
    const dtend = parsearFechaICS(getVal('DTEND') ?? '')?.fecha ?? new Date(dtstart.getTime() + minutos * 60000);
    if (dtend.getTime() <= dtstart.getTime()) continue;
    if (dtend.getTime() - dtstart.getTime() > MS_DIA) { sinHorario++; continue; }

    const regla = leerRegla(getVal('RRULE'), inicio.corrimiento);
    if (!regla && getVal('RRULE')) sinRepetir++;
    const tipo = tipoEscrito(getVal('DESCRIPTION'));
    const excluidos = valores('EXDATE').flatMap(v => v.split(','))
      .map(v => parsearFechaICS(v)).filter(f => f !== null).map(f => diaDe(f.fecha));
    eventos.push({
      uid, dtstart, dtend, summary: getVal('SUMMARY') ?? '', esRecurrente: regla !== undefined,
      ...(tipo !== undefined ? { tipo } : {}),
      ...(regla ? { regla } : {}),
      ...(excluidos.length > 0 ? { excluidos } : {}),
    });
  }
  const avisos: string[] = [];
  if (sinHorario > 0) avisos.push(sinHorario === 1
    ? '1 evento de todo el día o de varios días no se importó: no es una clase con horario.'
    : `${sinHorario} eventos de todo el día o de varios días no se importaron: no son clases con horario.`);
  if (sinRepetir > 0) avisos.push(sinRepetir === 1
    ? '1 evento se repite de una forma que la app no lee: entra solo la primera vez.'
    : `${sinRepetir} eventos se repiten de una forma que la app no lee: entra solo la primera vez de cada uno.`);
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

/** Días en los que cae un evento, hasta `semanas` semanas desde el primero. */
function diasDeEvento(ev: EventoICS, semanas: number): number[] {
  const primero = diaDe(ev.dtstart);
  const { regla } = ev;
  if (!regla) return [primero];
  const dias = regla.dias.length > 0 ? regla.dias : regla.frecuencia === 'WEEKLY' ? [diaSemana(primero)] : null;
  const lunes = primero - diaSemana(primero);
  const out: number[] = [];
  let veces = 0;
  for (let dia = primero; dia < primero + semanas * 7; dia++) {
    if (regla.hasta && ev.dtstart.getTime() + (dia - primero) * MS_DIA > regla.hasta.getTime()) break;
    const corrido = regla.corrimiento ?? 0;
    const pasos = regla.frecuencia === 'WEEKLY' ? Math.floor((dia - lunes) / 7)
      : regla.frecuencia === 'MONTHLY' ? mesDeDia(dia - corrido) - mesDeDia(primero - corrido) : dia - primero;
    // La primera cuenta siempre, aunque no caiga en los días de la regla.
    if (dia !== primero && (pasos % regla.intervalo !== 0 || (dias && !dias.includes(diaSemana(dia)))
      || (regla.frecuencia === 'MONTHLY' && !caeEnElMes(regla, dia - corrido, primero - corrido)))) continue;
    if (regla.veces !== undefined && veces >= regla.veces) break;
    veces++;
    if (!ev.excluidos?.includes(dia)) out.push(dia);
  }
  return out;
}

export function expandirEventosICS(eventos: EventoICS[], semanas: number, nombres: NombresTipo = {}): BloqueHorario[] {
  const bloques: BloqueHorario[] = [];
  for (const ev of eventos) {
    const horaInicio = ev.dtstart.getUTCHours() * 60 + ev.dtstart.getUTCMinutes();
    const duracion = Math.round((ev.dtend.getTime() - ev.dtstart.getTime()) / 60000);
    const tipo = tipoDeEvento(ev, nombres);
    const agregar = (dia: number, desde: number, hasta: number) => bloques.push({
      id: `${Date.now()}_${bloques.length}`,
      fecha: isoFromDate(new Date(dia * MS_DIA)),
      horaInicio: desde,
      horaFin: hasta,
      tipo,
    });
    for (const dia of diasDeEvento(ev, semanas)) {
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
    bloques: (materia.bloques ?? []).map(({ id: _id, ...b }) => b),
  }, null, 2);
}

export function exportarJSONMultiMateria(materias: Materia[]): string {
  return JSON.stringify({
    materias: materias.map(m => ({
      nombre: m.nombre,
      // Desempata al importar si hay dos materias con el mismo nombre.
      numero: m.numero,
      bloques: (m.bloques ?? []).map(({ id: _id, ...b }) => b),
    })),
  }, null, 2);
}

// ── Ejemplos descargables ─────────────────────────────────────────────

export function generarEjemploCSV(): string {
  return [
    'fecha,horaInicio,horaFin,tipo',
    '15/03/2026,08:00,10:00,Teorica',
    '17/03/2026,14:00,16:00,Practica',
    '25/03/2026,09:00,11:00,Parcial',
  ].join('\n');
}

export function generarEjemploTexto(): string {
  return [
    'fecha\thoraInicio\thoraFin\ttipo',
    '15/03/2026\t08:00\t10:00\tTeorica',
    '17/03/2026\t14:00\t16:00\tPractica',
    '25/03/2026\t09:00\t11:00\tParcial',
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
  - "teorica"  → para clases de tipo ${config.labelTeorica}
  - "practica" → para clases de tipo ${config.labelPractica}
  - "otro"     → para cualquier otro tipo (${config.labelOtro})
- "salon" (opcional): nombre del salón o aula donde ocurre la clase (ej: "Aula 3", "Lab 201"). Omitilo si no está disponible.
- "descripcion" (opcional): nota libre de hasta 150 caracteres sobre esa clase (ej: tema a ver, qué llevar). Omitila si no hay nada que aclarar.
- No uses "parcial" como tipo de bloque; los exámenes y evaluaciones se registran aparte desde la sección Evaluaciones.

Pasame solamente el .json para descargar, sin explicaciones adicionales.`;
}

export function generarEjemploJSON(): string {
  return JSON.stringify({
    materias: [
      {
        nombre: 'Cálculo I',
        bloques: [
          { fecha: '2026-03-15', horaInicio: 480, horaFin: 600, tipo: 'teorica', salon: 'Aula 3', descripcion: 'Repaso del tema 3' },
          { fecha: '2026-03-17', horaInicio: 840, horaFin: 960, tipo: 'practica' },
        ],
      },
      {
        nombre: 'Física II',
        bloques: [
          { fecha: '2026-03-16', horaInicio: 600, horaFin: 720, tipo: 'teorica' },
        ],
      },
    ],
  }, null, 2);
}

// ── I/O de archivos ───────────────────────────────────────────────────

async function leerArchivoTauri(tipos: string[]): Promise<string | null> {
  const { open } = await import('@tauri-apps/plugin-dialog');
  const { readTextFile } = await import('@tauri-apps/plugin-fs');
  const extensions: string[] = [];
  if (tipos.some(t => t.includes('json'))) extensions.push('json');
  if (tipos.some(t => t.includes('csv') || t.includes('plain'))) extensions.push('csv', 'txt');
  if (tipos.some(t => t.includes('calendar'))) extensions.push('ics');
  if (tipos.includes('*/*') || extensions.length === 0) extensions.push('json', 'csv', 'txt', 'ics');
  const ruta = await open({ multiple: false, filters: [{ name: 'Archivo', extensions }] });
  if (!ruta || typeof ruta !== 'string') return null;
  return readTextFile(ruta);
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

const MAX_ARCHIVO_CHARS = 5 * 1024 * 1024; // 5 MB en caracteres

export async function leerArchivo(tipos: string[]): Promise<string | null> {
  if (isTauri()) return leerArchivoTauri(tipos);
  const resultado = await DocumentPicker.getDocumentAsync({ type: tipos });
  if (resultado.canceled) return null;
  if (!resultado.assets || resultado.assets.length === 0) return null;
  const uri = resultado.assets[0].uri;
  let texto: string;
  if (Platform.OS === 'web') {
    try {
      const response = await fetch(uri);
      texto = await response.text();
    } catch (e) {
      throw new Error('No se pudo leer el archivo seleccionado.');
    }
  } else {
    texto = await FileSystem.readAsStringAsync(uri);
  }
  if (texto.length > MAX_ARCHIVO_CHARS) {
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
