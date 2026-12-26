/**
 * 2.2.0: créditos mínimos por tipo de formación ("134 créditos en Matemática, Física o Química").
 * Se suman a los créditos necesarios totales: la materia se habilita cuando cumple todo.
 */
import { EstadoMateria, Materia, MinimoTipo } from '../types';
import { formatearDecimal, sinRuido } from './decimal';
import { sinTildes, unirConO } from './texto';

/** Para comparar tipos: sin mayúsculas, tildes ni espacios. */
export function normalizarTipo(t: string): string {
  return sinTildes(t).replace(/\s+/g, '');
}

const MAX_LARGO_TIPO = 100;

/** Tipos recortados, sin vacíos ni repetidos, y como mucho `tope`. */
export function limpiarTipos(tipos: unknown, tope = Infinity): string[] {
  if (!Array.isArray(tipos)) return [];
  const vistos = new Set<string>();
  const out: string[] = [];
  for (const t of tipos) {
    if (typeof t !== 'string') continue;
    const limpio = t.trim().slice(0, MAX_LARGO_TIPO).trim();
    const norm = normalizarTipo(limpio);
    if (!norm || vistos.has(norm)) continue;
    vistos.add(norm);
    out.push(limpio);
    if (out.length >= tope) break;
  }
  return out;
}

/** Deja solo mínimos con créditos mayores a 0 y al menos un tipo. Sin ninguno, undefined. */
export function limpiarMinimos(valor: unknown): MinimoTipo[] | undefined {
  if (!Array.isArray(valor)) return undefined;
  const out: MinimoTipo[] = [];
  for (const m of valor) {
    if (!m || typeof m !== 'object' || !Array.isArray(m.tipos)) continue;
    if (typeof m.creditos !== 'number' || !isFinite(m.creditos) || m.creditos <= 0) continue;
    const tipos = limpiarTipos(m.tipos);
    if (tipos.length > 0) out.push({ creditos: m.creditos, tipos });
  }
  return out.length > 0 ? out : undefined;
}

export interface CreditosPorTipo {
  /** Créditos obtenidos por tipo (clave normalizada). */
  porTipo: Map<string, number>;
  /** Materias salvadas que dan créditos pero no tienen tipo: no suman en ningún mínimo. */
  sinTipo: number;
}

/** Créditos obtenidos por tipo. Cuentan las mismas materias que en los créditos acumulados. */
export function creditosPorTipo(materias: Materia[], estadoDe: (m: Materia) => EstadoMateria): CreditosPorTipo {
  const porTipo = new Map<string, number>();
  let sinTipo = 0;
  for (const m of materias) {
    if (!(m.creditosQueDA > 0)) continue;
    const estado = estadoDe(m);
    if (estado !== 'aprobado' && estado !== 'exonerado') continue;
    const clave = normalizarTipo(m.tipoFormacion ?? '');
    if (clave) porTipo.set(clave, sinRuido((porTipo.get(clave) ?? 0) + m.creditosQueDA));
    else sinTipo++;
  }
  return { porTipo, sinTipo };
}

export interface MinimoEvaluado extends MinimoTipo {
  /** Créditos que ya se tienen en esos tipos. */
  tenes: number;
  /** Créditos que faltan (0 si alcanzan). */
  faltan: number;
}

export function evaluarMinimos(minimos: MinimoTipo[] | undefined, creditos: CreditosPorTipo): MinimoEvaluado[] {
  return (minimos ?? []).map(m => {
    const claves = new Set(m.tipos.map(normalizarTipo));
    const tenes = sinRuido([...claves].reduce((acc, c) => acc + (creditos.porTipo.get(c) ?? 0), 0));
    return { ...m, tenes, faltan: Math.max(0, sinRuido(m.creditos - tenes)) };
  });
}

export function minimosCumplidos(minimos: MinimoTipo[] | undefined, creditos: CreditosPorTipo): boolean {
  return evaluarMinimos(minimos, creditos).every(m => m.faltan === 0);
}

/** "Matemática, Física o Química". Con `max`, resume: "Matemática, Física o 3 tipos más". */
export function textoTipos(tipos: string[], max = Infinity): string {
  // Reemplazar uno solo por "1 tipo más" no acorta nada.
  return tipos.length > max + 1
    ? unirConO([...tipos.slice(0, max), `${tipos.length - max} tipos más`])
    : unirConO(tipos);
}

/** "Faltan 14 créditos de Matemática o Física". */
export function textoFaltan(m: Pick<MinimoEvaluado, 'faltan' | 'tipos'>, max?: number): string {
  return `${m.faltan === 1 ? 'Falta 1 crédito' : `Faltan ${formatearDecimal(m.faltan)} créditos`} de ${textoTipos(m.tipos, max)}`;
}

/** Por qué puede no alcanzar un mínimo: las materias sin tipo no suman. Vacío si no hay ninguna. */
export function avisoSinTipo(sinTipo: number): string {
  if (sinTipo <= 0) return '';
  return sinTipo === 1
    ? 'Tenés 1 materia salvada sin tipo de formación, que no se cuenta.'
    : `Tenés ${sinTipo} materias salvadas sin tipo de formación, que no se cuentan.`;
}

/**
 * Renombra (o quita, con undefined) un tipo en la materia y en sus mínimos.
 * Un mínimo que se queda sin tipos se elimina. Si no lo usa, devuelve la misma materia.
 */
export function cambiarTipoEnMateria(m: Materia, viejo: string, nuevo: string | undefined): Materia {
  const clave = normalizarTipo(viejo);
  const es = (t: string | undefined) => t !== undefined && normalizarTipo(t) === clave;
  const enMinimos = (m.creditosPorTipo ?? []).some(x => x.tipos.some(es));
  if (!es(m.tipoFormacion) && !enMinimos) return m;
  return {
    ...m,
    ...(es(m.tipoFormacion) ? { tipoFormacion: nuevo } : {}),
    ...(enMinimos ? {
      creditosPorTipo: limpiarMinimos(m.creditosPorTipo!.map(x => ({
        ...x, tipos: x.tipos.map(t => (es(t) ? nuevo : t)),
      }))),
    } : {}),
  };
}
