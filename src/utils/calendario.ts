/**
 * Fechas del SelectorFecha (punto 1). Todo en hora local y con fechas ISO 'YYYY-MM-DD'
 * (sin zonas horarias: se arma la fecha a las 12:00 para que el horario de verano no la corra de día).
 */
import { fechaLocal } from './zonaHoraria';

export const MESES_LARGO = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];
export const DIAS_CORTO = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

export type PrimerDia = 'lunes' | 'domingo';

export function isoAFecha(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12);
}

export function fechaAIso(f: Date): string {
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;
}

/** 00:00 de ese día, en hora local. */
export function inicioDelDia(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function hoyIso(ahora: Date = fechaLocal()): string {
  return fechaAIso(ahora);
}

export function esIsoValida(iso: string | undefined | null): iso is string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const f = isoAFecha(iso);
  return fechaAIso(f) === iso;
}

/**
 * Día y mes escritos sin año -> ISO, con el año que quede más cerca de `referencia`: así una clase de
 * enero no vuelve al año anterior por editarla en diciembre. null si ese día no existe.
 */
export function fechaCercana(dia: number, mes: number, referencia: string): string | null {
  const dos = (n: number) => String(n).padStart(2, '0');
  const base = isoAFecha(referencia).getTime();
  const anio = parseInt(referencia.slice(0, 4), 10);
  const distancia = (iso: string) => Math.abs(isoAFecha(iso).getTime() - base);
  return [anio, anio - 1, anio + 1]
    .map(a => `${a}-${dos(mes)}-${dos(dia)}`)
    .filter(esIsoValida)
    .sort((a, b) => distancia(a) - distancia(b))[0] ?? null;
}

/** "DD/MM/AAAA" -> ISO; null si está incompleta o ese día no existe. */
export function fechaDeTexto(texto: string): string | null {
  const m = texto.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  const iso = m ? `${m[3]}-${m[2]}-${m[1]}` : null;
  return esIsoValida(iso) ? iso : null;
}

/** Pone las barras mientras se escribe una fecha: "0102" -> "01/02", "5/1" -> "05/1", "2027-01-05" -> "05/01/2027". */
export function escribirFechaFiltro(texto: string): string {
  const n = texto.trim()
    .replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$3/$2/$1')
    // Una barra después de un solo número lo cierra: borrándola, "5/1" quedaba "51".
    .replace(/^([1-9])[/.-]/, '0$1/')
    .replace(/^(\d{2})[/.-]?([1-9])[/.-]/, '$1/0$2/')
    .replace(/\D/g, '').slice(0, 8);
  return [n.slice(0, 2), n.slice(2, 4), n.slice(4)].filter(Boolean).join('/');
}

/**
 * Límites de un filtro escrito como "DD/MM", con el año de `hoy`, "DD/MM/AAAA" o "DD/MM/AA". Si el final cae antes que el inicio,
 * el rango cruza fin de año: el que está en curso o el próximo. null = sin límite de ese lado.
 */
export function rangoDeTexto(desde: string, hasta: string, hoy: string): { desde: string | null; hasta: string | null } {
  const leer = (s: string) => {
    const m = s.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{0,4}))?$/);
    if (!m || +m[1] < 1 || +m[1] > 31 || +m[2] < 1 || +m[2] > 12) return null;
    // "27" es 2027. "20" es un año a medio escribir.
    const anio = m[3]?.length === 2 && m[3] !== '20' ? `20${m[3]}` : m[3];
    return { dia: `${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`, anio: anio?.length === 4 ? +anio : null };
  };
  const conAnio = [leer(desde), leer(hasta)];
  const [d, h] = conAnio.map(x => x && x.dia);
  const [ad, ah] = conAnio.map(x => x && x.anio);
  const anio = parseInt(hoy.slice(0, 4), 10);
  const cruza = d !== null && h !== null && h < d;
  if (ad || ah) {
    // Con el año escrito en un solo lado, el otro es el que queda al lado.
    return {
      desde: d && `${ad || ah! - (cruza ? 1 : 0)}-${d}`,
      hasta: h && `${ah || ad! + (cruza ? 1 : 0)}-${h}`,
    };
  }
  const enCurso = cruza && hoy <= `${anio}-${h}`;
  return {
    desde: d && `${enCurso ? anio - 1 : anio}-${d}`,
    hasta: h && `${cruza && !enCurso ? anio + 1 : anio}-${h}`,
  };
}

export function sumarDias(iso: string, n: number): string {
  const f = isoAFecha(iso);
  f.setDate(f.getDate() + n);
  return fechaAIso(f);
}

/** Suma meses quedándose en el día 1 (para navegar el calendario sin saltar meses cortos). */
export function sumarMeses(iso: string, n: number): string {
  const f = isoAFecha(iso);
  return fechaAIso(new Date(f.getFullYear(), f.getMonth() + n, 1, 12));
}

/** Primer día (lunes o domingo) de la semana que contiene la fecha. */
export function inicioSemana(iso: string, primerDia: PrimerDia = 'lunes'): string {
  const f = isoAFecha(iso);
  const dow = f.getDay(); // 0 = domingo
  const atras = primerDia === 'lunes' ? (dow + 6) % 7 : dow;
  return sumarDias(iso, -atras);
}

/** Los 7 días de la semana que contiene la fecha. */
export function diasSemana(iso: string, primerDia: PrimerDia = 'lunes'): string[] {
  const ini = inicioSemana(iso, primerDia);
  return Array.from({ length: 7 }, (_, i) => sumarDias(ini, i));
}

/**
 * Grilla del mes: semanas completas (de 4 a 6) que cubren el mes de la fecha.
 * Los días de otros meses vienen igual, para dibujarlos atenuados.
 */
export function grillaMes(iso: string, primerDia: PrimerDia = 'lunes'): string[][] {
  const f = isoAFecha(iso);
  const primero = fechaAIso(new Date(f.getFullYear(), f.getMonth(), 1, 12));
  const ultimo = fechaAIso(new Date(f.getFullYear(), f.getMonth() + 1, 0, 12));
  const semanas: string[][] = [];
  let ini = inicioSemana(primero, primerDia);
  while (ini <= ultimo) {
    semanas.push(diasSemana(ini, primerDia));
    ini = sumarDias(ini, 7);
  }
  return semanas;
}

/** Encabezado de los días según el primer día de la semana: ['Lun', …, 'Dom']. */
export function encabezadoDias(primerDia: PrimerDia = 'lunes'): string[] {
  const orden = primerDia === 'lunes' ? [1, 2, 3, 4, 5, 6, 0] : [0, 1, 2, 3, 4, 5, 6];
  return orden.map(i => DIAS_CORTO[i]);
}

export function tituloMes(iso: string): string {
  const f = isoAFecha(iso);
  return `${MESES_LARGO[f.getMonth()]} ${f.getFullYear()}`;
}

/** "2026-03-07" → "07/03" */
export function fechaCorta(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

/** "2026-03-07" → "07/03/2026". Lo que no es una fecha queda igual. */
export function fechaCompleta(iso: string): string {
  return /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(iso) ? `${fechaCorta(iso)}/${iso.slice(0, 4)}` : iso;
}

/** "26/10 – 01/11" */
export function tituloSemana(iso: string, primerDia: PrimerDia = 'lunes'): string {
  const dias = diasSemana(iso, primerDia);
  return `${fechaCorta(dias[0])} – ${fechaCorta(dias[6])}`;
}

/** "Mié 28/10/2026" */
export function fechaLarga(iso: string): string {
  return `${DIAS_CORTO[isoAFecha(iso).getDay()]} ${fechaCompleta(iso)}`;
}

export function mismoMes(a: string, b: string): boolean {
  return a.slice(0, 7) === b.slice(0, 7);
}

/** "Semana del 26/10" para el lunes (o domingo) de la semana. */
export function tituloSemanaDel(inicio: string): string {
  return `Semana del ${fechaCorta(inicio)}`;
}

/**
 * Punto 24: ¿hay que poner un encabezado de semana antes del ítem i?
 * `anterior` es el ítem que viene justo antes en la lista completa (aunque esté en otra página).
 * Devuelve el título, con "(sigue)" si la semana empezó en la página anterior, o null.
 */
export function encabezadoSemana(
  fecha: string,
  anterior: string | undefined,
  esPrimeroDePagina: boolean,
  primerDia: PrimerDia = 'lunes',
): string | null {
  const sem = inicioSemana(fecha, primerDia);
  const misma = anterior !== undefined && inicioSemana(anterior, primerDia) === sem;
  if (!misma) return tituloSemanaDel(sem);
  return esPrimeroDePagina ? `${tituloSemanaDel(sem)} (sigue)` : null;
}

/** Punto 98: cuántas semanas hay entre la semana de `desde` y la de `hasta` (negativo si es antes). */
export function semanasEntre(desde: string, hasta: string, primerDia: PrimerDia = 'lunes'): number {
  const a = isoAFecha(inicioSemana(desde, primerDia)).getTime();
  const b = isoAFecha(inicioSemana(hasta, primerDia)).getTime();
  return Math.round((b - a) / (7 * 24 * 60 * 60 * 1000));
}
