import React from 'react';
import { ActivityIndicator, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { Modal } from './ModalApp';
import { useStore } from '../store/useStore';
import { useTema } from '../theme/ThemeContext';
import { MAX_PERFILES, hayLugarParaPerfil, perfilesPropios } from '../utils/perfiles';

interface Props {
  visible: boolean;
  titulo: string;
  /** Por ejemplo "69 materias encontradas". */
  resumen: string;
  /** Qué se pierde al reemplazar un perfil. */
  aviso: string;
  ocupado?: boolean;
  onElegir: (destino: string | 'nuevo') => void;
  onCancelar: () => void;
}

/** Dónde poner lo importado: en un perfil nuevo o en lugar de uno existente. */
export function ElegirPerfilModal({ visible, titulo, resumen, aviso, ocupado = false, onElegir, onCancelar }: Props) {
  const tema = useTema();
  const perfiles = useStore(s => s.perfiles);
  const activoId = useStore(s => s.perfilActivoId);
  const hayLugar = hayLugarParaPerfil(perfiles);
  const acento = tema.acentoFondo ?? tema.acento;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => { if (!ocupado) onCancelar(); }}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center', padding: 24 }}>
        <View style={{ backgroundColor: tema.superficie, borderRadius: 14, width: '100%', maxWidth: 400, maxHeight: '90%' }}>
          <ScrollView contentContainerStyle={{ padding: 20 }}>
            <Text style={{ color: tema.texto, fontWeight: '700', fontSize: 16, marginBottom: 4 }}>{titulo}</Text>
            <Text style={{ color: tema.textoSecundario, fontSize: 13, marginBottom: 16 }}>{resumen}</Text>

            {hayLugar ? (
              <TouchableOpacity onPress={() => onElegir('nuevo')} disabled={ocupado} accessibilityRole="button"
                style={{ backgroundColor: acento, padding: 14, borderRadius: 10, alignItems: 'center', opacity: ocupado ? 0.5 : 1 }}>
                <Text style={{ color: tema.sobreAcento, fontWeight: '700' }}>Crear perfil nuevo</Text>
              </TouchableOpacity>
            ) : (
              <Text style={{ color: tema.textoSecundario, fontSize: 13 }}>
                Ya tenés {MAX_PERFILES} perfiles: para importar hay que reemplazar uno.
              </Text>
            )}

            <Text style={{ color: tema.texto, fontWeight: '600', fontSize: 14, marginTop: 18 }}>Reemplazar un perfil</Text>
            <Text style={{ color: tema.textoSecundario, fontSize: 12, lineHeight: 17, marginTop: 4, marginBottom: 10 }}>{aviso}</Text>
            {perfilesPropios(perfiles).map(p => (
              <TouchableOpacity key={p.id} onPress={() => onElegir(p.id)} disabled={ocupado}
                accessibilityRole="button" accessibilityLabel={`Reemplazar ${p.nombre}${p.id === activoId ? ', en uso' : ''}`}
                style={{
                  flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: 10, marginBottom: 8,
                  backgroundColor: tema.tarjeta, borderWidth: 1, borderColor: tema.borde, opacity: ocupado ? 0.5 : 1,
                }}>
                <Text style={{ color: tema.texto, flex: 1 }}>{p.nombre}</Text>
                {p.id === activoId && <Text style={{ color: tema.textoSecundario, fontSize: 12 }}>En uso</Text>}
              </TouchableOpacity>
            ))}

            {ocupado
              ? <ActivityIndicator color={acento} style={{ marginTop: 12 }} />
              : (
                <TouchableOpacity onPress={onCancelar} accessibilityRole="button" style={{ alignItems: 'center', paddingVertical: 10, marginTop: 4 }}>
                  <Text style={{ color: tema.textoSecundario }}>Cancelar</Text>
                </TouchableOpacity>
              )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
