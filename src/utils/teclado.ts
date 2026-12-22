/** Ayudas para los atajos de teclado de la versión web y de escritorio. */

/**
 * Hay una ventana encima: los atajos de la pantalla de atrás no aplican. No se mira el rol de diálogo
 * porque react-native-web lo pone recién al terminar la animación; la que se está cerrando no recibe clics.
 */
export const hayVentanaAbierta = (): boolean =>
  typeof document !== 'undefined'
  && [...document.querySelectorAll('[aria-modal="true"]')].some(v => getComputedStyle(v).pointerEvents !== 'none');

/** El foco está en un botón al que se llegó con el teclado: Espacio lo tiene que apretar. */
export const focoEnBoton = (): boolean => {
  const activo = typeof document === 'undefined' ? null : document.activeElement;
  return !!activo && activo !== document.body && activo.matches(':focus-visible');
};
