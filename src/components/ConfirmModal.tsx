import React, { useEffect, useRef } from 'react';
import { View, Text, TouchableOpacity, ScrollView } from 'react-native';
import { Modal } from './ModalApp';
import { useTema } from '../theme/ThemeContext';

interface Props {
  visible: boolean;
  titulo: string;
  mensaje: string;
  labelConfirmar?: string;
  destructivo?: boolean;
  soloConfirmar?: boolean;
  onConfirmar: () => void;
  onCancelar: () => void;
}

export function ConfirmModal({
  visible, titulo, mensaje,
  labelConfirmar = 'Confirmar',
  destructivo = false,
  soloConfirmar = false,
  onConfirmar, onCancelar,
}: Props) {
  const tema = useTema();
  // Mientras se cierra, la ventana todavía recibe toques: el segundo haría la acción dos veces.
  const confirmado = useRef(false);
  useEffect(() => { if (visible) confirmado.current = false; }, [visible]);
  const confirmar = () => {
    if (confirmado.current) return;
    confirmado.current = true;
    onConfirmar();
  };
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancelar}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center', padding: 24 }}>
        <View style={{ backgroundColor: tema.superficie, borderRadius: 16, padding: 24, width: '100%', maxWidth: 400, maxHeight: '100%' }}>
          <Text style={{ color: tema.texto, fontSize: 16, fontWeight: '700', marginBottom: 8 }}>{titulo}</Text>
          <ScrollView style={{ flexGrow: 0, flexShrink: 1, marginBottom: 24 }} persistentScrollbar>
            <Text style={{ color: tema.textoSecundario, fontSize: 14 }}>{mensaje}</Text>
          </ScrollView>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {!soloConfirmar && (
              <TouchableOpacity
                onPress={onCancelar}
                style={{ flex: 1, padding: 12, borderRadius: 8, backgroundColor: tema.fondo, alignItems: 'center' }}
              >
                <Text style={{ color: tema.textoSecundario, fontWeight: '600' }}>Cancelar</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              onPress={confirmar}
              style={{ flex: 1, padding: 12, borderRadius: 8, backgroundColor: destructivo ? '#F44336' : (tema.acentoFondo ?? tema.acento), alignItems: 'center' }}
            >
              <Text style={{ color: destructivo ? '#fff' : tema.sobreAcento, fontWeight: '700' }}>{labelConfirmar}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}
