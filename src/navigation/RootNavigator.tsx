// Cursus/src/navigation/RootNavigator.tsx
import React, { useEffect, useMemo } from 'react';
import { StatusBar } from 'expo-status-bar';
import { View, Platform, Text } from 'react-native';
import { NavigationContainer, DarkTheme, DefaultTheme, StackActions, useIsFocused } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createStackNavigator } from '@react-navigation/stack';
import { useTema } from '../theme/ThemeContext';
import { useStore } from '../store/useStore';
import { CarreraScreen } from '../screens/CarreraScreen';
import { MetricsScreen } from '../screens/MetricsScreen';
import { ConfigScreen } from '../screens/ConfigScreen';
import { DonacionScreen } from '../screens/DonacionScreen';
import { EditMateriaScreen } from '../screens/EditMateriaScreen';
import { CrearMateriaScreen } from '../screens/CrearMateriaScreen';
import { TarjetaConfigScreen } from '../screens/TarjetaConfigScreen';
import { HorarioScreen } from '../screens/HorarioScreen';
import { ImportarExportarScreen } from '../screens/ImportarExportarScreen';
import { CopiasScreen } from '../screens/CopiasScreen';
import { PromptsIAScreen } from '../screens/PromptsIAScreen';
import { TemaPersonalizadoScreen } from '../screens/TemaPersonalizadoScreen';
import { WebSidebar } from './WebSidebar';
import { navegacion } from './navegacion';
import { crearSincronizador } from '../utils/historialNavegador';
import { ancla } from '../tutorial/anclas';

const Tab = createBottomTabNavigator();
const Stack = createStackNavigator();

/** El tutorial señala la pestaña por su ícono (en escritorio esta barra no se ve: señala la lateral). */
function IconoPestana({ nombre, icono }: { nombre: string; icono: string }) {
  return <View ref={Platform.OS === 'web' ? undefined : ancla(`tab-${nombre}`)} collapsable={false}><Text maxFontSizeMultiplier={1.2}>{icono}</Text></View>;
}

/** En la web, las pestañas que no se ven siguen montadas detrás: que el teclado no entre en sus controles. */
function SoloEnfocada({ children }: { children: React.ReactElement }) {
  const enfocada = useIsFocused();
  return <div inert={!enfocada} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, minWidth: 0 }}>{children}</div>;
}

function TabNavigator() {
  const tema = useTema();
  const colorLabelsTab = useStore(s =>
    s.config.tema === 'personalizado'
      ? (s.config.temaPersonalizado?.colorLabelsTab ?? tema.textoSecundario)
      : tema.textoSecundario
  );
  return (
    <Tab.Navigator
      screenLayout={Platform.OS === 'web' ? ({ children }) => <SoloEnfocada>{children}</SoloEnfocada> : undefined}
      screenOptions={{
        tabBarStyle: Platform.OS === 'web'
          ? { display: 'none' }
          : { backgroundColor: tema.fondo, borderTopColor: tema.borde },
        tabBarActiveTintColor: tema.acentoFondo ?? tema.acento,
        tabBarInactiveTintColor: colorLabelsTab,
        // Con letra grande en el teléfono, los nombres se cortaban y pisaban el borde de abajo.
        ...(Platform.OS === 'web' ? {} : {
          tabBarLabel: ({ color, children }: { color: string; children: string }) => (
            <Text numberOfLines={1} maxFontSizeMultiplier={1.4} style={{ color, fontSize: 10 }}>{children}</Text>
          ),
        }),
        headerStyle: { backgroundColor: tema.fondo },
        headerTintColor: tema.texto,
        headerShadowVisible: false,
      }}
    >
      <Tab.Screen name="Carrera"       component={CarreraScreen}   options={{ tabBarIcon: () => <IconoPestana nombre="Carrera" icono="🎓" /> }} />
      <Tab.Screen name="Horarios"      component={HorarioScreen}   options={{ tabBarIcon: () => <IconoPestana nombre="Horarios" icono="📅" /> }} />
      <Tab.Screen name="Métricas"      component={MetricsScreen}   options={{ tabBarIcon: () => <IconoPestana nombre="Métricas" icono="📊" /> }} />
      <Tab.Screen name="Ajustes"       component={ConfigScreen}     options={{ tabBarIcon: () => <IconoPestana nombre="Ajustes" icono="⚙️" /> }} />
      <Tab.Screen name="Apoyar"         component={DonacionScreen}  options={{ tabBarIcon: () => <IconoPestana nombre="Apoyar" icono="❤️" /> }} />
    </Tab.Navigator>
  );
}

export function RootNavigator() {
  const navRef = navegacion;
  const tema = useTema();
  const materias = useStore(s => s.materias);
  // Atrás del navegador: vuelve a la pantalla anterior en vez de salir de Cursus.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const { alNavegar, alVolver } = crearSincronizador(
      window.history,
      () => (navRef.isReady() ? navRef.getRootState()?.index ?? 0 : 0),
      pantallas => navRef.dispatch(StackActions.pop(pantallas)),
    );
    const alPop = (e: PopStateEvent) => {
      alVolver(e.state);
      // Al volver, el navegador repone en la pestaña el título guardado con esa entrada: se escribe el de la pantalla.
      setTimeout(() => {
        const titulo = document.title;
        document.title = '';
        document.title = titulo;
      }, 50);
    };
    window.addEventListener('popstate', alPop);
    const quitar = navRef.addListener('state', alNavegar);
    return () => { window.removeEventListener('popstate', alPop); quitar(); };
  }, [navRef]);
  // Un archivo soltado fuera de su recuadro: el navegador lo abriría en lugar de Cursus.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const frenar = (e: DragEvent) => {
      if (e.defaultPrevented || !e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'none';
    };
    window.addEventListener('dragover', frenar);
    window.addEventListener('drop', frenar);
    return () => { window.removeEventListener('dragover', frenar); window.removeEventListener('drop', frenar); };
  }, []);
  // Luminancia aproximada del fondo para elegir la base clara u oscura de react-navigation.
  const hex = /^#[0-9a-f]{6}$/i.test(tema.fondo) ? tema.fondo : '#121212';
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const fondoClaro = (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.5;
  // Memorizado: un objeto nuevo en cada render hace que la navegación se vuelva a dibujar entera.
  const temaNavegacion = useMemo(() => {
    const base = fondoClaro ? DefaultTheme : DarkTheme;
    return {
      ...base,
      colors: { ...base.colors, primary: tema.acento, background: tema.fondo, card: tema.fondo, text: tema.texto, border: tema.borde },
    };
  }, [fondoClaro, tema.acento, tema.fondo, tema.texto, tema.borde]);

  return (
    <View style={{ flex: 1, flexDirection: Platform.OS === 'web' ? 'row' : 'column' }}>
      {/* Hora y batería del teléfono: oscuras si el fondo es claro, claras si es oscuro */}
      {Platform.OS !== 'web' && <StatusBar style={fondoClaro ? 'dark' : 'light'} />}
      {Platform.OS === 'web' && <WebSidebar navRef={navRef} />}
      <NavigationContainer
        ref={navRef}
        // Colores de navegación desde el tema de la app: así el encabezado, su título y la flecha
        // de volver siempre contrastan (antes quedaba el encabezado por defecto con la flecha del color del fondo).
        theme={temaNavegacion}
        onReady={() => {
          const incompleta = materias.find(
            m => !m.nombre.trim() || !(m.semestre >= 1)
          );
          if (incompleta) {
            (navRef.navigate as any)('EditMateria', {
              materiaId: incompleta.id,
              incompleta: true,
            });
          }
        }}
      >
        <Stack.Navigator
          screenOptions={{
            headerShown: false,
            headerBackAccessibilityLabel: 'Volver',
            headerStyle: { backgroundColor: tema.fondo, borderBottomColor: tema.borde },
            headerTintColor: tema.texto,
            headerTitleStyle: { color: tema.texto },
          }}
        >
          <Stack.Screen name="Tabs" component={TabNavigator} />
          <Stack.Screen name="EditMateria" component={EditMateriaScreen}
            options={{ headerShown: true, title: 'Editar materia' }} />
          <Stack.Screen name="CrearMateria" component={CrearMateriaScreen}
            options={{ headerShown: true, title: 'Crear materia' }} />
          <Stack.Screen name="TarjetaConfig" component={TarjetaConfigScreen}
            options={{ headerShown: true, title: 'Configurar tarjetas' }} />
          <Stack.Screen
            name="ImportarExportar"
            component={ImportarExportarScreen}
            options={{ headerShown: true, title: 'Importar / Exportar' }}
          />
          <Stack.Screen name="Copias" component={CopiasScreen}
            options={{ headerShown: true, title: 'Copias de seguridad' }} />
          <Stack.Screen
            name="PromptsIA"
            component={PromptsIAScreen}
            options={{ headerShown: true, title: 'Prompts para IA' }}
          />
          <Stack.Screen
            name="TemaPersonalizado"
            component={TemaPersonalizadoScreen}
            options={{ headerShown: true, title: 'Personalizar tema' }}
          />
        </Stack.Navigator>
      </NavigationContainer>
    </View>
  );
}
