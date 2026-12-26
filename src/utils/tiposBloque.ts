import { Config, TipoBloque } from '../types';

type Nombres = Pick<Config, 'labelTeorica' | 'labelPractica' | 'labelParcial' | 'labelOtro'>;

/** Nombre de un tipo de clase: el que puso el usuario en Ajustes o, si está vacío, el de siempre. */
export function nombreTipo(config: Nombres, tipo: TipoBloque): string {
  switch (tipo) {
    case 'teorica':  return config.labelTeorica || 'Teórica';
    case 'practica': return config.labelPractica || 'Práctica';
    case 'parcial':  return config.labelParcial || 'Parcial';
    default:         return config.labelOtro || 'Otro';
  }
}
