/**
 * Marcar y desmarcar "Cursando". Al volver a cursar se reponen las oportunidades de examen; si se
 * desmarca sin haber cargado notas nuevas, no se recursó nada y vuelve todo a como estaba.
 */
import { Materia } from '../types';
import { inicioDeCursada } from './asistencia';
import { hoyIso } from './calendario';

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

/** Aviso cuando al empezar a cursar se dejaron de contar las faltas de la cursada anterior; null si no había. */
export function avisoFaltasAnteriores(m: Materia): string | null {
  const n = m.antesDeCursar?.faltas?.length ?? 0;
  if (n === 0) return null;
  return `${n === 1 ? 'La falta' : `Las ${n} faltas`} de la cursada anterior ya no ${n === 1 ? 'cuenta' : 'cuentan'}. Si desmarcás Cursando sin cargar notas, ${n === 1 ? 'vuelve' : 'vuelven'}.`;
}

/** `conFaltas`: conserva las faltas cargadas. Al recursar son de la cursada anterior, y se arranca sin ellas. */
export function empezarACursar(m: Materia, oportunidades: number, conFaltas = false, hoy = hoyIso()): Materia {
  if (m.cursando) return m;
  const { fechaInicioPlazo, faltas, clasesDesde, ...resto } = m;
  const viejas = !conFaltas && faltas && faltas.length > 0;
  const desde = conFaltas ? clasesDesde : inicioDeCursada(m.bloques, hoy);
  return {
    ...resto,
    ...(desde ? { clasesDesde: desde } : {}),
    ...(faltas && !viejas ? { faltas } : {}),
    cursando: true,
    usosAnteriores: m.historialOportunidades?.length ?? 0,
    oportunidadesExamen: oportunidades,
    antesDeCursar: {
      oportunidades: m.oportunidadesExamen,
      repuestas: oportunidades,
      notas: huellaNotas(m),
      ...(fechaInicioPlazo ? { fechaInicioPlazo } : {}),
      ...(viejas ? { faltas } : {}),
      ...(clasesDesde ? { clasesDesde } : {}),
      ...(m.usosAnteriores !== undefined ? { usosAnteriores: m.usosAnteriores } : {}),
    },
  };
}

export function dejarDeCursar(m: Materia): Materia {
  const { antesDeCursar: antes, ...resto } = m;
  const base: Materia = { ...resto, cursando: false };
  // Con notas nuevas, o si se cambiaron las oportunidades a mano, vale lo que hay ahora.
  if (!antes || typeof antes.oportunidades !== 'number' || huellaActual(antes.notas) !== huellaNotas(m)) return base;
  delete base.clasesDesde;
  if (antes.clasesDesde) base.clasesDesde = antes.clasesDesde;
  if (Array.isArray(antes.faltas)) {
    const nuevas = m.faltas ?? [];
    base.faltas = [...antes.faltas.filter(a => !nuevas.some(n => n.id === a.id)), ...nuevas];
  }
  if (m.oportunidadesExamen !== antes.repuestas) return base;
  const { usosAnteriores: _usos, ...sinUsos } = base;
  return {
    ...sinUsos,
    ...(antes.usosAnteriores !== undefined ? { usosAnteriores: antes.usosAnteriores } : {}),
    oportunidadesExamen: antes.oportunidades,
    ...(antes.fechaInicioPlazo ? { fechaInicioPlazo: antes.fechaInicioPlazo } : {}),
  };
}
