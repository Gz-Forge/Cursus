/**
 * Zoom automático del lector de QR. Mientras no lee nada prueba distintos acercamientos;
 * cuando lee, se queda en uno donde el QR ocupa una buena parte de la imagen.
 */

const RECORRIDO = [1, 1.4, 1.9, 2.5, 1.9, 1.4];
const MIN = 1;
const MAX = 3;

/** Cada cuánto cambia el acercamiento mientras busca: alcanza para que la cámara vuelva a enfocar. */
export const PASO_ZOOM_MS = 1100;
/** Si deja de leer este tiempo, vuelve a buscar. */
export const ESPERA_SIN_LEER_MS = 3500;

export const acercamientoBusqueda = (paso: number): number => RECORRIDO[paso % RECORRIDO.length];

/**
 * Acercamiento después de leer. `ocupado` = parte del ancho de la imagen que ocupa el QR (0 a 1).
 * Entre 35% y 80% no toca nada, para que la imagen no se mueva en cada lectura.
 */
export function acercamientoAlLeer(actual: number, ocupado: number): number {
  if (!(ocupado > 0.02) || ocupado > 1.5 || (ocupado >= 0.35 && ocupado <= 0.8)) return actual;
  return Math.min(MAX, Math.max(MIN, (actual * 0.55) / ocupado));
}

/** Pasa el acercamiento (1 = normal) al valor de 0 a 1 que pide expo-camera, distinto en cada sistema. */
export function valorZoom(acercamiento: number, so: string, zoomMaximo: number): number {
  if (so === 'android') return zoomMaximo > 1 ? Math.min(1, acercamiento / zoomMaximo) : 0;
  // iPhone usa una escala exponencial hasta el máximo del sensor, que ronda 100.
  return Math.log(acercamiento) / Math.log(100);
}
