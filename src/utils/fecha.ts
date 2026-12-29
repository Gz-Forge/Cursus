import { fechaLocal } from './zonaHoraria';

/**
 * Tiempo restante como "m:ss" (punto 131), por ejemplo 432000 ms → "7:12".
 * Redondea hacia arriba para no mostrar "0:00" mientras todavía queda algo.
 */
export function formatearCuentaRegresiva(ms: number): string {
  const totalSeg = Math.max(0, Math.ceil(ms / 1000));
  const min = Math.floor(totalSeg / 60);
  const seg = totalSeg % 60;
  return `${min}:${String(seg).padStart(2, '0')}`;
}

/** "16/12/2026 a las 15:30", en hora local. */
export function formatearFechaHora(ms: number): string {
  const d = fechaLocal(ms);
  const dos = (n: number) => String(n).padStart(2, '0');
  return `${dos(d.getDate())}/${dos(d.getMonth() + 1)}/${d.getFullYear()} a las ${dos(d.getHours())}:${dos(d.getMinutes())}`;
}
