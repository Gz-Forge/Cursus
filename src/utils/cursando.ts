/**
 * Marcar y desmarcar "Cursando". Al volver a cursar se reponen las oportunidades de examen; si se
 * desmarca sin haber cargado notas nuevas, no se recursó nada y vuelve todo a como estaba.
 */
import { Materia } from '../types';

/** Notas cargadas de la materia en un texto comparable. Una evaluación sin nota no cuenta: no se recursó nada. */
function huellaNotas(m: Materia): string {
  return JSON.stringify([
    m.usarNotaManual, m.notaManual, !!m.esNotaExamen,
    m.evaluaciones
      .flatMap(e => (e.tipo === 'grupo' ? e.subEvaluaciones : [e]))
      .filter(e => e.nota !== null)
      .map(e => [e.nota, e.notaMaxima]),
  ]);
}

/** La 2.2.1 guardaba también las evaluaciones sin nota, y los grupos anidados: se lleva al formato de ahora. */
function huellaActual(guardada: string): string {
  try {
    const [manual, nota, examen, evs] = JSON.parse(guardada);
    const sueltas = evs.flatMap((e: any[]) => (e.length === 0 || Array.isArray(e[0]) ? e : [e]));
    return JSON.stringify([manual, nota, examen, sueltas.filter((e: any[]) => e[0] !== null)]);
  } catch {
    return guardada;
  }
}

export function empezarACursar(m: Materia, oportunidades: number): Materia {
  if (m.cursando) return m;
  const { fechaInicioPlazo, ...resto } = m;
  return {
    ...resto,
    cursando: true,
    oportunidadesExamen: oportunidades,
    antesDeCursar: {
      oportunidades: m.oportunidadesExamen,
      repuestas: oportunidades,
      notas: huellaNotas(m),
      ...(fechaInicioPlazo ? { fechaInicioPlazo } : {}),
    },
  };
}

export function dejarDeCursar(m: Materia): Materia {
  const { antesDeCursar: antes, ...resto } = m;
  const base: Materia = { ...resto, cursando: false };
  // Con notas nuevas, o si se cambiaron las oportunidades a mano, vale lo que hay ahora.
  if (!antes || typeof antes.oportunidades !== 'number' || huellaActual(antes.notas) !== huellaNotas(m)) return base;
  if (m.oportunidadesExamen !== antes.repuestas) return base;
  return {
    ...base,
    oportunidadesExamen: antes.oportunidades,
    ...(antes.fechaInicioPlazo ? { fechaInicioPlazo: antes.fechaInicioPlazo } : {}),
  };
}
