import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { Modal } from './ModalApp';
import { CajaVentana } from './CajaVentana';
import { useTema } from '../theme/ThemeContext';

interface Props {
  visible: boolean;
  nombre: string;
  onGuardar: () => void;
  onDescartar: () => void;
  onSeguir: () => void;
}

/** Al salir de Crear materia con todo lo obligatorio cargado y sin guardar. */
export function GuardarAlSalirModal({ visible, nombre, onGuardar, onDescartar, onSeguir }: Props) {
  const tema = useTema();
  const boton = { padding: 12, borderRadius: 10, alignItems: 'center' } as const;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onSeguir}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center', padding: 24 }}>
        <CajaVentana estilo={{ backgroundColor: tema.superficie, borderRadius: 16, width: '100%', maxWidth: 400 }} contenido={{ padding: 22 }}>
          <Text style={{ color: tema.texto, fontSize: 16, fontWeight: '700', marginBottom: 8 }}>¿Guardar la materia?</Text>
          <Text numberOfLines={4} style={{ color: tema.textoSecundario, fontSize: 14, marginBottom: 20 }}>
            Todavía no guardaste "{nombre.trim()}". Si la descartás, se pierde lo que cargaste.
          </Text>
          <View style={{ gap: 10 }}>
            <TouchableOpacity onPress={onGuardar} accessibilityRole="button" style={{ ...boton, backgroundColor: (tema.acentoFondo ?? tema.acento) }}>
              <Text style={{ color: tema.sobreAcento, fontWeight: '700' }}>Guardar</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={onSeguir} accessibilityRole="button" style={{ ...boton, borderWidth: 1, borderColor: tema.borde }}>
              <Text style={{ color: tema.texto, fontWeight: '600' }}>Seguir editando</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={onDescartar} accessibilityRole="button" style={{ ...boton, borderWidth: 1, borderColor: '#F44336' }}>
              <Text style={{ color: '#F44336', fontWeight: '600' }}>Descartar</Text>
            </TouchableOpacity>
          </View>
        </CajaVentana>
      </View>
    </Modal>
  );
}
