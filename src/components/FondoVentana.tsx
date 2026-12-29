import React from 'react';
import { Pressable, StyleSheet, View, ViewStyle } from 'react-native';

interface Props {
  estilo: ViewStyle;
  onCerrar: () => void;
  children: React.ReactNode;
}

/**
 * Fondo de una ventana que se cierra al tocar afuera. El botón va detrás del contenido y no alrededor: con un
 * campo de texto adentro de un botón, el navegador aprieta el botón al escribir un espacio.
 */
export function FondoVentana({ estilo, onCerrar, children }: Props) {
  return (
    <View style={estilo}>
      <Pressable accessibilityRole="button" accessibilityLabel="Cerrar" style={StyleSheet.absoluteFill} onPress={onCerrar} />
      {children}
    </View>
  );
}
