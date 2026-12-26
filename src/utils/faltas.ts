import { RegistroFalta } from '../types';

/** Qué tiene de raro una falta que se está por registrar: todavía no pasó, o ya hay una del mismo tipo ese día. */
export function revisarFalta(
  faltas: RegistroFalta[] | undefined, nueva: Pick<RegistroFalta, 'fecha' | 'tipo'>, hoy: string,
): 'futura' | 'repetida' | null {
  if (nueva.fecha > hoy) return 'futura';
  return (faltas ?? []).some(f => f.fecha === nueva.fecha && f.tipo === nueva.tipo) ? 'repetida' : null;
}
