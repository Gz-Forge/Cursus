import React, { useState, useEffect, useRef } from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator, Platform, PanResponder, ScrollView } from 'react-native';
import { Modal } from './ModalApp';
import { useTema } from '../theme/ThemeContext';
import { QrGrande } from './QrGrande';
import { useAlert } from '../contexts/AlertContext';
import { materiasAJson } from '../utils/importExport';
import { exportarCarrera } from '../utils/importExportNative';
import { encodeCarrera, splitEnChunks, ChunkQR } from '../utils/qrPayload';
import { Materia } from '../types';

/** Tiempo de cada QR en pantalla: alcanza para leerlo aunque la cámara esté reenfocando. */
const PASO_QR_MS = 1800;

interface Props {
  visible: boolean;
  materias: Materia[];
  /** Tipos de formación de la lista de Ajustes (viajan en el QR y el archivo). */
  tipos?: string[];
  onCerrar: () => void;
}

export function QrShareModal({ visible, materias, tipos = [], onCerrar }: Props) {
  const tema = useTema();
  const { showError } = useAlert();
  const [paginaActual, setPaginaActual] = useState(0);
  const [chunks, setChunks] = useState<ChunkQR[]>([]);
  const [cargando, setCargando] = useState(false);
  /** Los QR pasan solos hasta que el usuario los pausa o cambia uno a mano. */
  const [pasando, setPasando] = useState(true);

  // Ref para que PanResponder siempre vea el largo actualizado sin recrearse
  const chunksLenRef = useRef(chunks.length);
  useEffect(() => { chunksLenRef.current = chunks.length; }, [chunks.length]);

  useEffect(() => {
    if (!visible) { setChunks([]); return; }
    setPaginaActual(0);
    setPasando(true);
    if (materias.length === 0) { setChunks([]); return; }
    setCargando(true);
    const id = setTimeout(() => {
      try {
        setChunks(splitEnChunks(encodeCarrera(materiasAJson(materias), tipos)));
        setCargando(false);
      } catch (e) {
        if (__DEV__) console.warn('[QrShareModal] Error al generar QR:', e);
        setChunks([]);
        setCargando(false);
        showError('QR-05', e);
      }
    }, 50);
    return () => clearTimeout(id);
  }, [visible, materias, tipos]);

  useEffect(() => {
    if (!visible || !pasando || chunks.length <= 1) return;
    const id = setInterval(() => setPaginaActual(p => (p + 1) % chunks.length), PASO_QR_MS);
    return () => clearInterval(id);
  }, [visible, pasando, chunks.length]);

  // Teclado (escritorio): a/d o ←/→
  useEffect(() => {
    if (Platform.OS !== 'web' || !visible) return;
    const onKey = (e: KeyboardEvent) => {
      if (chunksLenRef.current <= 1) return;
      if (['ArrowLeft', 'ArrowRight', 'a', 'A', 'd', 'D'].includes(e.key)) setPasando(false);
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        setPaginaActual(p => Math.max(0, p - 1));
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        setPaginaActual(p => Math.min(chunksLenRef.current - 1, p + 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible]);

  // Swipe táctil (móvil)
  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, { dx, dy }) =>
        chunksLenRef.current > 1 && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy),
      onPanResponderRelease: (_, { dx }) => {
        const len = chunksLenRef.current;
        if (Math.abs(dx) > 50) setPasando(false);
        if (dx < -50) setPaginaActual(p => (p < len - 1 ? p + 1 : p));
        else if (dx > 50) setPaginaActual(p => (p > 0 ? p - 1 : p));
      },
    }),
  ).current;

  const chunkActual = chunks[paginaActual];
  const qrData = chunkActual ? JSON.stringify(chunkActual) : '{}';

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onCerrar}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', alignItems: 'center', padding: 12 }}>
        <ScrollView
          style={{ backgroundColor: tema.superficie, borderRadius: 16, width: '100%', maxWidth: 420, flexGrow: 0 }}
          contentContainerStyle={{ padding: 14, alignItems: 'center' }}
        >

          <Text style={{ color: tema.texto, fontSize: 17, fontWeight: '700', marginBottom: 4 }}>
            Compartir carrera
          </Text>

          {cargando ? (
            <ActivityIndicator color={tema.acentoFondo ?? tema.acento} style={{ marginVertical: 24 }} />
          ) : chunks.length === 0 ? (
            <Text style={{ color: tema.textoSecundario, marginVertical: 24 }}>
              Sin materias para compartir
            </Text>
          ) : (
            <>
              {chunks.length > 1 && (
                <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 13, marginBottom: 12, textAlign: 'center' }}>
                  QR {paginaActual + 1} de {chunks.length} · {pasando ? 'pasan solos: dejá el otro celular apuntando' : 'en pausa'}
                </Text>
              )}

              {/* Indicadores de página */}
              {chunks.length > 1 && (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, marginBottom: 10 }}>
                  {chunks.map((_, i) => (
                    <View
                      key={i}
                      style={{
                        width: 10, height: 10, borderRadius: 5,
                        backgroundColor: i === paginaActual ? (tema.acentoFondo ?? tema.acento) : tema.borde,
                      }}
                    />
                  ))}
                </View>
              )}

              {/* Área del QR — swipeable en móvil */}
              <View
                {...(Platform.OS !== 'web' ? panResponder.panHandlers : {})}
                style={{ marginBottom: 12 }}
              >
                <QrGrande value={qrData} margen={76} />
              </View>

              {chunks.length > 1 && (
                <>
                  <View style={{ flexDirection: 'row', gap: 12, marginBottom: 8 }}>
                    <TouchableOpacity
                      onPress={() => { setPasando(false); setPaginaActual(p => Math.max(0, p - 1)); }}
                      disabled={paginaActual === 0}
                      style={{
                        flex: 1, paddingVertical: 10,
                        ...(Platform.OS === 'web' ? { paddingHorizontal: 12 } : {}),
                        borderRadius: 8, alignItems: 'center',
                        backgroundColor: paginaActual === 0 ? tema.borde : tema.tarjeta,
                      }}
                    >
                      <Text style={{ color: paginaActual === 0 ? tema.textoSecundario : tema.texto }}>◀ Anterior</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => { setPasando(false); setPaginaActual(p => Math.min(chunks.length - 1, p + 1)); }}
                      disabled={paginaActual === chunks.length - 1}
                      style={{
                        flex: 1, paddingVertical: 10,
                        ...(Platform.OS === 'web' ? { paddingHorizontal: 12, minWidth: 120 } : {}),
                        borderRadius: 8, alignItems: 'center',
                        backgroundColor: paginaActual === chunks.length - 1 ? tema.borde : tema.tarjeta,
                      }}
                    >
                      <Text style={{ color: paginaActual === chunks.length - 1 ? tema.textoSecundario : tema.texto }}>Siguiente ▶</Text>
                    </TouchableOpacity>
                  </View>
                  <TouchableOpacity onPress={() => setPasando(p => !p)} accessibilityRole="button" style={{ paddingVertical: 8, marginBottom: 4 }}>
                    <Text style={{ color: tema.acentoTexto ?? tema.acento, fontWeight: '700', fontSize: 14 }}>{pasando ? 'Pausar' : 'Pasar solos'}</Text>
                  </TouchableOpacity>
                  {Platform.OS !== 'web' && (
                    <Text style={{ color: tema.textoSecundario, fontSize: 11, marginBottom: 8 }}>
                      Deslizá el QR para cambiar de página
                    </Text>
                  )}
                  {Platform.OS === 'web' && (
                    <Text style={{ color: tema.textoSecundario, fontSize: 11, marginBottom: 8 }}>
                      Usá ← → o las teclas A / D para navegar
                    </Text>
                  )}
                </>
              )}
            </>
          )}

          <TouchableOpacity
            onPress={() => exportarCarrera(materias, tipos)}
            style={{ backgroundColor: tema.tarjeta, padding: 12, borderRadius: 10, width: '100%', alignItems: 'center', marginBottom: 10 }}
          >
            <Text style={{ color: tema.texto }}>📄 Compartir como .json</Text>
          </TouchableOpacity>

          <TouchableOpacity onPress={onCerrar} style={{ padding: 10 }}>
            <Text style={{ color: tema.textoSecundario }}>Cerrar</Text>
          </TouchableOpacity>
        </ScrollView>
      </View>
    </Modal>
  );
}
