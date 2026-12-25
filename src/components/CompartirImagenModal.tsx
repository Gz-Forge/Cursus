import React, { useRef, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { ancla } from '../tutorial/anclas';
import Svg from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Modal } from './ModalApp';
import { useTema } from '../theme/ThemeContext';
import { useAlert } from '../contexts/AlertContext';
import { showAviso } from '../utils/avisos';
import { tieneCompartir, tieneGuardarAparte } from '../utils/copiasDestino';
import { compartirImagen, guardarImagen } from '../utils/guardarImagen';

/** Sin esto, en web y escritorio el PNG sale con la letra con serifa del navegador. */
export const FUENTE_SVG = Platform.OS === 'web' ? 'Segoe UI, Roboto, Helvetica, Arial, sans-serif' : undefined;

interface Props {
  visible: boolean;
  titulo: string;
  /** Sin extensión. */
  nombreArchivo: string;
  ancho: number;
  alto: number;
  /** Elementos de react-native-svg en un lienzo de ancho × alto. */
  dibujo: React.ReactNode;
  descripcion: string;
  children?: React.ReactNode;
  onCerrar: () => void;
}

/** Muestra la imagen tal como va a salir y deja compartirla o guardarla. */
export function CompartirImagenModal({ visible, titulo, nombreArchivo, ancho, alto, dibujo, descripcion, children, onCerrar }: Props) {
  const tema = useTema();
  const { showAlert } = useAlert();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const svgRef = useRef<Svg>(null);
  const [ocupado, setOcupado] = useState(false);

  const escala = Math.min((Math.min(width, 520) - 72) / ancho, (height * 0.55) / alto);

  const generar = () => new Promise<string>((ok, mal) => {
    if (!svgRef.current) { mal(new Error('Sin dibujo')); return; }
    const limite = setTimeout(() => mal(new Error('La imagen tardó demasiado')), 15000);
    svgRef.current.toDataURL(b64 => { clearTimeout(limite); ok(b64.replace(/\s/g, '')); }, { width: ancho, height: alto });
  });

  const hacer = async (accion: 'compartir' | 'guardar') => {
    setOcupado(true);
    try {
      const png = await generar();
      const nombre = `${nombreArchivo}.png`;
      if (accion === 'compartir') await compartirImagen(nombre, png);
      else {
        const r = await guardarImagen(nombre, png);
        if (r === 'guardada') showAviso('Imagen guardada');
        if (r === 'descargada') showAviso('Imagen descargada', `Buscá "${nombre}" en tus descargas.`);
      }
    } catch (e) {
      if (__DEV__) console.warn('[CompartirImagen]', e);
      showAlert('No pudimos crear la imagen', 'Revisá que haya espacio libre y probá de nuevo.');
    } finally {
      setOcupado(false);
    }
  };

  const boton = (label: string, principal: boolean, onPress: () => void) => (
    <TouchableOpacity
      onPress={onPress}
      disabled={ocupado}
      accessibilityRole="button"
      style={{
        flex: 1, minHeight: 46, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
        backgroundColor: principal ? (tema.acentoFondo ?? tema.acento) : tema.tarjeta, opacity: ocupado ? 0.6 : 1,
      }}
    >
      {principal && ocupado
        ? <ActivityIndicator color="#fff" />
        : <Text style={{ color: principal ? tema.sobreAcento : tema.texto, fontWeight: '700' }}>{label}</Text>}
    </TouchableOpacity>
  );

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCerrar}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', alignItems: 'center', padding: 16, paddingTop: 16 + insets.top, paddingBottom: 16 + insets.bottom }}>
        <View style={{ backgroundColor: tema.superficie, borderRadius: 16, padding: 20, width: '100%', maxWidth: 520, maxHeight: '100%' }}>
          <Text style={{ color: tema.texto, fontSize: 17, fontWeight: '700', marginBottom: 12 }}>{titulo}</Text>
          <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ alignItems: 'center' }}>
            <View ref={ancla('imagen-avance')} accessible accessibilityRole="image" accessibilityLabel={descripcion} style={{ borderRadius: 8, overflow: 'hidden', borderWidth: 1, borderColor: tema.borde }}>
              <Svg ref={svgRef} width={ancho * escala} height={alto * escala} viewBox={`0 0 ${ancho} ${alto}`}>
                {dibujo}
              </Svg>
            </View>
          </ScrollView>
          {children}
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
            {boton('Cerrar', false, onCerrar)}
            {tieneGuardarAparte && boton('Guardar', !tieneCompartir, () => hacer('guardar'))}
            {tieneCompartir && boton('Compartir', true, () => hacer('compartir'))}
          </View>
        </View>
      </View>
    </Modal>
  );
}
