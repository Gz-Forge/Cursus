import React, { useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Config, Materia } from '../../types';
import { useTema } from '../../theme/ThemeContext';
import { useEstadoEstilo } from '../../hooks/useEstadoEstilo';
import { calcularEstadoFinal } from '../../utils/calculos';
import { buscarPrevias } from '../../utils/previas';
import { fmtNum } from '../../utils/ayudas';
import { creditosTxt } from '../../utils/cantidad';

/** Una materia en una lista del Mapa, con su estado. Al tocarla pasa a ser la elegida. */
export function FilaMateria({ materia, config, onPress, nota }: { materia: Materia; config: Config; onPress: () => void; nota?: string }) {
  const tema = useTema();
  const { getColor, getLabelSingular } = useEstadoEstilo();
  const estado = calcularEstadoFinal(materia, config);
  return (
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${materia.numero}, ${materia.nombre}, ${getLabelSingular(estado)}${nota ? `, ${nota}` : ''}`}
      style={{
        flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, marginBottom: 6,
        paddingVertical: 8, paddingHorizontal: 12, borderRadius: 9,
        backgroundColor: tema.tarjeta, borderLeftWidth: 4, borderLeftColor: getColor(estado),
      }}
    >
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ color: tema.texto, fontSize: 14 }}>{materia.numero} · {materia.nombre}</Text>
        {nota ? <Text style={{ color: tema.textoSecundario, fontSize: 12, marginTop: 2 }}>{nota}</Text> : null}
      </View>
      <Text style={{ color: tema.textoSecundario, fontSize: 12 }}>{getLabelSingular(estado)}</Text>
    </TouchableOpacity>
  );
}

/** Buscador para elegir la materia de Cadena y Camino. */
export function ElegirMateria({ materias, config, etiqueta, onElegir, onCancelar }: {
  materias: Materia[]; config: Config; etiqueta: string; onElegir: (id: string) => void; onCancelar?: () => void;
}) {
  const tema = useTema();
  const [texto, setTexto] = useState('');
  const ids = new Set(buscarPrevias(materias, texto, undefined, [], 12).map(m => m.id));
  const resultados = materias.filter(m => ids.has(m.id));
  return (
    <View>
      <Text style={{ color: tema.texto, fontSize: 14, fontWeight: '600', marginBottom: 8 }}>{etiqueta}</Text>
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
        <TextInput
          value={texto}
          onChangeText={setTexto}
          placeholder="Nombre o número"
          placeholderTextColor={tema.textoSecundario}
          accessibilityLabel={etiqueta}
          autoCorrect={false}
          onSubmitEditing={() => { if (resultados[0]) onElegir(resultados[0].id); }}
          style={{ flex: 1, minWidth: 0, backgroundColor: tema.tarjeta, color: tema.texto, fontSize: 14, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 9 }}
        />
        {onCancelar && (
          <TouchableOpacity onPress={onCancelar} accessibilityRole="button" style={{ justifyContent: 'center', paddingHorizontal: 8 }}>
            <Text style={{ color: tema.textoSecundario, fontSize: 14 }}>Cancelar</Text>
          </TouchableOpacity>
        )}
      </View>
      {texto.trim() !== '' && resultados.length === 0 && (
        <Text style={{ color: tema.textoSecundario, fontSize: 13, paddingVertical: 8 }}>No hay materias con ese nombre o número.</Text>
      )}
      {resultados.map(m => <FilaMateria key={m.id} materia={m} config={config} onPress={() => onElegir(m.id)} />)}
    </View>
  );
}

/** La materia elegida, en grande. */
export function MateriaCentral({ materia, config, detalle }: { materia: Materia; config: Config; detalle?: string }) {
  const tema = useTema();
  const { getLabelSingular } = useEstadoEstilo();
  const datos = [
    `${materia.semestre}° semestre`,
    materia.creditosQueDA > 0 ? `${creditosTxt(materia.creditosQueDA)}` : '',
    getLabelSingular(calcularEstadoFinal(materia, config)),
  ].filter(Boolean).join(' · ');
  return (
    <View style={{
      backgroundColor: tema.tarjeta, borderWidth: 2, borderColor: tema.acentoLineas ?? tema.acento,
      borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, marginVertical: 4,
    }}>
      <Text style={{ color: tema.texto, fontSize: 17, fontWeight: '700' }}>{materia.numero} · {materia.nombre}</Text>
      <Text style={{ color: tema.textoSecundario, fontSize: 13, marginTop: 2 }}>{datos}</Text>
      {detalle ? <Text style={{ color: tema.textoSecundario, fontSize: 13, marginTop: 2 }}>{detalle}</Text> : null}
    </View>
  );
}
