import { recortarLineas } from './textoSvg';
import { fmtNum } from './ayudas';
import { porcentajeAvance } from './calculos';

export interface CifraAvance { valor: string; etiqueta: string }
export interface DatosAvance {
  pct: number;
  /** Sobre qué es el porcentaje. */
  base: string;
  cifras: CifraAvance[];
  promedio: CifraAvance | null;
}

/** Con créditos, el % es sobre los créditos (igual que en Métricas); si la carrera no los usa, sobre las materias. */
export function datosAvance(d: {
  creditos: number; creditosTotal: number; exoneradas: number; materias: number;
  promedio: number | null; notaMaxima: number; labelExonerado: string;
}): DatosAvance {
  const conCreditos = d.creditosTotal > 0;
  const [parte, total] = conCreditos ? [d.creditos, d.creditosTotal] : [d.exoneradas, d.materias];
  return {
    pct: porcentajeAvance(parte, total),
    base: conCreditos ? 'de los créditos' : 'de las materias',
    cifras: [
      ...(conCreditos ? [{ valor: `${fmtNum(d.creditos)} / ${fmtNum(d.creditosTotal)}`, etiqueta: 'Créditos' }] : []),
      { valor: `${d.exoneradas} / ${d.materias}`, etiqueta: recortarLineas(d.labelExonerado, 290, 28, 1)[0] ?? '' },
    ],
    promedio: d.promedio === null ? null : { valor: `${fmtNum(d.promedio)} / ${fmtNum(d.notaMaxima)}`, etiqueta: 'Promedio' },
  };
}
