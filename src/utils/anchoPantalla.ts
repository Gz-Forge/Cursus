import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

/** Formularios y ajustes: en escritorio y tablet no se estiran. Un teléfono nunca llega a este ancho. */
export const COLUMNA = { width: '100%', maxWidth: 620, alignSelf: 'center' } as const;

export const ANCHO_LISTA = 840;
/** Carrera y Métricas en tablet. En escritorio esas pantallas ya reparten el ancho a su manera. */
export const COLUMNA_LISTA = Platform.OS === 'web' ? {} : ({ width: '100%', maxWidth: ANCHO_LISTA, alignSelf: 'center' } as const);

/** Hojas que suben desde abajo: en tablet, angostas y centradas. */
export const HOJA = { width: '100%', maxWidth: 540, alignSelf: 'center' } as const;

/** Lado corto de tablet según Android. */
export const esTablet = (ancho: number, alto: number) => Math.min(ancho, alto) >= 600;

/** Alto del teclado en Android mientras está abierto (0 si no). La app de borde a borde no se achica sola. */
export function useAltoTeclado(): number {
  const [alto, setAlto] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const abre = Keyboard.addListener('keyboardDidShow', e => setAlto(e.endCoordinates.height));
    const cierra = Keyboard.addListener('keyboardDidHide', () => setAlto(0));
    return () => { abre.remove(); cierra.remove(); };
  }, []);
  return alto;
}
