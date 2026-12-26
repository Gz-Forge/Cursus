import React from 'react';
import { ScrollView, View, ViewStyle } from 'react-native';

interface Props {
  /** Fondo, bordes y ancho de la ventana. El relleno va aparte para que se desplace con el contenido. */
  estilo: ViewStyle;
  contenido: ViewStyle;
  children: React.ReactNode;
}

/** Cuerpo de una ventana: del alto de lo que tiene adentro y, si no entra en la pantalla, se desplaza. */
export function CajaVentana({ estilo, contenido, children }: Props) {
  return (
    <View style={[estilo, { maxHeight: '100%', flexShrink: 1, overflow: 'hidden' }]}>
      <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={contenido} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    </View>
  );
}
