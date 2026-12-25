import React from 'react';
import { Text, useWindowDimensions, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { useTema } from '../theme/ThemeContext';
import { entraEnQr } from '../utils/qrPayload';

/**
 * QR para leer de pantalla a pantalla: lo más grande que entre y con la corrección mínima
 * (en una pantalla no se ensucia ni se rompe), así los cuadros quedan más grandes.
 * `margen` = espacio que ocupan los bordes de la ventana a los costados, incluido el marco blanco.
 */
export function QrGrande({ value, margen = 112 }: { value: string; margen?: number }) {
  const tema = useTema();
  const { width, height } = useWindowDimensions();
  const lado = Math.round(Math.max(180, Math.min(340, width - margen, height * 0.5)));
  // Si no entra, la librería lanza un error al dibujar y se cae la app entera.
  if (!entraEnQr(value)) {
    return (
      <Text accessibilityRole="alert" style={{ color: tema.texto, fontSize: 14, textAlign: 'center', marginVertical: 24 }}>
        Son demasiados datos para un QR. Compartilos como archivo, con los botones de exportar.
      </Text>
    );
  }
  return (
    <View style={{ backgroundColor: '#fff', padding: 12, borderRadius: 8 }}>
      <QRCode value={value} size={lado} ecl="L" backgroundColor="#fff" color="#000" />
    </View>
  );
}
