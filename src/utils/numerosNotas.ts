/**
 * Funciones puras de la versión 1.7.0 (números y notas).
 */
import { Config, Evaluacion, Materia } from '../types';
import { redondear } from './decimal';

// ── Punto 2 y 21: − / + ─────────────────────────────────────────────────────

/** Suma o resta `paso` y lo deja entre `min` y `max` (sin errores de coma flotante). */
export function pasoNumero(actual: number, delta: number, min: number, max?: number): number {
  const r = Math.round((actual + delta) * 100) / 100;
  return Math.max(min, max === undefined ? r : Math.min(max, r));
}

// ── Punto 3: umbrales ───────────────────────────────────────────────────────

/** % del umbral → nota en la escala de la carrera, con dos decimales. */
export function pctANota(pct: number, notaMaxima: number): number {
  return Math.round((pct / 100) * notaMaxima * 100) / 100;
}

/** Nota → % del umbral, con dos decimales y hacia abajo: con un entero, un 8 de 12 pedía 8,04 y no alcanzaba. */
export function notaAPct(nota: number, notaMaxima: number): number {
  if (notaMaxima <= 0) return 0;
  return Math.floor((nota / notaMaxima) * 10000 + 1e-6) / 100;
}

/** `pct` en la escala, con un decimal. Si así parece llegar a un umbral al que no llega, con dos sin redondear. */
function redondeoHonesto(pct: number, escala: number, umbrales: number[]): { n: number; justo: boolean } {
  const valor = (pct / 100) * escala;
  const visto = redondear(valor, 1);
  const parecePasar = umbrales.some(u => pct < u - 1e-3 && visto >= (u / 100) * escala - 1e-9);
  return parecePasar ? { n: Math.floor(valor * 100 + 1e-6) / 100, justo: true } : { n: visto, justo: false };
}

/** Nota suelta en la escala de la carrera: "9", "10,2", o "10,15" si "10,2" pareciera alcanzar. */
export function notaCorta(pct: number, notaMaxima: number, umbrales: number[]): string {
  return String(redondeoHonesto(pct, notaMaxima, umbrales).n).replace('.', ',');
}

/**
 * Nota final para mostrar, con un decimal: "7,2/12" o "60,0%". Si redondear la hiciera ver como que
 * llega a un umbral al que no llega (59,96% → "60,0%"), usa dos decimales sin redondear.
 */
export function textoNotaFinal(pct: number, tipo: 'numero' | 'porcentaje', notaMaxima: number, umbrales: number[]): string {
  const escala = tipo === 'porcentaje' ? 100 : notaMaxima;
  const { n, justo } = redondeoHonesto(pct, escala, umbrales);
  const texto = justo ? String(n) : n.toFixed(1);
  return `${texto.replace('.', ',')}${tipo === 'porcentaje' ? '%' : `/${String(notaMaxima).replace('.', ',')}`}`;
}

/** Nota en % escrita según `tipo`, con los umbrales del perfil. */
export function notaEnTexto(pct: number, tipo: 'numero' | 'porcentaje', c: Config): string {
  return textoNotaFinal(pct, tipo, c.notaMaxima, [c.umbralExoneracion, c.umbralAprobacion, c.umbralPorExamen, c.umbralExamenExoneracion]);
}

export interface Umbrales {
  umbralExoneracion: number;
  umbralAprobacion: number;
  umbralPorExamen: number;
}

/**
 * Orden válido: Exoneración > Aprobación > Examen > 0 y Exoneración ≤ 100.
 * Sin el estado Aprobado no se mira la aprobación. Devuelve el problema o null.
 */
export function validarUmbrales(u: Umbrales, usarAprobado: boolean): string | null {
  if (u.umbralExoneracion > 100) return 'La exoneración no puede superar 100%.';
  if (u.umbralPorExamen <= 0) return 'La oportunidad de examen tiene que ser mayor que 0%.';
  if (usarAprobado) {
    if (u.umbralExoneracion <= u.umbralAprobacion) return 'La exoneración tiene que ser mayor que la aprobación.';
    if (u.umbralAprobacion <= u.umbralPorExamen) return 'La aprobación tiene que ser mayor que la oportunidad de examen.';
  } else if (u.umbralExoneracion <= u.umbralPorExamen) {
    return 'La exoneración tiene que ser mayor que la oportunidad de examen.';
  }
  return null;
}

const CLAVES_UMBRALES = ['umbralExoneracion', 'umbralAprobacion', 'umbralPorExamen'] as const;

/**
 * Saca de `update` los umbrales que, junto con los de `base`, quedan desordenados (por ejemplo
 * exoneración 10 y aprobación 90). Si falta alguno en los dos lados no se puede saber y no se toca nada.
 */
export function quitarUmbralesInvalidos(update: Partial<Config>, base: Partial<Config>): { quitados: string[]; motivo: string } {
  const nada = { quitados: [], motivo: '' };
  const problema = (u: Partial<Config>) =>
    CLAVES_UMBRALES.some(k => u[k] === undefined) ? null : validarUmbrales(u as Config, u.usarEstadoAprobado ?? true);
  const claves = [...CLAVES_UMBRALES, 'usarEstadoAprobado' as const].filter(k => update[k] !== undefined);
  const motivo = claves.length > 0 ? problema({ ...base, ...update }) : null;
  if (!motivo) return nada;
  const quitados: string[] = [];
  const quitar = (k: keyof Config) => { if (update[k] !== undefined) { delete update[k]; quitados.push(k); } };
  CLAVES_UMBRALES.forEach(quitar);
  // Con los umbrales de antes, activar el estado Aprobado también puede dejarlos desordenados.
  if (problema({ ...base, ...update }) && !problema(base)) quitar('usarEstadoAprobado');
  return { quitados, motivo };
}

/** Tramos de la barra de 0 a 100%, de abajo hacia arriba. */
export function tramosUmbrales(u: Umbrales, usarAprobado: boolean): { estado: 'recursar' | 'reprobado' | 'aprobado' | 'exonerado'; desde: number; hasta: number }[] {
  const t: { estado: 'recursar' | 'reprobado' | 'aprobado' | 'exonerado'; desde: number; hasta: number }[] = [
    { estado: 'recursar', desde: 0, hasta: u.umbralPorExamen },
    { estado: 'reprobado', desde: u.umbralPorExamen, hasta: usarAprobado ? u.umbralAprobacion : u.umbralExoneracion },
  ];
  if (usarAprobado) t.push({ estado: 'aprobado', desde: u.umbralAprobacion, hasta: u.umbralExoneracion });
  t.push({ estado: 'exonerado', desde: u.umbralExoneracion, hasta: 100 });
  return t.filter(x => x.hasta > x.desde);
}

// ── Punto 48: créditos sugeridos ────────────────────────────────────────────

/**
 * Créditos necesarios que más se repiten entre las materias del semestre.
 * Empate → el más alto. Ninguna con valor (> 0) → undefined (campo vacío).
 */
export function creditosSugeridos(materias: Pick<Materia, 'semestre' | 'creditosNecesarios'>[], semestre: number): number | undefined {
  const cuenta = new Map<number, number>();
  for (const m of materias) {
    if (m.semestre !== semestre || !(m.creditosNecesarios > 0)) continue;
    cuenta.set(m.creditosNecesarios, (cuenta.get(m.creditosNecesarios) ?? 0) + 1);
  }
  let mejor: number | undefined;
  let veces = 0;
  for (const [valor, n] of cuenta) {
    if (n > veces || (n === veces && mejor !== undefined && valor > mejor)) { mejor = valor; veces = n; }
  }
  return mejor;
}

// ── Punto 64: último máximo usado ───────────────────────────────────────────

/** Último máximo en modo Número dentro de una lista de evaluaciones (de atrás hacia adelante). */
function ultimoEn(evaluaciones: Evaluacion[]): number | undefined {
  for (let i = evaluaciones.length - 1; i >= 0; i--) {
    const ev = evaluaciones[i];
    if (ev.tipo === 'simple') {
      if (ev.tipoNota === 'numero' && ev.notaMaxima > 0) return ev.notaMaxima;
    } else {
      for (let j = ev.subEvaluaciones.length - 1; j >= 0; j--) {
        const sub = ev.subEvaluaciones[j];
        if (sub.tipoNota === 'numero' && sub.notaMaxima > 0) return sub.notaMaxima;
      }
    }
  }
  return undefined;
}

/**
 * Máximo para una evaluación nueva: el último usado en la misma materia;
 * si no hay, el último de las demás materias del perfil; si no, 10.
 */
export function ultimoMaximo(propias: Evaluacion[], otrasMaterias: Pick<Materia, 'evaluaciones'>[] = []): number {
  const propio = ultimoEn(propias);
  if (propio !== undefined) return propio;
  for (let i = otrasMaterias.length - 1; i >= 0; i--) {
    const v = ultimoEn(otrasMaterias[i].evaluaciones ?? []);
    if (v !== undefined) return v;
  }
  return 10;
}

// ── Punto 65: nota que no supera el máximo ──────────────────────────────────

/**
 * Qué cambia al escribir un máximo. null = no aplicarlo: está vacío, es 0 (se divide por él), o es menor
 * que la nota y todavía se está escribiendo (el "1" de "12"). Al terminar, la nota baja al máximo nuevo.
 */
export function cambioDeMaximo(
  escrito: number | null, nota: number | null, terminado: boolean,
): { notaMaxima: number; nota: number | null } | null {
  if (escrito === null || escrito <= 0) return null;
  const notaMaxima = Math.min(9999, escrito);
  if (!terminado && nota !== null && nota > notaMaxima) return null;
  return { notaMaxima, nota: ajustarNota(nota, notaMaxima) };
}

/** Ajusta la nota al máximo (y a 0 como mínimo). null queda null. */
export function ajustarNota(nota: number | null, maximo: number): number | null {
  if (nota === null) return null;
  return Math.max(0, Math.min(maximo, nota));
}

// ── 2.1.0: decimales de la barra de progreso ────────────────────────────────

/**
 * Cuántos decimales usar al mostrar la barra de progreso de notas, según las notas cargadas
 * (simples y sub-evaluaciones; se ignoran las null): 2 si alguna tiene 2 o más decimales,
 * 1 si el máximo es 1 decimal, 0 si todas son enteras. Robusto a coma flotante.
 */
export function decimalesDeNotas(evaluaciones: Evaluacion[]): 0 | 1 | 2 {
  let maxDec: 0 | 1 | 2 = 0;
  const mirar = (nota: number | null | undefined) => {
    if (typeof nota !== 'number' || !isFinite(nota)) return;
    const c = Math.round(Math.abs(nota) * 100);
    const d: 0 | 1 | 2 = c % 100 === 0 ? 0 : c % 10 === 0 ? 1 : 2;
    if (d > maxDec) maxDec = d;
  };
  for (const ev of evaluaciones ?? []) {
    if (ev.tipo === 'simple') mirar(ev.nota);
    else for (const sub of ev.subEvaluaciones ?? []) mirar(sub.nota);
  }
  return maxDec;
}
