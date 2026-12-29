import React, { useRef } from 'react';
import { View, Text, TouchableOpacity, ScrollView } from 'react-native';
import { Modal } from './ModalApp';
import { useTema } from '../theme/ThemeContext';
import { ImagenesWeb, textoSitios } from '../utils/imagenesWeb';

interface Props {
  /** null = cerrado */
  imagenes: ImagenesWeb | null;
  onUsar: () => void;
  onDescartar: () => void;
  onCancelar: () => void;
}

/** R26-8: antes de importar un tema con imágenes de internet, explica qué implica usarlas y deja descartarlas. */
export function ImagenesWebModal({ imagenes, onUsar, onDescartar, onCancelar }: Props) {
  const tema = useTema();
  // Mientras se cierra sigue mostrando lo último.
  const ultimo = useRef(imagenes);
  if (imagenes) ultimo.current = imagenes;
  const { cantidad, sitios } = ultimo.current ?? { cantidad: 0, sitios: [] };
  const una = cantidad === 1;
  const unSitio = sitios.length === 1;

  const parrafo = (titulo: string, texto: string) => (
    <View style={{ backgroundColor: tema.tarjeta, borderRadius: 10, padding: 12, marginTop: 10 }}>
      <Text style={{ color: tema.texto, fontSize: 14, fontWeight: '700', marginBottom: 4 }}>{titulo}</Text>
      <Text style={{ color: tema.textoSecundario, fontSize: 13, lineHeight: 19 }}>{texto}</Text>
    </View>
  );
  const boton = (texto: string, onPress: () => void, principal = false) => (
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole="button"
      style={{ padding: 12, borderRadius: 10, alignItems: 'center', marginTop: 8, backgroundColor: principal ? (tema.acentoFondo ?? tema.acento) : tema.tarjeta }}
    >
      <Text style={{ color: principal ? tema.sobreAcento : tema.texto, fontWeight: principal ? '700' : '600' }}>{texto}</Text>
    </TouchableOpacity>
  );

  return (
    <Modal visible={imagenes !== null} transparent animationType="fade" onRequestClose={onCancelar}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center', padding: 16 }}>
        <View style={{ backgroundColor: tema.superficie, borderRadius: 16, padding: 18, width: '100%', maxWidth: 420, maxHeight: '100%' }}>
          <Text style={{ color: tema.texto, fontSize: 16, fontWeight: '700' }}>
            {una ? 'Este archivo usa una imagen de internet' : `Este archivo usa ${cantidad} imágenes de internet`}
          </Text>
          <ScrollView style={{ flexGrow: 0, flexShrink: 1, marginTop: 6 }} persistentScrollbar>
            <Text style={{ color: tema.textoSecundario, fontSize: 13, lineHeight: 19 }}>
              {una ? 'Es un fondo de pantalla que no viene en el archivo: se carga desde ' : 'Son fondos de pantalla que no vienen en el archivo: se cargan desde '}
              <Text style={{ color: tema.texto, fontWeight: '600' }}>{textoSitios(sitios)}</Text>.
            </Text>
            {parrafo(
              una ? 'Si la usás' : 'Si las usás',
              `Al abrir una pantalla con ese fondo, Cursus se conecta a ${unSitio ? 'ese sitio' : 'esos sitios'}. Quien lo${unSitio ? '' : 's'} maneja puede ver tu dirección de internet (IP) y cuándo entrás, pero no tus materias ni tus notas. Sin conexión, el fondo puede no verse.`,
            )}
            {parrafo(
              una ? 'Si la descartás' : 'Si las descartás',
              'Esas pantallas quedan con el color de fondo del tema. Los colores, las materias y los demás datos se importan igual.',
            )}
          </ScrollView>
          <View style={{ marginTop: 8 }}>
            {boton(una ? 'Importar sin la imagen' : 'Importar sin las imágenes', onDescartar, true)}
            {boton(una ? 'Usar la imagen' : 'Usar las imágenes', onUsar)}
            {boton('Cancelar', onCancelar)}
          </View>
        </View>
      </View>
    </Modal>
  );
}
