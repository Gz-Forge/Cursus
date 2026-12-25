import { AccessibilityState, Platform } from 'react-native';

/**
 * Estado de un botón o casilla para los lectores de pantalla. La versión web no traduce `accessibilityState`:
 * hacen falta los atributos aria. Un botón elegido es "presionado"; una opción de una lista (radio), "marcada".
 */
export function estadoA11y(estado: AccessibilityState, radio = false) {
  if (Platform.OS !== 'web') return { accessibilityState: estado };
  const { selected, checked, expanded, disabled } = estado;
  const marcada = checked ?? (radio ? selected : undefined);
  return {
    ...(marcada !== undefined ? { 'aria-checked': marcada } : {}),
    ...(selected !== undefined && !radio ? { 'aria-pressed': selected } : {}),
    ...(expanded !== undefined ? { 'aria-expanded': expanded } : {}),
    ...(disabled ? { 'aria-disabled': true } : {}),
  };
}
