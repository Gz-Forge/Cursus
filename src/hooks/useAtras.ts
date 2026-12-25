import { useCallback, useRef } from 'react';
import { BackHandler, Platform } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';

/** Botón "atrás" del teléfono: mientras `activo`, ejecuta `alVolver` en vez de cambiar de pestaña o salir de la app. */
export function useAtras(activo: boolean, alVolver: () => void) {
  const ref = useRef(alVolver);
  ref.current = alVolver;
  useFocusEffect(useCallback(() => {
    if (!activo || Platform.OS === 'web') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { ref.current(); return true; });
    return () => sub.remove();
  }, [activo]));
}
