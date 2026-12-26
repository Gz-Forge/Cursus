import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, Platform, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import QRCode from 'react-native-qrcode-svg';
import { useTema } from '../theme/ThemeContext';
import { useAlert } from '../contexts/AlertContext';
import { abrirUrl } from '../utils/abrirUrl';
import { urlReporte } from '../utils/linkReporte';
import { isTauri } from '../utils/platform';
import { APP_VERSION } from '../utils/novedades';
import { estadoA11y } from '../utils/estadoA11y';

// ── Reemplazá estas URLs cuando estén disponibles ──────────────────────────
const PAYPAL_URL        = 'https://www.paypal.com/donate/?hosted_button_id=VNC65GKZYCJWL';
const GITHUB_SPONSORS_URL = 'https://github.com/sponsors/Gz-Forge';
const PLAY_STORE_URL    = 'https://play.google.com/store/apps/details?id=com.gzforge.cursus';
const MICROSOFT_STORE_URL = 'https://apps.microsoft.com/detail/9PJGCNX9R9BG';
const APP_STORE_URL     = 'https://apps.apple.com/app/id/TU_APP_ID';

const TIENDAS = [
  { nombre: 'Play Store', url: PLAY_STORE_URL },
  { nombre: 'Microsoft Store', url: MICROSOFT_STORE_URL },
] as const;

interface SliderTiendasProps {
  indice: number;
  onCambiar: (i: number) => void;
  paginas?: React.ReactNode[];
  acento: string;
  texto: string;
  textoSecundario: string;
  borde: string;
}

function SliderTiendas({ indice, onCambiar, paginas, acento, texto, textoSecundario, borde }: SliderTiendasProps) {
  const [ancho, setAncho] = useState(0);
  const scrollRef = useRef<ScrollView>(null);

  const seleccionar = (i: number) => {
    onCambiar(i);
    if (paginas && ancho > 0) scrollRef.current?.scrollTo({ x: i * ancho, animated: true });
  };

  const elegirPorPosicion = (x: number, pagina: number) => {
    if (pagina <= 0) return;
    const i = Math.round(x / pagina);
    if (i >= 0 && i < TIENDAS.length) onCambiar(i);
  };
  const alTerminarScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) =>
    elegirPorPosicion(e.nativeEvent.contentOffset.x, ancho);

  // El navegador no avisa cuando termina el deslizamiento: se espera a que deje de moverse.
  const espera = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (espera.current) clearTimeout(espera.current); }, []);
  const alMoverEnWeb = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = e.nativeEvent.contentOffset.x;
    const pagina = e.nativeEvent.layoutMeasurement.width;
    if (espera.current) clearTimeout(espera.current);
    espera.current = setTimeout(() => elegirPorPosicion(x, pagina), 150);
  };

  return (
    <View style={{ width: '100%' }} onLayout={e => setAncho(e.nativeEvent.layout.width)}>
      <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: borde, marginBottom: paginas ? 16 : 14 }}>
        {TIENDAS.map((t, i) => {
          const activa = i === indice;
          return (
            <TouchableOpacity
              accessibilityRole="button" {...estadoA11y({ selected: activa })}
              key={t.nombre}
              onPress={() => seleccionar(i)}
              activeOpacity={0.7}
              style={{
                flex: 1, alignItems: 'center', paddingVertical: 10,
                borderBottomWidth: 2, borderBottomColor: activa ? acento : 'transparent', marginBottom: -1,
              }}
            >
              <Text style={{ color: activa ? texto : textoSecundario, fontWeight: activa ? '700' : '500', fontSize: 14 }}>
                {t.nombre}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {paginas && ancho > 0 && (
        <ScrollView
          ref={scrollRef}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={alTerminarScroll}
          onScroll={Platform.OS === 'web' ? alMoverEnWeb : undefined}
          contentOffset={{ x: indice * ancho, y: 0 }}
          scrollEventThrottle={16}
        >
          {paginas.map((p, i) => (
            <View key={i} style={{ width: ancho, alignItems: 'center' }}>{p}</View>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

export function DonacionScreen() {
  // 2.1.6: usa el tema activo, incluido el personalizado, como las demás pantallas.
  const tema = useTema();
  const isWeb = Platform.OS === 'web';
  const { showAlert } = useAlert();
  const [tiendaResena, setTiendaResena] = useState(0);
  const [tiendaQr, setTiendaQr] = useState(0);

  const abrir = async (url: string) => {
    try {
      await abrirUrl(url);
    } catch {
      showAlert('Error', 'No se pudo abrir el enlace. Verificá tu conexión.');
    }
  };

  return (
    <SafeAreaView edges={['left', 'right']} style={{ flex: 1, backgroundColor: tema.fondo }}>
      <ScrollView contentContainerStyle={{ padding: 28, alignItems: 'center' }}>
        <View style={isWeb ? { maxWidth: 480, width: '100%', alignItems: 'center' } : { width: '100%', alignItems: 'center' }}>

          {/* ── Encabezado (punto 136: primero lo gratis, después donar) ── */}
          <Text style={{ fontSize: 48, marginBottom: 12 }}>❤️</Text>
          <Text style={{ color: tema.texto, fontSize: 20, fontWeight: '700', marginBottom: 14, textAlign: 'center' }}>
            Apoyar la app
          </Text>
          <Text style={{ color: tema.textoSecundario, fontSize: 15, textAlign: 'center', lineHeight: 24, marginBottom: 28 }}>
            Hay formas de ayudar que no cuestan nada.{'\n'}
            Desde ya, ¡gracias!
          </Text>

          {/* ── Dejar reseña ── */}
          <Text style={{ fontSize: 38, marginBottom: 10 }}>⭐</Text>
          <Text style={{ color: tema.texto, fontSize: 18, fontWeight: '700', marginBottom: 10, textAlign: 'center' }}>
            Dejar una reseña
          </Text>
          <Text style={{ color: tema.textoSecundario, fontSize: 14, textAlign: 'center', lineHeight: 21, marginBottom: 20 }}>
            Una reseña de 5 estrellas ayuda mucho a que más estudiantes encuentren la app.
          </Text>

          <SliderTiendas
            indice={tiendaResena}
            onCambiar={setTiendaResena}
            acento={tema.acentoTexto ?? tema.acento}
            texto={tema.texto}
            textoSecundario={tema.textoSecundario}
            borde={tema.borde}
          />
          <TouchableOpacity
            onPress={() => abrir(TIENDAS[tiendaResena].url)}
            activeOpacity={0.85}
            style={{
              backgroundColor: tema.tarjeta, paddingVertical: 14,
              borderRadius: 12, width: '100%', alignItems: 'center',
              borderWidth: 1.5, borderColor: tema.acentoLineas ?? tema.acento,
            }}
          >
            <Text style={{ color: tema.acentoTexto ?? tema.acento, fontWeight: '700', fontSize: 15 }}>
              ⭐  Reseñar en {TIENDAS[tiendaResena].nombre}
            </Text>
          </TouchableOpacity>

          {Platform.OS !== 'android' && (
            <Text style={{ color: tema.textoSecundario, fontSize: 12, textAlign: 'center', marginTop: 10 }}>
              Próximamente disponible en App Store.
            </Text>
          )}

          <View style={{ width: '100%', height: 1, backgroundColor: tema.borde, marginVertical: 32 }} />

          {/* ── Compartir la app ── */}
          <Text style={{ fontSize: 38, marginBottom: 10 }}>📲</Text>
          <Text style={{ color: tema.texto, fontSize: 18, fontWeight: '700', marginBottom: 10, textAlign: 'center' }}>
            Compartir la app
          </Text>
          <Text style={{ color: tema.textoSecundario, fontSize: 14, textAlign: 'center', lineHeight: 21, marginBottom: 20 }}>
            Mostrá este QR a un compañero para que descargue Cursus.
          </Text>
          <SliderTiendas
            indice={tiendaQr}
            onCambiar={setTiendaQr}
            acento={tema.acentoTexto ?? tema.acento}
            texto={tema.texto}
            textoSecundario={tema.textoSecundario}
            borde={tema.borde}
            paginas={TIENDAS.map(t => (
              <View
                key={t.nombre}
                style={{ backgroundColor: '#ffffff', borderRadius: 16, padding: 16, marginBottom: 10,
                  shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 3 }}
              >
                <QRCode
                  value={t.url}
                  size={160}
                  color="#121212"
                  backgroundColor="#ffffff"
                />
              </View>
            ))}
          />
          <Text style={{ color: tema.textoSecundario, fontSize: 11, textAlign: 'center', lineHeight: 17, marginBottom: 4 }}>
            Al escanearlo lo lleva a la {TIENDAS[tiendaQr].nombre} para descargar la app.{'\n'}Por ahora disponible para Android y Windows.{'\n'}
          </Text>

          <View style={{ width: '100%', height: 1, backgroundColor: tema.borde, marginVertical: 32 }} />

          {/* ── Donar ── */}
          <Text style={{ fontSize: 38, marginBottom: 10 }}>💙</Text>
          <Text style={{ color: tema.texto, fontSize: 18, fontWeight: '700', marginBottom: 10, textAlign: 'center' }}>
            Donar
          </Text>
          <Text style={{ color: tema.textoSecundario, fontSize: 14, textAlign: 'center', lineHeight: 21, marginBottom: 20 }}>
            Solo si la app te sirvió y te lo podés permitir.
          </Text>
          <TouchableOpacity
            onPress={() => abrir(PAYPAL_URL)}
            activeOpacity={0.85}
            style={{
              backgroundColor: '#0070BA',
              paddingVertical: 15, paddingHorizontal: 48,
              borderRadius: 12, width: '100%', alignItems: 'center',
              shadowColor: '#0070BA', shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 4 },
              elevation: 4, marginBottom: 12,
            }}
          >
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 16, letterSpacing: 0.3 }}>
              💙  Donar con PayPal
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => abrir(GITHUB_SPONSORS_URL)}
            activeOpacity={0.85}
            style={{
              backgroundColor: '#24292F',
              paddingVertical: 15, paddingHorizontal: 48,
              borderRadius: 12, width: '100%', alignItems: 'center',
              shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 4 },
              elevation: 4,
            }}
          >
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 16, letterSpacing: 0.3 }}>
              🤍  Apoyar en GitHub Sponsors
            </Text>
          </TouchableOpacity>

          <View style={{ width: '100%', height: 1, backgroundColor: tema.borde, marginVertical: 32 }} />

          {/* ── Reportar bug / sugerir feature ── */}
          <Text style={{ fontSize: 38, marginBottom: 10 }}>🐛</Text>
          <Text style={{ color: tema.texto, fontSize: 18, fontWeight: '700', marginBottom: 10, textAlign: 'center' }}>
            Reportar un problema o sugerencia
          </Text>
          <Text style={{ color: tema.textoSecundario, fontSize: 14, textAlign: 'center', lineHeight: 21, marginBottom: 20 }}>
            ¿Encontraste un error o tenés una idea?{'\n'}Tu feedback nos ayuda a mejorar la app.
          </Text>

          <TouchableOpacity
            onPress={() => abrir(urlReporte(
              isTauri() ? 'Windows (Microsoft Store)' : Platform.OS === 'android' ? 'Android' : null,
              APP_VERSION,
            ))}
            activeOpacity={0.85}
            style={{
              backgroundColor: tema.tarjeta, paddingVertical: 14,
              borderRadius: 12, width: '100%', alignItems: 'center',
              borderWidth: 1.5, borderColor: tema.acentoLineas ?? tema.acento,
            }}
          >
            <Text style={{ color: tema.acentoTexto ?? tema.acento, fontWeight: '700', fontSize: 15 }}>
              📝  Abrir formulario
            </Text>
          </TouchableOpacity>

          <View style={{ height: 20 }} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
