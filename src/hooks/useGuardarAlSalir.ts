import { useCallback, useEffect, useRef } from 'react';
import { useFocusEffect } from '@react-navigation/native';

/**
 * Ejecuta `guardar` al salir de la pantalla o al desmontar. Para los campos que se guardan al terminar
 * de escribir: tocar otra pestaña no siempre saca el foco del campo, y lo escrito se perdería.
 */
export function useGuardarAlSalir(guardar: () => void) {
  const ref = useRef(guardar);
  ref.current = guardar;
  useFocusEffect(useCallback(() => () => ref.current(), []));
  useEffect(() => () => ref.current(), []);
}
