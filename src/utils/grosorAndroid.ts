import { createElement, useContext } from 'react';
import type * as RN from 'react-native';

const NORMAL = { fontWeight: 'normal' } as const;

/**
 * Con "Texto en negrita" (Android 12+), los textos sin grosor propio se miden sin la negrita y se dibujan con ella:
 * no entran y se cortan. Con el grosor puesto, se miden y se dibujan igual. Se importa antes que las pantallas.
 */
export function fijarGrosor(rn: typeof RN): void {
  if (rn.Platform.OS !== 'android') return;
  const Original = rn.Text;
  const Texto = (props: RN.TextProps) => {
    // Un texto dentro de otro usa el grosor del de afuera.
    const adentro = useContext(rn.unstable_TextAncestorContext);
    return createElement(Original, adentro ? props : { ...props, style: [NORMAL, props.style] });
  };
  Object.defineProperty(rn, 'Text', { configurable: true, enumerable: true, get: () => Texto });
}

// eslint-disable-next-line @typescript-eslint/no-require-imports
fijarGrosor(require('react-native'));
