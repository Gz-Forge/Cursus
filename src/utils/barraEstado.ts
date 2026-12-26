import { Platform, StatusBar } from 'react-native';

/** En Android `measureInWindow` cuenta desde abajo de la barra de estado; una ventana a pantalla completa, desde el borde. Se suma esto. */
export const altoBarraEstado = (): number => (Platform.OS === 'android' ? StatusBar.currentHeight ?? 0 : 0);
