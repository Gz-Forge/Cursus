import { BloqueHorario, TipoBloque } from '../types';
import { esIsoValida } from './calendario';

export const MINUTOS_DIA = 1440;
const TIPOS: TipoBloque[] = ['teorica', 'practica', 'parcial', 'otro'];

/**
 * Qué tiene mal un bloque que viene de un archivo o un QR; null si está bien.
 * Terminar después de medianoche no es un error: `leerBloque` lo corta a las 24:00.
 */
export function problemaDeBloque(b: unknown): string | null {
  if (!b || typeof b !== 'object') return 'incompleto';
  const { fecha, horaInicio: desde, horaFin: hasta } = b as Record<string, unknown>;
  const [horaInicio, horaFin] = [desde, hasta].map(h => (typeof h === 'number' ? Math.round(h) : h));
  if (typeof fecha !== 'string' || typeof horaInicio !== 'number' || typeof horaFin !== 'number') {
    return 'incompleto — requiere fecha (string), horaInicio y horaFin (number)';
  }
  if (!esIsoValida(fecha)) return `la fecha "${fecha}" no existe o no tiene el formato AAAA-MM-DD`;
  if (!(horaInicio >= 0 && horaInicio < MINUTOS_DIA) || !isFinite(horaFin)) {
    return 'las horas van en minutos desde las 00:00, entre 0 y 1440';
  }
  if (horaFin <= horaInicio) return `horaFin (${horaFin}) debe ser posterior a horaInicio (${horaInicio})`;
  return null;
}

/** Bloque limpio, solo con los campos conocidos; null si no se puede usar. */
export function leerBloque(b: unknown, idSiFalta: string): BloqueHorario | null {
  if (problemaDeBloque(b) !== null) return null;
  const x = b as Record<string, any>;
  const salon = typeof x.salon === 'string' ? x.salon.trim().slice(0, 100) : '';
  const descripcion = typeof x.descripcion === 'string' ? x.descripcion.trim().slice(0, 150) : '';
  return {
    id: typeof x.id === 'string' && x.id ? x.id : idSiFalta,
    fecha: x.fecha,
    horaInicio: Math.round(x.horaInicio),
    horaFin: Math.min(MINUTOS_DIA, Math.round(x.horaFin)),
    tipo: TIPOS.includes(x.tipo) ? x.tipo : 'otro',
    ...(salon ? { salon } : {}),
    ...(descripcion ? { descripcion } : {}),
  };
}
