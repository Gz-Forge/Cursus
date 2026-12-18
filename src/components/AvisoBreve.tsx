import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Keyboard, Platform, Pressable, Text, TouchableOpacity, View } from 'react-native';
import { ancla } from '../tutorial/anclas';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTema } from '../theme/ThemeContext';
import { Aviso, agregarCapa, cerrarAviso, duracionAviso, extenderAviso, quitarCapa, usarAccion, useAvisos } from '../utils/avisos';

/**
 * Lugar donde se dibuja el aviso breve. Hay una capa en la pantalla y otra dentro de cada ventana
 * (ModalApp), porque una ventana nativa tapa todo lo que esté fuera de ella.
 */
export function CapaAvisos({ separacion = 24 }: { separacion?: number }) {
  const [id, setId] = useState<number | null>(null);
  useEffect(() => {
    const capa = agregarCapa();
    setId(capa);
    return () => quitarCapa(capa);
  }, []);
  const aviso = useAvisos(s => (id !== null && s.capas[s.capas.length - 1] === id ? s.aviso : null));
  if (!aviso) return null;
  return <Tarjeta key={aviso.id} aviso={aviso} separacion={separacion} />;
}

function Tarjeta({ aviso, separacion }: { aviso: Aviso; separacion: number }) {
  const tema = useTema();
  const insets = useSafeAreaInsets();
  const [opacidad] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.timing(opacidad, { toValue: 1, duration: 160, useNativeDriver: Platform.OS !== 'web' }).start();
    if (Platform.OS === 'web') return;
    // Con el teclado abierto el aviso quedaría detrás.
    Keyboard.dismiss();
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(`${aviso.titulo}. ${aviso.mensaje}`);
    else {
      const base = duracionAviso(aviso);
      AccessibilityInfo.getRecommendedTimeoutMillis(base)
        .then(ms => { if (ms > base) extenderAviso(aviso.id, ms); })
        .catch(() => {});
    }
  }, [aviso, opacidad]);

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: 'absolute', left: 0, right: 0, bottom: insets.bottom + separacion,
        alignItems: 'center', paddingHorizontal: 16, zIndex: 10000, elevation: 20,
      }}
    >
      <Animated.View
        accessibilityLiveRegion="polite"
        {...(Platform.OS === 'web' ? { role: 'status' as const } : {})}
        style={{
          opacity: opacidad, flexDirection: 'row', alignItems: 'center', maxWidth: 460,
          backgroundColor: tema.superficie, borderRadius: 12, borderWidth: 1, borderColor: tema.acentoLineas ?? tema.acento,
          shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 8,
        }}
      >
        <Pressable
          onPress={() => cerrarAviso(aviso.id)}
          accessibilityHint="Tocá para cerrar el aviso"
          style={{ flexShrink: 1, paddingVertical: 12, paddingHorizontal: 16 }}
        >
          <Text style={{ color: tema.texto, fontSize: 14, fontWeight: '600' }} numberOfLines={2}>{aviso.titulo}</Text>
          {aviso.mensaje !== '' && (
            <Text style={{ color: tema.textoSecundario, fontSize: 13, marginTop: 2 }}>{aviso.mensaje}</Text>
          )}
        </Pressable>
        {aviso.accion && (
          <TouchableOpacity
            ref={aviso.accion.label === 'Deshacer' ? ancla('deshacer') : undefined}
            onPress={() => usarAccion(aviso)}
            accessibilityRole="button"
            style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: 16 }}
          >
            <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 14, fontWeight: '700' }}>{aviso.accion.label}</Text>
          </TouchableOpacity>
        )}
      </Animated.View>
    </View>
  );
}
