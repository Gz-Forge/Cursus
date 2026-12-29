import React, { createContext, useContext, useRef, useState, useCallback } from 'react';
import { View, Text, TouchableOpacity, ScrollView, Platform } from 'react-native';
import { Modal } from '../components/ModalApp';
import { copiarTexto } from '../utils/copiar';
import { useTema } from '../theme/ThemeContext';
import { CodigoError, ERRORES, detalleError, mensajeTecnico } from '../utils/errores';
import { APP_VERSION } from '../utils/novedades';
import { isTauri } from '../utils/platform';

interface AlertConfig {
  titulo: string;
  mensaje: string;
  labelConfirmar: string;
  onConfirmar: () => void | Promise<void>;
  onCancelar?: () => void;
  destructivo?: boolean;
  soloConfirmar: boolean;
  /** Errores con código: se muestra el código y el botón "Copiar detalle". */
  codigo?: CodigoError;
  detalle?: string;
}

interface AlertContextValue {
  showAlert: (titulo: string, mensaje: string, labelBoton?: string, onDismiss?: () => void) => void;
  showConfirm: (
    titulo: string,
    mensaje: string,
    onConfirmar: () => void | Promise<void>,
    opciones?: { labelConfirmar?: string; destructivo?: boolean; onCancelar?: () => void },
  ) => void;
  /** Error con código (IMP, EXP, SYNC, QR): título claro, qué hacer y "Copiar detalle". */
  showError: (codigo: CodigoError, error?: unknown, onDismiss?: () => void) => void;
}

const AlertContext = createContext<AlertContextValue | null>(null);

export function nombrePlataforma(): string {
  if (Platform.OS === 'web') return isTauri() ? 'escritorio' : 'web';
  return Platform.OS === 'ios' ? 'iOS' : Platform.OS === 'android' ? 'Android' : Platform.OS;
}

function AlertModal({ config, onClose }: { config: AlertConfig; onClose: () => void }) {
  const tema = useTema();
  const [copiado, setCopiado] = useState(false);
  // Un segundo toque mientras se hace la acción no la repite. Es por aviso: el que venga después sí se puede confirmar.
  const confirmado = useRef<AlertConfig | null>(null);
  const confirmar = async () => {
    if (confirmado.current === config) return;
    confirmado.current = config;
    try {
      await config.onConfirmar();
    } catch (e) {
      confirmado.current = null; // falló: tiene que poder probar de nuevo
      throw e;
    }
    onClose();
  };
  const copiarDetalle = async () => {
    if (!config.detalle) return;
    // Si el portapapeles falla no hay mucho más que hacer; el código queda visible.
    if (!(await copiarTexto(config.detalle))) return;
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  };
  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => { config.onCancelar?.(); onClose(); }}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', alignItems: 'center', padding: 24 }}>
        <View style={{ backgroundColor: tema.superficie, borderRadius: 16, padding: 24, width: '100%', maxWidth: 400, maxHeight: '100%' }}>
          <Text style={{ color: tema.texto, fontSize: 17, fontWeight: '700', marginBottom: 8 }}>
            {config.titulo}
          </Text>
          {/* Un mensaje largo se desplaza: los botones quedan siempre a la vista. */}
          <ScrollView style={{ flexGrow: 0, flexShrink: 1, marginBottom: config.codigo ? 12 : 24 }} persistentScrollbar>
            <Text style={{ color: tema.textoSecundario, fontSize: 14 }}>
              {config.mensaje}
            </Text>
          </ScrollView>
          {config.codigo && (
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 20 }}>
              <Text
                style={{
                  color: tema.textoSecundario, fontSize: 12, fontWeight: '600',
                  backgroundColor: tema.fondo, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4,
                  fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
                }}
                accessibilityLabel={`Código de error ${config.codigo}`}
              >
                {config.codigo}
              </Text>
              <TouchableOpacity onPress={copiarDetalle} accessibilityRole="button" style={{ paddingVertical: 4 }}>
                <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 13, fontWeight: '600' }}>
                  {copiado ? '✓ Copiado' : '📋 Copiar detalle'}
                </Text>
              </TouchableOpacity>
            </View>
          )}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {!config.soloConfirmar && (
              <TouchableOpacity
                onPress={() => { config.onCancelar?.(); onClose(); }}
                style={{ flex: 1, padding: 12, borderRadius: 8, backgroundColor: tema.fondo, alignItems: 'center' }}
              >
                <Text style={{ color: tema.textoSecundario, fontWeight: '600' }}>Cancelar</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              onPress={confirmar}
              style={{
                flex: 1, padding: 12, borderRadius: 8, alignItems: 'center',
                backgroundColor: config.destructivo ? '#F44336' : (tema.acentoFondo ?? tema.acento),
              }}
            >
              <Text style={{ color: config.destructivo ? '#fff' : tema.sobreAcento, fontWeight: '700' }}>{config.labelConfirmar}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

export function AlertProvider({ children }: { children: React.ReactNode }) {
  const [config, setConfig] = useState<AlertConfig | null>(null);

  // Cierra solo el aviso que lo pidió: si al confirmar se abrió otro, ese queda.
  const close = useCallback((cual: AlertConfig) => setConfig(c => (c === cual ? null : c)), []);

  const showAlert = useCallback((titulo: string, mensaje: string, labelBoton = 'Entendido', onDismiss?: () => void) => {
    setConfig({ titulo, mensaje, labelConfirmar: labelBoton, onConfirmar: onDismiss ?? (() => {}), soloConfirmar: true });
  }, []);

  const showConfirm = useCallback((
    titulo: string,
    mensaje: string,
    onConfirmar: () => void | Promise<void>,
    opciones?: { labelConfirmar?: string; destructivo?: boolean; onCancelar?: () => void },
  ) => {
    setConfig({
      titulo,
      mensaje,
      labelConfirmar: opciones?.labelConfirmar ?? 'Confirmar',
      onConfirmar,
      onCancelar: opciones?.onCancelar,
      destructivo: opciones?.destructivo,
      soloConfirmar: false,
    });
  }, []);

  const showError = useCallback((codigo: CodigoError, error?: unknown, onDismiss?: () => void) => {
    const info = ERRORES[codigo];
    const tecnico = mensajeTecnico(error);
    if (__DEV__ && error !== undefined) console.warn(`[${codigo}]`, error);
    setConfig({
      titulo: info.titulo,
      mensaje: info.mensaje,
      labelConfirmar: 'Entendido',
      onConfirmar: onDismiss ?? (() => {}),
      soloConfirmar: true,
      codigo,
      detalle: detalleError(codigo, { version: APP_VERSION, plataforma: nombrePlataforma() }, tecnico),
    });
  }, []);

  return (
    <AlertContext.Provider value={{ showAlert, showConfirm, showError }}>
      {children}
      {config && <AlertModal key={`${config.titulo}|${config.codigo ?? ''}`} config={config} onClose={() => close(config)} />}
    </AlertContext.Provider>
  );
}

export function useAlert(): AlertContextValue {
  const ctx = useContext(AlertContext);
  if (!ctx) throw new Error('useAlert debe usarse dentro de AlertProvider');
  return ctx;
}
