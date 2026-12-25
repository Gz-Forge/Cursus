import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';

/**
 * Ejecuta `guardar` al salir de la pantalla o al desmontar. Para los campos que se guardan al terminar
 * de escribir: tocar otra pestaña no siempre saca el foco del campo, y lo escrito se perdería.
 * También al ir al inicio del teléfono: desde ahí el sistema puede cerrar la app sin avisar.
 */
export function useGuardarAlSalir(guardar: () => void) {
  const ref = useRef(guardar);
  ref.current = guardar;
  useFocusEffect(useCallback(() => () => ref.current(), []));
  useEffect(() => {
    const sub = AppState.addEventListener('change', estado => { if (estado !== 'active') ref.current(); });
    return () => { sub.remove(); ref.current(); };
  }, []);
}
