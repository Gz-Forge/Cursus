import React from 'react';
import { View, Text } from 'react-native';
import { Evaluacion } from '../types';
import { useStore } from '../store/useStore';
import { useTema } from '../theme/ThemeContext';
import { useEstadoEstilo } from '../hooks/useEstadoEstilo';
import { esClaro } from '../theme/contraste';
import { hexOpacity } from '../utils/useFondoPantalla';
import { formatearDecimal } from '../utils/decimal';
import { decimalesDeNotas } from '../utils/numerosNotas';
import { calcularTramosBarra, puntosObtenidos, aporteOpcionales } from '../utils/calculos';
import { redondear } from '../utils/decimal';

interface Props {
  evaluaciones: Evaluacion[];
  esNotaExamen?: boolean;
  oportunidadesExamen: number;
  fechaInicioPlazo?: string;
}

/** 2.1.0: decimales según las notas cargadas (0, 1 o 2), con coma. */
const fmtPuntos = (n: number, dec: number) => `${formatearDecimal(n, dec, dec)} %`;

export function BarraProgresoNotas({ evaluaciones, esNotaExamen, oportunidadesExamen, fechaInicioPlazo }: Props) {
  const tema = useTema();
  const config = useStore(s => s.config);
  const { getColor } = useEstadoEstilo();

  if (config.barraProgresoEvaluaciones === false) return null;

  const puntos = Math.max(0, Math.min(100, puntosObtenidos(evaluaciones, config)));
  const tramos = calcularTramosBarra({ esNotaExamen, oportunidadesExamen, fechaInicioPlazo }, config);
  // Redondear no puede mostrar que llega a un tramo al que no llega (84,96 no es "85,0 %").
  const decimales = decimalesDeNotas(evaluaciones);
  const cruza = tramos.some(t => puntos < t.desde - 1e-3 && redondear(puntos, decimales) >= t.desde);
  const etiqueta = cruza ? fmtPuntos(Math.floor(puntos * 100 + 1e-6) / 100, 2) : fmtPuntos(puntos, decimales);
  const posEtiqueta = Math.max(8, Math.min(92, puntos));

  // Con evaluaciones opcionales, lo que suman va en un tono más claro y se marca el tope máximo.
  // Un solo tramo liso: con rayas parecía que hubiera una división por prueba.
  const aporte = aporteOpcionales(evaluaciones, config);
  const opc = aporte.topeMax !== null ? aporte : null;
  const desdeOpc = Math.max(0, Math.min(puntos, aporte.base));
  const sumanOpc = puntos - desdeOpc;
  const hayTramoOpcional = opc !== null && sumanOpc > 0.01;
  // En un tema claro, un tono muy suave se confunde con la parte vacía.
  const velo = `rgba(255,255,255,${esClaro(tema.fondo) ? 0.35 : 0.45})`;

  return (
    <View style={{ marginBottom: opc && !hayTramoOpcional ? 26 : 12 }}>
      <View style={{ height: 30 }}>
        <View style={{ position: 'absolute', left: `${posEtiqueta}%`, bottom: 2, width: 56, marginLeft: -28, alignItems: 'center' }}>
          <View style={{
            backgroundColor: tema.tarjeta, borderColor: tema.borde, borderWidth: 1,
            borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1,
          }}>
            <Text style={{ color: tema.texto, fontSize: 11, fontWeight: '600' }}>{etiqueta}</Text>
          </View>
        </View>
      </View>
      <View style={{ height: 22 }}>
      <View style={{ flexDirection: 'row', gap: 3, height: 22 }}>
        {tramos.map((t, i) => {
          const color = getColor(t.estado);
          const ancho = t.hasta - t.desde;
          const parteLlena = (hasta: number) => Math.max(0, Math.min(1, (hasta - t.desde) / ancho)) * 100;
          const llenado = parteLlena(puntos);
          const propio = hayTramoOpcional ? parteLlena(desdeOpc) : llenado;
          const primero = i === 0;
          const ultimo = i === tramos.length - 1;
          return (
            <View
              key={t.estado}
              style={{
                flex: ancho, height: 22, overflow: 'hidden', flexDirection: 'row',
                borderWidth: 2, borderColor: tema.texto,
                borderTopLeftRadius: primero ? 11 : 0, borderBottomLeftRadius: primero ? 11 : 0,
                borderTopRightRadius: ultimo ? 11 : 0, borderBottomRightRadius: ultimo ? 11 : 0,
                backgroundColor: color + hexOpacity(22),
              }}
            >
              <View style={{ width: `${propio}%`, height: '100%', backgroundColor: color }} />
              {llenado > propio && (
                <View style={{ width: `${llenado - propio}%`, height: '100%', backgroundColor: color }}>
                  {/* La línea va solo donde empiezan; si empiezan justo en un tramo nuevo, alcanza con su borde. */}
                  <View style={{ flex: 1, backgroundColor: velo, borderLeftWidth: propio > 0 ? 2 : 0, borderLeftColor: tema.texto }} />
                </View>
              )}
            </View>
          );
        })}
      </View>
      {opc && (
        <>
          <View
            pointerEvents="none"
            style={{ position: 'absolute', top: -2, bottom: -2, left: `${Math.min(100, opc.topeMax!)}%`, width: 2, marginLeft: -1, backgroundColor: tema.textoSecundario }}
          />
          <Text
            pointerEvents="none"
            style={{
              position: 'absolute', top: 24, left: `${Math.min(100, opc.topeMax!)}%`, width: 40, marginLeft: -20,
              textAlign: 'center', color: tema.textoSecundario, fontSize: 10,
            }}
          >
            tope
          </Text>
        </>
      )}
      </View>
      {hayTramoOpcional && (
        <Text style={{ color: tema.textoSecundario, fontSize: 12, marginTop: 16 }}>
          Opcionales: +{fmtPuntos(sumanOpc, redondear(sumanOpc, decimales) > 0 ? decimales : 2)}
        </Text>
      )}
    </View>
  );
}
