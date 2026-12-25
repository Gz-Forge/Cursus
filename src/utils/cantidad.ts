import { formatearDecimal } from './decimal';

/** "1 clase", "2 clases". */
export const contar = (n: number, uno: string, varios: string): string => `${n} ${n === 1 ? uno : varios}`;

/** "1 materia", "2 materias". `texto` reemplaza al número ("2/5"), y manda `n`. */
export const materiasTxt = (n: number, texto: string | number = n): string => `${texto} ${n === 1 ? 'materia' : 'materias'}`;

/** "1 crédito", "7,5 créditos". */
export const creditosTxt = (n: number): string => `${formatearDecimal(n)} ${formatearDecimal(n) === '1' ? 'crédito' : 'créditos'}`;
