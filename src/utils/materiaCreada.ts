import { Config, EstadoMateria, Materia } from '../types';
import { calcularEstadoFinal } from './calculos';

/**
 * Una materia recién creada tiene que verse en Carrera: si su semestre está plegado, se despliega.
 * El filtro lo eligió el usuario y no se toca: se devuelve el estado que la oculta, para avisarlo.
 */
export function alCrearMateria(materia: Materia, config: Config): { cambios: Partial<Config> | null; oculta: EstadoMateria | null } {
  const mapa = config.semestreExpandidoMap ?? {};
  const sem = String(materia.semestre);
  const estado = calcularEstadoFinal(materia, config);
  return {
    cambios: mapa[sem] === false ? { semestreExpandidoMap: { ...mapa, [sem]: true } } : null,
    oculta: (config.carreraFiltroEstadosOcultos ?? []).includes(estado) ? estado : null,
  };
}
