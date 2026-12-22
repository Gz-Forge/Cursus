/**
 * Marcar y desmarcar "Cursando". Al volver a cursar se reponen las oportunidades de examen; si se
 * desmarca sin haber cargado notas nuevas, no se recursó nada y vuelve todo a como estaba.
 */
import { Materia } from '../types';

/** Notas de la materia en un texto comparable. */
function huellaNotas(m: Materia): string {
  return JSON.stringify([
    m.usarNotaManual, m.notaManual, !!m.esNotaExamen,
    m.evaluaciones.map(e => (e.tipo === 'grupo'
      ? e.subEvaluaciones.map(s => [s.nota, s.notaMaxima])
      : [e.nota, e.notaMaxima])),
  ]);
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
  if (!antes || typeof antes.oportunidades !== 'number' || antes.notas !== huellaNotas(m)) return base;
  if (m.oportunidadesExamen !== antes.repuestas) return base;
  return {
    ...base,
    oportunidadesExamen: antes.oportunidades,
    ...(antes.fechaInicioPlazo ? { fechaInicioPlazo: antes.fechaInicioPlazo } : {}),
  };
}
