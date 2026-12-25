import React from 'react';
import { Switch, SwitchProps } from 'react-native';
import { useTema } from '../theme/ThemeContext';
import { rielApagado, textoSobre } from '../theme/contraste';

type Props = Omit<SwitchProps, 'trackColor' | 'thumbColor'> & {
  /** Color de encendido; si falta, el del tema. */
  color?: string;
};

/** Interruptor con los colores del tema. La bolita siempre contrasta con el riel, encendido y apagado. */
export function Interruptor({ color, ...props }: Props) {
  const tema = useTema();
  const encendido = color ?? tema.acentoFondo ?? tema.acento;
  const apagado = rielApagado(tema.borde);
  const bolita = props.value ? textoSobre(encendido) : '#FFFFFF';
  return (
    <Switch
      {...props}
      trackColor={{ false: apagado, true: encendido }}
      thumbColor={bolita}
      // En la web el color de la bolita encendida va aparte: sin esto salía verde.
      {...({ activeThumbColor: bolita } as object)}
    />
  );
}
