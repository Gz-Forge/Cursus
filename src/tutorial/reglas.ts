import { Config, Evaluacion, EvaluacionSimple, Materia, SubEvaluacion } from '../types';
import { todasLasPrevias } from '../utils/previas';

/** Reglas "estado:…": comparan el perfil al empezar el paso con el actual. Funciones puras. */
export interface Foto { materias: Materia[]; config: Config }
export type Regla = (antes: Foto, ahora: Foto) => boolean;

const ids = <T extends { id: string }>(lista: T[]) => new Set(lista.map(x => x.id));
const bloques = (f: Foto) => f.materias.flatMap(m => m.bloques ?? []);
const evaluaciones = (f: Foto) => f.materias.flatMap(m => m.evaluaciones);
const conFecha = (f: Foto) => evaluaciones(f).flatMap<EvaluacionSimple | SubEvaluacion>(e => (e.tipo === 'grupo' ? e.subEvaluaciones : [e])).filter(e => !!e.fecha);
const hayNuevo = <T extends { id: string }>(antes: T[], ahora: T[], cumple: (x: T) => boolean = () => true) => {
  const viejos = ids(antes);
  return ahora.some(x => !viejos.has(x.id) && cumple(x));
};
const completa = (e: Evaluacion) => e.tipo === 'simple' && e.pesoEnMateria > 0 && e.nota !== null;
const total = (f: Foto, contar: (m: Materia) => number) => f.materias.reduce((a, m) => a + contar(m), 0);

export const REGLAS: Record<string, Regla> = {
  notaMaxima: (a, b) => a.config.notaMaxima !== b.config.notaMaxima,
  tema: (a, b) => a.config.tema !== b.config.tema
    || a.config.temaGuardadoActivoId !== b.config.temaGuardadoActivoId
    || JSON.stringify(a.config.temaPersonalizado) !== JSON.stringify(b.config.temaPersonalizado),
  materiaNueva: (a, b) => hayNuevo(a.materias, b.materias),
  cursando: (a, b) => {
    const antes = new Set(a.materias.filter(m => m.cursando).map(m => m.id));
    return b.materias.some(m => m.cursando && !antes.has(m.id));
  },
  // Vale la que antes no estaba completa: puede haberse agregado justo antes de cerrar la app.
  evaluacionConNota: (a, b) => hayNuevo(evaluaciones(a).filter(completa), evaluaciones(b), completa),
  grupo: (a, b) => hayNuevo(evaluaciones(a), evaluaciones(b), e => e.tipo === 'grupo'),
  previaNueva: (a, b) => total(b, m => todasLasPrevias(m).length) > total(a, m => todasLasPrevias(m).length),
  bloqueNuevo: (a, b) => hayNuevo(bloques(a), bloques(b)) || hayNuevo(conFecha(a), conFecha(b)),
  bloqueMovido: (a, b) => {
    const antes = new Map(bloques(a).map(x => [x.id, x]));
    return bloques(b).some(x => {
      const v = antes.get(x.id);
      return !!v && (v.fecha !== x.fecha || v.horaInicio !== x.horaInicio || v.horaFin !== x.horaFin);
    });
  },
  faltaNueva: (a, b) => total(b, m => m.faltas?.length ?? 0) > total(a, m => m.faltas?.length ?? 0),
};
