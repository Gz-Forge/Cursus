import React, { useState, useRef } from 'react';
import { useAtras } from '../hooks/useAtras';
import { View, Text, TouchableOpacity, Animated, Pressable, StyleSheet } from 'react-native';
import { ancla } from '../tutorial/anclas';
import { useTema } from '../theme/ThemeContext';

export interface FabAction {
  icono: string;
  label: string;
  onPress: () => void;
}

interface Props {
  acciones: FabAction[];
}

export function FabSpeedDial({ acciones }: Props) {
  const [abierto, setAbierto] = useState(false);
  const tema = useTema();
  const [alto, setAlto] = useState(0);
  // En pantallas bajas (dividida, letra grande) las acciones se juntan para que la última no quede fuera.
  const paso = alto > 0 ? Math.max(46, Math.min(64, (alto - ABAJO - 44 - 8) / acciones.length)) : 64;
  const rotacion = useRef(new Animated.Value(0)).current;
  // Map label → { escala, traduccion } para que los AnimatedValues sean estables
  // aunque la lista cambie de largo o de orden (evita crash en Concurrent Mode)
  const animMapRef = useRef(new Map<string, { escala: Animated.Value; traduccion: Animated.Value }>());
  acciones.forEach(a => {
    if (!animMapRef.current.has(a.label)) {
      animMapRef.current.set(a.label, {
        escala: new Animated.Value(0),
        traduccion: new Animated.Value(0),
      });
    }
  });

  const animar = (abrir: boolean) => {
    setAbierto(abrir);
    Animated.spring(rotacion, { toValue: abrir ? 1 : 0, useNativeDriver: true }).start();
    acciones.forEach((a, i) => {
      const vals = animMapRef.current.get(a.label);
      if (!vals) return;
      Animated.spring(vals.escala, { toValue: abrir ? 1 : 0, delay: i * 50, useNativeDriver: true }).start();
      Animated.spring(vals.traduccion, { toValue: abrir ? 1 : 0, delay: i * 50, useNativeDriver: true }).start();
    });
  };

  useAtras(abierto, () => animar(false));

  const rotar = rotacion.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '45deg'] });

  return (
    <>
      <View pointerEvents="none" style={StyleSheet.absoluteFillObject} onLayout={e => setAlto(e.nativeEvent.layout.height)} />
      {abierto && (
        <Pressable accessibilityRole="button" accessibilityLabel="Cerrar menú de acciones" style={StyleSheet.absoluteFillObject} onPress={() => animar(false)} />
      )}

      <View style={s.contenedor} pointerEvents="box-none">
        {acciones.map((accion, i) => {
          const vals = animMapRef.current.get(accion.label);
          if (!vals) return null;
          const offsetY = vals.traduccion.interpolate({
            inputRange: [0, 1],
            outputRange: [0, -((i + 1) * paso)],
          });
          return (
            <Animated.View
              key={accion.label}
              // Cerrado sigue montado, en tamaño cero: que no lo encuentren el teclado ni el lector de pantalla.
              aria-hidden={!abierto}
              importantForAccessibility={abierto ? 'auto' : 'no-hide-descendants'}
              // En Android, aunque mida cero, sigue recibiendo los toques de lo que hay debajo.
              pointerEvents={abierto ? 'auto' : 'none'}
              style={[s.miniContenedor, { transform: [{ translateY: offsetY }, { scale: vals.escala }] }]}
            >
              <Text style={[s.miniLabel, { color: tema.texto, backgroundColor: tema.tarjeta, borderColor: tema.acentoLineas ?? tema.acento }]}>
                {accion.label}
              </Text>
              <TouchableOpacity
                ref={accion.label === 'Agregar Materia/s' && abierto ? ancla('fab-agregar') : undefined}
                style={[s.miniBoton, { backgroundColor: tema.superficie, borderColor: tema.acentoLineas ?? tema.acento }]}
                disabled={!abierto}
                onPress={() => { animar(false); accion.onPress(); }}
                accessibilityLabel={accion.label}
                accessibilityRole="button"
              >
                <Text style={{ fontSize: 20 }}>{accion.icono}</Text>
              </TouchableOpacity>
            </Animated.View>
          );
        })}

        <TouchableOpacity
          ref={ancla('fab')}
          style={[s.fab, { backgroundColor: tema.acentoFondo ?? tema.acento }]}
          onPress={() => animar(!abierto)}
          activeOpacity={0.85}
          accessibilityLabel={abierto ? 'Cerrar menú de acciones' : 'Abrir menú de acciones'}
          accessibilityRole="button"
        >
          <Animated.View style={{ transform: [{ rotate: rotar }], width: 56, height: 56, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 26, lineHeight: 26, color: tema.sobreAcento, textAlign: 'center', includeFontPadding: false }}>+</Text>
          </Animated.View>
        </TouchableOpacity>
      </View>
    </>
  );
}

/** Separación del botón con el borde de abajo. */
const ABAJO = 24;

const s = StyleSheet.create({
  contenedor: {
    position: 'absolute',
    bottom: ABAJO,
    right: 20,
    alignItems: 'flex-end',
    width: 220,
  },
  fab: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
  },
  miniContenedor: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  miniBoton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    elevation: 4,
  },
  miniLabel: {
    fontSize: 12,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    overflow: 'hidden',
  },
});
