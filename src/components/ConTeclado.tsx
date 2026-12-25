import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, Platform, StatusBar, View } from 'react-native';

/**
 * Le hace lugar al teclado en Android: con la app de borde a borde, el sistema ya no achica la pantalla
 * y el campo que se escribe quedaba tapado. En iPhone lo resuelve `automaticallyAdjustKeyboardInsets` del ScrollView.
 */
export function ConTeclado({ children }: { children: React.ReactNode }) {
  const ref = useRef<View>(null);
  const [tapado, setTapado] = useState(0);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const abre = Keyboard.addListener('keyboardDidShow', e => {
      const tope = e.endCoordinates.screenY;
      // measureInWindow cuenta desde abajo de la barra de estado; el tope del teclado, desde el borde de la pantalla.
      const barra = StatusBar.currentHeight ?? 0;
      ref.current?.measureInWindow((_x, y, _ancho, alto) => setTapado(Math.max(0, y + barra + alto - tope)));
    });
    const cierra = Keyboard.addListener('keyboardDidHide', () => setTapado(0));
    return () => { abre.remove(); cierra.remove(); };
  }, []);

  return <View ref={ref} collapsable={false} style={{ flex: 1, paddingBottom: tapado }}>{children}</View>;
}
