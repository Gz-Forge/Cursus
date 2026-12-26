/**
 * Cálculos puros de Métricas (versión 1.6.5), separados de la pantalla para poder testearlos.
 */
import { fmtNum } from './ayudas';
import { formatearDecimal } from './decimal';

export interface BarraNota<T> {
  /** Nota (modo exacta) o piso del rango (modo rangos), en la escala de la carrera. */
  clave: number;
  label: string;
  cantidad: number;
  items: T[];
}

/** Más que la nota máxima que se puede poner en Ajustes (1000). */
const MAX_COLUMNAS = 1001;

/** Cada cuánto va una barra. Con una escala chica, de a 1 entraban dos barras y la última pasaba del máximo. */
export const pasoDeNotas = (notaMaxima: number): number => (notaMaxima >= 3 ? 1 : notaMaxima > 1 ? 0.5 : 0.1);

/**
 * Barras de "Notas obtenidas".
 * - `notas`: nota de cada materia ya pasada a la escala (0..notaMaxima).
 * - eje 'con_datos': solo las barras con al menos una materia (como antes).
 * - eje 'completo' (punto 108): todas las notas de 0 al máximo (o todos los rangos),
 *   así la escala es real y las líneas de referencia caen en su lugar.
 */
export function barrasNotasObtenidas<T>(
  notas: { valor: number; item: T }[],
  opciones: {
    modo: 'exacta' | 'rangos';
    eje: 'con_datos' | 'completo';
    notaMaxima: number;
    redondeo?: 'abajo' | 'arriba';
  },
): BarraNota<T>[] {
  const { modo, eje, notaMaxima, redondeo } = opciones;
  const fn = modo === 'rangos'
    ? Math.floor
    : redondeo === 'abajo' ? Math.floor : redondeo === 'arriba' ? Math.ceil : Math.round;
  const paso = pasoDeNotas(notaMaxima);
  const mapa = new Map<number, T[]>();
  // La nota se guarda en % y al volver a la escala un 8 puede dar 7,999999999999998.
  const limpio = (v: number) => Math.round(v * 1e6) / 1e6;
  for (const { valor, item } of notas) {
    let k = fn(limpio(valor / paso));
    // En rangos, la nota máxima exacta cae en el último rango (11-12, no 12-13)
    if (modo === 'rangos' && k >= limpio(notaMaxima / paso)) k = Math.max(0, Math.ceil(limpio(notaMaxima / paso)) - 1);
    mapa.set(k, [...(mapa.get(k) ?? []), item]);
  }
  const enTexto = (k: number) => formatearDecimal(k * paso);
  const etiqueta = (k: number) => (modo === 'rangos' ? `${enTexto(k)}-${enTexto(k + 1)}` : enTexto(k));
  // Con máximo 7,5 redondeado a 8 hace falta la columna del 8. El tope evita colgar la app con un máximo absurdo.
  const columnas = Math.min(MAX_COLUMNAS, modo === 'rangos' ? Math.ceil(limpio(notaMaxima / paso)) : fn(limpio(notaMaxima / paso)) + 1);
  const claves = eje === 'completo'
    ? Array.from({ length: columnas }, (_, i) => i)
    : [...mapa.keys()].sort((a, b) => a - b);
  return claves.map(k => ({ clave: limpio(k * paso), label: etiqueta(k), cantidad: mapa.get(k)?.length ?? 0, items: mapa.get(k) ?? [] }));
}

/** Promedio ponderado por créditos. Si ninguna suma créditos, el promedio común. null sin notas. */
export function promedioPonderado(notas: { nota: number; creditos: number }[]): number | null {
  if (notas.length === 0) return null;
  const creditos = notas.reduce((a, x) => a + x.creditos, 0);
  return creditos > 0
    ? notas.reduce((a, x) => a + x.nota * x.creditos, 0) / creditos
    : notas.reduce((a, x) => a + x.nota, 0) / notas.length;
}

export type ZonaNota = 'exonerado' | 'aprobado' | 'debajo';

/**
 * Punto 108 con eje "con datos": en qué zona cae una barra, para pintarla.
 * `nota` es la nota real en la escala, sin redondear a la barra.
 */
export function zonaBarra(
  nota: number,
  umbrales: { aprobacion: number; exoneracion: number; usarAprobado: boolean },
): ZonaNota {
  // La nota se guarda en % y al volver a la escala un 6 puede dar 5,999999999999999.
  const v = Math.round(nota * 1e6) / 1e6;
  if (v >= umbrales.exoneracion) return 'exonerado';
  if (umbrales.usarAprobado && v >= umbrales.aprobacion) return 'aprobado';
  return 'debajo';
}

/**
 * Punto 108 con eje "completo": dónde cae una nota sobre el ancho del gráfico,
 * como fracción de 0 a 1. El gráfico tiene `cantidad` columnas iguales:
 * - exacta: la columna k está centrada en la nota k → (nota + 0,5) / cantidad.
 * - rangos: la columna k cubre [k, k+1) → nota / cantidad.
 */
export function fraccionNota(nota: number, modo: 'exacta' | 'rangos', cantidad: number, paso = 1): number {
  const n = Math.max(1, cantidad);
  const f = modo === 'rangos' ? nota / paso / n : (nota / paso + 0.5) / n;
  return Math.max(0, Math.min(1, f));
}

/** Cada cuántas barras mostrar la etiqueta del eje X para que no se encimen. */
export function cadaCuantasEtiquetas(cantidad: number, anchoDisponible: number, anchoEtiqueta = 22): number {
  const caben = Math.max(1, Math.floor(anchoDisponible / anchoEtiqueta));
  return Math.max(1, Math.ceil(cantidad / caben));
}

/** "promedio 10,8" con coma decimal y un decimal como máximo. */
export function textoPromedio(valor: number): string {
  const r = Math.round(valor * 10) / 10;
  return `promedio ${String(r).replace('.', ',')}`;
}

/** Eje de un gráfico de notas: llega justo al máximo, con marcas enteras si se puede. */
export function ejeDeNotas(max: number): { maxValue: number; noOfSections: number } {
  if (!Number.isInteger(max)) return { maxValue: max, noOfSections: 5 };
  const exacto = [5, 4, 3, 2, 10].find(d => max % d === 0);
  return { maxValue: max, noOfSections: exacto ?? (max <= 11 ? max : 5) };
}

/** Números del costado de un gráfico, de 0 al máximo: siempre con el máximo y las marcas de ese mismo gráfico. */
export const etiquetasEje = (max: number, secciones: number): string[] =>
  Array.from({ length: secciones + 1 }, (_, i) => fmtNum((max * i) / secciones));

/**
 * Orden completo después de subir o bajar `id` dentro de su lista. `listas` es lo que se ve en pantalla:
 * el orden guardado puede venir incompleto de un archivo. null si no se puede mover.
 */
export function moverEnOrden(listas: string[][], id: string, direccion: 'arriba' | 'abajo'): string[] | null {
  const lista = listas.find(l => l.includes(id));
  if (!lista) return null;
  const desde = lista.indexOf(id);
  const hasta = desde + (direccion === 'arriba' ? -1 : 1);
  if (hasta < 0 || hasta >= lista.length) return null;
  const nueva = [...lista];
  [nueva[desde], nueva[hasta]] = [nueva[hasta], nueva[desde]];
  return listas.flatMap(l => (l === lista ? nueva : l));
}
