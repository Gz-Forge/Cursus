import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { useTema } from '../theme/ThemeContext';
import { estadoA11y } from '../utils/estadoA11y';

export interface Pestana<T extends string> { id: T; icon: string; label: string }

interface Props<T extends string> {
  tabs: Pestana<T>[];
  activa: T;
  onCambiar: (t: T) => void;
  /** Referencia de cada pestaña, para que el tutorial la señale. */
  refDe?: (t: T) => React.Ref<View> | undefined;
  marginBottom?: number;
}

/** Pestañas con ícono y nombre: las de Ajustes y las del formulario de materia. */
export function Pestanas<T extends string>({ tabs, activa, onCambiar, refDe, marginBottom = 16 }: Props<T>) {
  const tema = useTema();
  return (
    <View style={{ flexDirection: 'row', marginBottom, borderBottomWidth: 1, borderBottomColor: tema.borde }}>
      {tabs.map(t => (
        <TouchableOpacity
          accessibilityRole="button" {...estadoA11y({ selected: activa === t.id })}
          key={t.id}
          ref={refDe?.(t.id)}
          onPress={() => onCambiar(t.id)}
          style={{ flex: 1, alignItems: 'center', paddingVertical: 10 }}
        >
          <Text style={{ fontSize: 18 }}>{t.icon}</Text>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.4} style={{
            color: activa === t.id ? (tema.acentoTexto ?? tema.acento) : tema.textoSecundario,
            fontSize: 11,
            fontWeight: activa === t.id ? '700' : '400',
            marginTop: 2,
          }}>
            {t.label}
          </Text>
          {activa === t.id && (
            <View style={{
              position: 'absolute', bottom: 0, left: 8, right: 8,
              height: 2, backgroundColor: tema.acentoFondo ?? tema.acento, borderRadius: 1,
            }} />
          )}
        </TouchableOpacity>
      ))}
    </View>
  );
}
