import React, { useState, useEffect, useRef } from 'react';
import { View, Text, TextInput } from 'react-native';
import { useStore } from '../store/useStore';
import { useTema } from '../theme/ThemeContext';
import { fmtNum } from '../utils/ayudas';
import { pctANota, notaAPct } from '../utils/numerosNotas';
import { useGuardarAlSalir } from '../hooks/useGuardarAlSalir';
import { parsearDecimal } from '../utils/decimal';

interface Props {
  label: string;
  clave: 'umbralExoneracion' | 'umbralAprobacion' | 'umbralPorExamen' | 'umbralExamenExoneracion';
}

/**
 * Umbral editable en % o en nota (misma mecánica que la tabla de umbrales). Se guarda siempre en %, y al
 * terminar de escribir: guardando cada tecla, el "6" de "60" ya cambiaba el estado de las materias.
 */
export function CampoUmbralExamen({ label, clave }: Props) {
  const { config, actualizarConfig } = useStore();
  const tema = useTema();
  const max = config.notaMaxima;
  const val = config[clave] as number;
  const [pct, setPct] = useState(fmtNum(val));
  const [nota, setNota] = useState(fmtNum(pctANota(val, max)));

  useEffect(() => {
    setPct(fmtNum(val));
    setNota(fmtNum(pctANota(val, max)));
  }, [val, max]);

  const pendiente = useRef<number | null>(null);
  const guardar = () => {
    const n = pendiente.current;
    pendiente.current = null;
    if (n !== null && n !== val) actualizarConfig({ [clave]: n });
    else { setPct(fmtNum(val)); setNota(fmtNum(pctANota(val, max))); }
  };
  useGuardarAlSalir(() => { if (pendiente.current !== null) guardar(); });
  const onPct = (t: string) => {
    setPct(t);
    const n = parsearDecimal(t);
    pendiente.current = n === null ? null : Math.max(0, Math.min(100, n));
    if (pendiente.current !== null) setNota(fmtNum(pctANota(pendiente.current, max)));
  };
  const onNota = (t: string) => {
    setNota(t);
    const n = parsearDecimal(t);
    pendiente.current = n === null ? null : Math.max(0, Math.min(100, notaAPct(n, max)));
    if (pendiente.current !== null) setPct(fmtNum(pendiente.current));
  };

  const input = (valor: string, onChange: (t: string) => void, etiqueta: string) => (
    <TextInput
      value={valor}
      onChangeText={onChange}
      onBlur={guardar}
      keyboardType="decimal-pad"
      accessibilityLabel={`${label} ${etiqueta}`}
      selectTextOnFocus
      style={{
        width: 64, backgroundColor: tema.tarjeta, color: tema.texto, borderRadius: 6,
        paddingVertical: 8, paddingHorizontal: 6, textAlign: 'center', fontSize: 14, fontWeight: '600',
        borderWidth: 1, borderColor: tema.borde,
      }}
    />
  );

  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={{ color: tema.textoSecundario, fontSize: 13, marginBottom: 4 }}>{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {input(pct, onPct, 'en porcentaje')}
        <Text style={{ color: tema.textoSecundario, fontSize: 12 }}>%</Text>
        {input(nota, onNota, 'en nota')}
        <Text style={{ color: tema.textoSecundario, fontSize: 12 }}>/ {fmtNum(max)}</Text>
      </View>
    </View>
  );
}
