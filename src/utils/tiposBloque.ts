import { Config, TipoBloque } from '../types';

type Abreviaturas = Pick<Config, 'abrevTeorica' | 'abrevPractica' | 'abrevParcial' | 'abrevOtro'>;

/** Abreviatura de un tipo de clase: la del usuario o, si está vacía, la de siempre. */
export function abrevTipo(config: Abreviaturas, tipo: TipoBloque): string {
  switch (tipo) {
    case 'teorica':  return config.abrevTeorica?.trim() || 'T';
    case 'practica': return config.abrevPractica?.trim() || 'P';
    case 'parcial':  return config.abrevParcial?.trim() || '★';
    default:         return config.abrevOtro?.trim() || 'O';
  }
}

type Nombres = Pick<Config, 'labelTeorica' | 'labelPractica' | 'labelParcial' | 'labelOtro'>;

/** Nombre de un tipo de clase: el que puso el usuario en Ajustes o, si está vacío, el de siempre. */
export function nombreTipo(config: Nombres, tipo: TipoBloque): string {
  switch (tipo) {
    case 'teorica':  return config.labelTeorica?.trim() || 'Teórica';
    case 'practica': return config.labelPractica?.trim() || 'Práctica';
    case 'parcial':  return config.labelParcial?.trim() || 'Parcial';
    default:         return config.labelOtro?.trim() || 'Otro';
  }
}
