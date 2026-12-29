/**
 * 2.1.0: plazo para dar examen.
 * Funciones puras (sin dependencia de calculos.ts para evitar ciclos).
 * El plazo corre desde Materia.fechaInicioPlazo durante Config.plazoExamenAnios años.
 */
import { Config, EstadoMateria, Materia, PlazoExamenAplica } from '../types';
import { fechaAIso } from './calendario';
import { fechaLocal } from './zonaHoraria';

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Fecha local como 'YYYY-MM-DD'. */
export const fechaIsoLocal = fechaAIso;

function parsearIso(f: string | undefined): { a: number; m: number; d: number } | null {
  if (typeof f !== 'string') return null;
  const r = ISO_RE.exec(f);
  if (!r) return null;
  const a = +r[1], m = +r[2], d = +r[3];
  const dt = new Date(a, m - 1, d);
  if (dt.getFullYear() !== a || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return { a, m, d };
}

/** Años del plazo (entero ≥ 0; 0 = sin plazo). */
export function aniosDePlazo(config: Pick<Config, 'plazoExamenAnios'>): number {
  const n = config.plazoExamenAnios;
  return typeof n === 'number' && isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/** true si el plazo está activo y alcanza al estado derivado dado (solo 'aprobado' / 'reprobado'). */
export function plazoAplica(
  estado: EstadoMateria,
  config: Pick<Config, 'plazoExamenAnios' | 'plazoExamenAplica'> & Partial<Pick<Config, 'usarEstadoAprobado'>>,
): boolean {
  if (aniosDePlazo(config) === 0) return false;
  // Con ese estado apagado solo quedan las reprobadas: no hay nada para elegir.
  const aplica: PlazoExamenAplica = config.usarEstadoAprobado === false ? 'ambas' : config.plazoExamenAplica ?? 'ambas';
  if (estado === 'reprobado') return aplica === 'reprobadas' || aplica === 'ambas';
  if (estado === 'aprobado') return aplica === 'aprobadas' || aplica === 'ambas';
  return false;
}

/** fechaInicioPlazo + N años ('YYYY-MM-DD'). El 29-feb pasa a 28-feb si el año destino no es bisiesto. null si no hay plazo o fecha. */
export function fechaVencimientoPlazo(
  materia: Pick<Materia, 'fechaInicioPlazo'>,
  config: Pick<Config, 'plazoExamenAnios'>,
): string | null {
  const anios = aniosDePlazo(config);
  if (anios === 0) return null;
  const f = parsearIso(materia.fechaInicioPlazo);
  if (!f) return null;
  const a = f.a + anios;
  const diasMes = new Date(a, f.m, 0).getDate();
  const d = Math.min(f.d, diasMes);
  return `${String(a).padStart(4, '0')}-${String(f.m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** true si hoy es posterior al día de vencimiento (el día de vencimiento todavía vale). Sin fecha o sin plazo: false. */
export function plazoVencido(
  materia: Pick<Materia, 'fechaInicioPlazo'>,
  config: Pick<Config, 'plazoExamenAnios'>,
  hoy: Date = fechaLocal(),
): boolean {
  const v = fechaVencimientoPlazo(materia, config);
  if (!v) return false;
  return fechaIsoLocal(hoy) > v;
}

/** true si con ese estado ya no puede dar examen (sin oportunidades, o con el plazo vencido): queda en 'recursar'. */
export function sinExamen(
  estado: EstadoMateria,
  materia: Pick<Materia, 'oportunidadesExamen' | 'fechaInicioPlazo'>,
  config: Config,
  hoy?: Date,
): boolean {
  if (estado !== 'aprobado' && estado !== 'reprobado') return false;
  return materia.oportunidadesExamen === 0 || (plazoAplica(estado, config) && plazoVencido(materia, config, hoy));
}

/** Días que faltan para el vencimiento (0 = vence hoy, negativo = ya venció). null sin plazo o sin fecha. */
export function diasRestantesPlazo(
  materia: Pick<Materia, 'fechaInicioPlazo'>,
  config: Pick<Config, 'plazoExamenAnios'>,
  hoy: Date = fechaLocal(),
): number | null {
  const v = parsearIso(fechaVencimientoPlazo(materia, config) ?? undefined);
  if (!v) return null;
  const h = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  const venc = new Date(v.a, v.m - 1, v.d);
  return Math.round((venc.getTime() - h.getTime()) / 86400000);
}
