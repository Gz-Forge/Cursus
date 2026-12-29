import { useCallback, useEffect, useState } from 'react';
import { Platform, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useStore } from './src/store/useStore';
import { RootNavigator } from './src/navigation/RootNavigator';
import { ThemeProvider } from './src/theme/ThemeContext';
import { AlertProvider } from './src/contexts/AlertContext';
import { GlobalErrorBoundary } from './src/components/GlobalErrorBoundary';
import { NovedadesModal } from './src/components/NovedadesModal';
import { Tutorial } from './src/tutorial/CapaTutorial';
import { CapaAvisos } from './src/components/AvisoBreve';
import { ProteccionDatos } from './src/components/ProteccionDatos';
import { useZonaHoraria } from './src/hooks/useZonaHoraria';

export default function App() {
  const cargar = useStore(s => s.cargar);
  const cargado = useStore(s => s.cargado);
  useZonaHoraria();

  const [errorCarga, setErrorCarga] = useState(false);

  const iniciar = useCallback(() => {
    setErrorCarga(false);
    cargar().catch(e => { if (__DEV__) console.error('[App] cargar falló:', e); setErrorCarga(true); });
  }, [cargar]);

  useEffect(() => { iniciar(); }, [iniciar]);

  // Deshabilitar menú contextual del clic derecho en web (browser y Tauri)
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const bloquear = (e: Event) => e.preventDefault();
    document.addEventListener('contextmenu', bloquear);
    return () => document.removeEventListener('contextmenu', bloquear);
  }, []);

  // Antes quedaba la pantalla en blanco. Los datos no se tocan: solo no se pudieron leer.
  if (errorCarga && !cargado) return (
    <View style={{ flex: 1, backgroundColor: '#121212', justifyContent: 'center', padding: 24 }}>
      <Text style={{ color: '#fff', fontSize: 18, fontWeight: '700', marginBottom: 8 }}>No pudimos leer tus datos</Text>
      <Text style={{ color: '#AAAAAA', fontSize: 14, marginBottom: 20 }}>
        No se borró nada. Cerrá otras apps, revisá que haya espacio libre y probá de nuevo.
      </Text>
      <TouchableOpacity onPress={iniciar} accessibilityRole="button"
        style={{ backgroundColor: '#BB86FC', borderRadius: 10, padding: 14, alignItems: 'center' }}>
        <Text style={{ color: '#121212', fontWeight: '700' }}>Reintentar</Text>
      </TouchableOpacity>
    </View>
  );
  if (!cargado) return null;
  return (
    <GlobalErrorBoundary>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SafeAreaProvider>
          <ThemeProvider>
            <AlertProvider>
              <RootNavigator />
              {/* Por encima de la barra de pestañas y del botón "+" */}
              <CapaAvisos separacion={Platform.OS === 'web' ? 92 : 144} />
              <Tutorial />
              <NovedadesModal />
              <ProteccionDatos />
            </AlertProvider>
          </ThemeProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </GlobalErrorBoundary>
  );
}
