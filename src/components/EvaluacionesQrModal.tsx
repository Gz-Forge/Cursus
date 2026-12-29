// Cursus/src/components/EvaluacionesQrModal.tsx
import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Modal } from './ModalApp';
import { CajaVentana } from './CajaVentana';
import { QrGrande } from './QrGrande';
import { codificarEvaluacionesQr } from '../utils/qrPayload';
import { useTema } from '../theme/ThemeContext';
import { contar } from '../utils/cantidad';
import { Evaluacion } from '../types';

interface Props {
  visible: boolean;
  evaluaciones: Evaluacion[];
  onCerrar: () => void;
}

export function EvaluacionesQrModal({ visible, evaluaciones, onCerrar }: Props) {
  const tema = useTema();
  const [qrData, setQrData] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  useEffect(() => {
    if (!visible) { setQrData(null); return; }
    setCargando(true);
    const id = setTimeout(() => {
      try {
        setQrData(codificarEvaluacionesQr(evaluaciones));
      } catch {
        setQrData(null);
      } finally {
        setCargando(false);
      }
    }, 50);
    return () => clearTimeout(id);
  }, [visible, evaluaciones]);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onCerrar}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', alignItems: 'center', padding: 20 }}>
        <CajaVentana estilo={{ backgroundColor: tema.superficie, borderRadius: 16, width: '100%', maxWidth: 420 }} contenido={{ padding: 24, alignItems: 'center' }}>
          <Text style={{ color: tema.texto, fontSize: 17, fontWeight: '700', marginBottom: 16 }}>
            Compartir evaluaciones por QR
          </Text>

          {cargando ? (
            <ActivityIndicator color={tema.acentoFondo ?? tema.acento} style={{ marginVertical: 24 }} />
          ) : !qrData ? (
            <Text style={{ color: tema.textoSecundario, marginVertical: 24 }}>Sin evaluaciones para compartir</Text>
          ) : (
            <>
              <Text style={{ color: tema.textoSecundario, fontSize: 13, textAlign: 'center', marginBottom: 16 }}>
                Que el receptor abra el escáner QR en su app y escanee este código. Tus notas no se comparten.
              </Text>
              <View style={{ marginBottom: 16 }}>
                <QrGrande value={qrData} />
              </View>
              <Text style={{ color: tema.textoSecundario, fontSize: 12, textAlign: 'center' }}>
                {contar(evaluaciones.length, 'evaluación', 'evaluaciones')}
              </Text>
            </>
          )}

          <TouchableOpacity onPress={onCerrar} style={{ marginTop: 16, padding: 10 }}>
            <Text style={{ color: tema.textoSecundario }}>Cerrar</Text>
          </TouchableOpacity>
        </CajaVentana>
      </View>
    </Modal>
  );
}
