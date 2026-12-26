import type { Config, Materia } from '../types';
import { sanitizarConfigImportada } from './configImport';

const CAMPOS = ['coloresHorario', 'coloresEvaluacionesGrupales', 'coloresGruposEvaluacion', 'coloresEvaluacionesSimples'] as const;

export const traeColores = (d: any): boolean => !!d && typeof d === 'object' && !Array.isArray(d) && CAMPOS.some(k => d[k]);

/**
 * Colores de horario/evaluaciones que trae un JSON, validados y sumados a los actuales.
 * Sirve para el JSON de colores suelto y para la sección "config" de los otros formatos.
 * `ajenos`: cuántos eran de materias o evaluaciones que no están; esos no se guardan.
 */
export function coloresDesdeJson(d: any, actual: Config, materias: Materia[]): { colores: Partial<Config>; ajenos: number } {
  const { config: c } = sanitizarConfigImportada(Object.fromEntries(CAMPOS.map(k => [k, d?.[k]])));
  const ids = {
    coloresHorario: new Set(materias.map(m => m.id)),
    coloresGruposEvaluacion: new Set(materias.flatMap(m => m.evaluaciones.filter(e => e.tipo === 'grupo').map(e => e.id))),
    coloresEvaluacionesSimples: new Set(materias.flatMap(m => m.evaluaciones.filter(e => e.tipo === 'simple').map(e => e.id))),
  };
  const colores: Partial<Config> = {};
  let ajenos = 0;
  for (const k of ['coloresHorario', 'coloresGruposEvaluacion', 'coloresEvaluacionesSimples'] as const) {
    const todos = Object.entries(c[k] ?? {});
    const propios = todos.filter(([id]) => ids[k].has(id));
    ajenos += todos.length - propios.length;
    if (propios.length > 0) (colores as any)[k] = { ...(actual[k] ?? {}), ...Object.fromEntries(propios) };
  }
  if (c.coloresEvaluacionesGrupales) colores.coloresEvaluacionesGrupales = c.coloresEvaluacionesGrupales;
  return { colores, ajenos };
}

export const avisoAjenos = (n: number): string => (n === 1
  ? '1 color es de una materia o evaluación que no está en este perfil y no se guardó.'
  : `${n} colores son de materias o evaluaciones que no están en este perfil y no se guardaron.`);
