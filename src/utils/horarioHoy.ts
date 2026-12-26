/**
 * Cuánto desplazar la semana hacia el costado para que se vea el día de hoy.
 * 0 si ya entra o si hoy no está en esa semana.
 */
export function desplazamientoHoy(anchos: number[], indiceHoy: number, visible: number): number {
  if (indiceHoy < 0 || indiceHoy >= anchos.length || !(visible > 0)) return 0;
  const izquierda = anchos.slice(0, indiceHoy).reduce((a, b) => a + b, 0);
  const derecha = izquierda + anchos[indiceHoy];
  if (derecha <= visible + 0.5) return 0;
  // Un día más ancho que la pantalla se muestra desde su comienzo.
  return Math.min(izquierda, derecha - visible);
}
