// src/components/SyncDispositivosModal.tsx
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { naranjaAviso, verdeBien } from '../theme/contraste';
import { View, Text, TouchableOpacity,
  KeyboardAvoidingView, Platform, TextInput,
} from 'react-native';
import { Modal } from './ModalApp';
import QRCode from 'react-native-qrcode-svg';
import Svg, { Rect, Path } from 'react-native-svg';
import { copiarTexto } from '../utils/copiar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTema } from '../theme/ThemeContext';
import { showAviso } from '../utils/avisos';
import { useCopiaPrevia } from '../hooks/useCopiaPrevia';
import { useUnaVez } from '../hooks/useUnaVez';
import { useStore } from '../store/useStore';
import { borrarSesionSync, crearSesionSync, leerSesionSync } from '../utils/syncServidor';
import { claveValida, generarClave, requisitosClave } from '../utils/claveSync';
import {
  capturarSnapshot, aplicarPerfilSync,
  comprimirPayload, descomprimirPayload,
} from '../utils/deviceSnapshot';
import { hayLugarParaPerfil, MAX_PERFILES, perfilesPropios } from '../utils/perfiles';
import { QrScannerModal } from './QrScannerModal';
import { encryptPayload, decryptPayload } from '../utils/crypto';
import { CodigoError, codigoAlSubir, mensajeTecnico } from '../utils/errores';
import { formatearCuentaRegresiva } from '../utils/fecha';
import { ProgresoPasos } from './ProgresoPasos';
import { pasoFlujo } from '../utils/sincronizar';
import { ErrorConCodigo } from './ErrorConCodigo';
import { CajaVentana } from './CajaVentana';
import { FondoVentana } from './FondoVentana';
import { HOJA } from '../utils/anchoPantalla';

type Estado =
  | 'idle'
  | 'emisor_ingresando_clave'
  | 'emisor_subiendo'
  | 'emisor_listo'
  | 'receptor_escaneando'
  | 'receptor_descargando'
  | 'receptor_ingresando_clave'
  | 'receptor_desencriptando'
  | 'receptor_confirmando'
  | 'receptor_aplicando'
  | 'receptor_listo'
  | 'error';

interface Props {
  visible: boolean;
  onCerrar: () => void;
}

const EXPIRY_MS = 10 * 60 * 1000; // 10 minutos
export function SyncDispositivosModal({ visible, onCerrar }: Props) {
  const { bottom: bottomInset } = useSafeAreaInsets();
  const safeBottomModal = Math.max(bottomInset, Platform.OS === 'android' ? 24 : 0);
  const tema = useTema();
  const hacerCopiaPrevia = useCopiaPrevia();
  const unaVez = useUnaVez();
  const { perfiles, perfilActivoId } = useStore();
  const [estado, setEstado] = useState<Estado>('idle');
  const [code, setCode] = useState('');
  const [expiryTs, setExpiryTs] = useState(0);
  const [codigoManual, setCodigoManual] = useState('');
  // Copiar el código al tocarlo: el recuadro se pone verde y el texto de abajo confirma un momento.
  const [copiado, setCopiado] = useState<'ok' | 'error' | null>(null);
  const timerCopiado = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timerCopiado.current) clearTimeout(timerCopiado.current); }, []);
  const copiarCodigo = async (texto: string) => {
    const ok = await copiarTexto(texto);
    setCopiado(ok ? 'ok' : 'error');
    if (timerCopiado.current) clearTimeout(timerCopiado.current);
    timerCopiado.current = setTimeout(() => setCopiado(null), 1800);
  };
  const [mostrarScanner, setMostrarScanner] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [errorCodigo, setErrorCodigo] = useState<CodigoError>('SYNC-01');
  const [pasoEmisor, setPasoEmisor] = useState(1);
  const [ahora, setAhora] = useState(() => Date.now());
  const [pendingPayload, setPendingPayload] = useState<import('../utils/deviceSnapshot').DeviceSyncPayload | null>(null);
  const [pendingCode, setPendingCode] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [errorClave, setErrorClave] = useState('');
  const [encryptedBlob, setEncryptedBlob] = useState('');

  /** Cambia al cancelar o cerrar: lo que quedó en camino (subir, bajar, descifrar) ya no toca la pantalla. */
  const intento = useRef(0);
  const resetear = useCallback(() => {
    intento.current++;
    setEstado('idle');
    setCode('');
    setExpiryTs(0);
    setCodigoManual('');
    setMostrarScanner(false);
    setErrorMsg('');
    setErrorCodigo('SYNC-01');
    setPasoEmisor(1);
    setPendingPayload(null);
    setPendingCode('');
    setPassphrase('');
    setShowPass(false);
    setErrorClave('');
    setEncryptedBlob('');
  }, []);

  /** Vuelve al paso que falló, con lo que ya se había escrito. */
  const reintentar = () => {
    if (errorCodigo === 'SYNC-01' || errorCodigo === 'SYNC-06' || errorCodigo === 'SYNC-07') setEstado('emisor_ingresando_clave');
    else if (errorCodigo === 'SYNC-05' && pendingPayload) setEstado('receptor_confirmando');
    else if (errorCodigo === 'SYNC-02' || errorCodigo === 'SYNC-04') setEstado('receptor_escaneando');
    else resetear();
  };

  useEffect(() => {
    if (!visible) resetear();
  }, [visible, resetear]);

  // Oculta el ícono nativo de "mostrar contraseña" del browser en web/Tauri
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const id = 'cursus-hide-pw-reveal';
    if (document.getElementById(id)) return;
    const el = document.createElement('style');
    el.id = id;
    el.textContent = [
      'input::-ms-reveal { display: none !important; }',
      'input::-ms-clear { display: none !important; }',
      'input::-webkit-contacts-auto-fill-button { display: none !important; }',
      'input::-webkit-credentials-auto-fill-button { display: none !important; }',
    ].join(' ');
    document.head.appendChild(el);
  }, []);

  const fallar = (codigo: CodigoError, e?: unknown) => {
    if (__DEV__ && e !== undefined) console.warn(`[SyncDispositivosModal] ${codigo}`, e);
    setErrorCodigo(codigo);
    setErrorMsg(mensajeTecnico(e) ?? '');
    setEstado('error');
  };

  // Cuenta regresiva del código (punto 131): un tic por segundo mientras se muestra
  useEffect(() => {
    if (estado !== 'emisor_listo') return;
    setAhora(Date.now());
    const id = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(id);
  }, [estado]);

  // ── EMISOR ──────────────────────────────────────────────────────────────────

  const iniciarEmisor = async (claveEmisor: string) => {
    const mio = intento.current;
    const cancelado = () => mio !== intento.current;
    setPasoEmisor(1);
    setEstado('emisor_subiendo');
    // Pausas cortas para que React pinte cada paso antes del trabajo pesado
    const pintar = () => new Promise<void>(r => setTimeout(r, 0));
    try {
      await pintar();
      const payload = await capturarSnapshot();
      const comprimido = comprimirPayload(payload);
      if (cancelado()) return;
      setPasoEmisor(2);
      await pintar();
      const datos = await encryptPayload(comprimido, claveEmisor);
      if (cancelado()) return;
      setPasoEmisor(3);
      const inicio = Date.now();
      const { codigo } = await crearSesionSync(datos);
      if (cancelado()) {
        // Nadie va a ver ese código: los datos no se quedan esperando en el servidor.
        await borrarSesionSync(codigo).catch(() => {});
        return;
      }

      // El servidor da 10 minutos desde que recibe los datos. Se cuentan con el reloj de este dispositivo:
      // si está corrido, compararlo con la hora del servidor daba el código por vencido al instante.
      setExpiryTs(inicio + EXPIRY_MS);
      setAhora(Date.now());
      setCode(codigo);
      setEstado('emisor_listo');
    } catch (e: any) {
      if (!cancelado()) fallar(codigoAlSubir(e), e);
    }
  };

  // ── RECEPTOR ────────────────────────────────────────────────────────────────

  const descargarComoReceptor = async (inputCode: string) => {
    const trimmed = inputCode.trim().toUpperCase();
    if (trimmed.length !== 8) {
      showAviso('Código inválido', 'El código debe tener exactamente 8 caracteres.');
      return;
    }
    const mio = intento.current;
    setCodigoManual(trimmed);
    setEstado('receptor_descargando');
    try {
      const datos = await leerSesionSync(trimmed);
      if (mio !== intento.current) return;
      if (!datos) {
        fallar('SYNC-02', `Código ${trimmed} sin datos`);
        return;
      }

      setEncryptedBlob(datos);
      setPendingCode(trimmed);
      setPassphrase('');
      setShowPass(false);
      setErrorClave('');
      setEstado('receptor_ingresando_clave');
    } catch (e: any) {
      if (mio === intento.current) fallar('SYNC-04', e);
    }
  };

  const aplicarClave = async () => {
    const mio = intento.current;
    setErrorClave('');
    setEstado('receptor_desencriptando');
    // Yield al event loop para que React pinte la pantalla de carga antes de
    // que PBKDF2 tome el hilo JS
    await new Promise<void>(r => setTimeout(r, 0));
    try {
      const comprimido = await decryptPayload(encryptedBlob, passphrase);
      if (mio !== intento.current) return;
      const syncPayload = descomprimirPayload(comprimido);
      setPendingPayload(syncPayload);
      setEstado('receptor_confirmando');
    } catch (e: any) {
      if (mio !== intento.current) return;
      setErrorClave(e?.message ?? 'Contraseña incorrecta — verificá que sea la misma que ingresó el emisor');
      setEstado('receptor_ingresando_clave');
    }
  };

  const aplicarPendingSync = async (target: 'nuevo' | string) => {
    if (!pendingPayload) return;
    const mio = intento.current;
    if (!(await hacerCopiaPrevia('sincronizar')) || mio !== intento.current) return;
    setEstado('receptor_aplicando');
    try {
      await aplicarPerfilSync(pendingPayload, target);
      // Si no se puede borrar, el servidor la elimina sola al vencer.
      await borrarSesionSync(pendingCode).catch(() => {});
      if (mio !== intento.current) {
        showAviso('Sincronización completa', 'Los datos del otro dispositivo ya están en este.');
        return;
      }
      setPendingPayload(null);
      setPendingCode('');
      setEstado('receptor_listo');
    } catch (e: any) {
      if (mio === intento.current) fallar('SYNC-05', e);
      else showAviso('No se pudieron aplicar los datos', 'Probá de nuevo desde "Pasar a otro dispositivo".');
    }
  };

  const handleSyncDetectado = ({ code: scannedCode }: { code: string; exp: number }) => {
    descargarComoReceptor(scannedCode);
  };

  // ── Render ───────────────────────────────────────────────────────────────────

  const btnStyle = (color = tema.acentoFondo ?? tema.acento) => ({
    backgroundColor: color,
    padding: 14, borderRadius: 10, alignItems: 'center' as const, marginBottom: 10,
  });

  // No usar tema.borde de fondo: en "Alto contraste" es blanco y el texto no se lee.
  const btnDeshabilitado = [btnStyle(tema.tarjeta), { borderWidth: 1, borderColor: tema.borde, opacity: 0.6 }];

  // Valor del QR: JSON con type + code + exp para que el scanner valide expiración
  const qrPayload = JSON.stringify({
    type: 'cursus-device-sync',
    code,
    exp: expiryTs,
  });

  const renderContenido = () => {
    switch (estado) {
      case 'idle':
        return (
          <View>
            <Text style={{ color: tema.texto, fontSize: 16, fontWeight: '700', textAlign: 'center', marginBottom: 6 }}>
              Sincronizar dispositivos
            </Text>
            <Text style={{ color: tema.textoSecundario, fontSize: 13, textAlign: 'center', marginBottom: 24, lineHeight: 20 }}>
              Pasá tu carrera, notas y horarios de un dispositivo a otro.{'\n'}
              En el otro dispositivo elegí la opción contraria.
            </Text>
            <TouchableOpacity onPress={() => { setPassphrase(''); setShowPass(false); setEstado('emisor_ingresando_clave'); }} style={btnStyle()}>
              <Text style={{ color: tema.sobreAcento, fontWeight: '700', fontSize: 15 }}>📤  Enviar mis datos</Text>
              <Text style={{ color: tema.sobreAcento, opacity: 0.85, fontSize: 11, marginTop: 2 }}>
                Desde este dispositivo al otro
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setEstado('receptor_escaneando')}
              style={[btnStyle(), { backgroundColor: tema.tarjeta, borderWidth: 1, borderColor: tema.acentoLineas ?? tema.acento }]}
            >
              <Text style={{ color: tema.acentoTexto ?? tema.acento, fontWeight: '700', fontSize: 15 }}>📥  Recibir datos</Text>
              <Text style={{ color: tema.textoSecundario, fontSize: 11, marginTop: 2 }}>
                Desde el otro dispositivo a este
              </Text>
            </TouchableOpacity>
          </View>
        );

      case 'emisor_ingresando_clave':
        return (
          <View>
            <Text style={{ color: tema.texto, fontSize: 16, fontWeight: '700', textAlign: 'center', marginBottom: 6 }}>
              Contraseña de sincronización
            </Text>
            <Text style={{ color: tema.textoSecundario, fontSize: 13, textAlign: 'center', marginBottom: 20, lineHeight: 20 }}>
              Elegí una clave temporal para proteger tus datos.{'\n'}
              En el otro dispositivo vas a tener que escribirla.
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: tema.tarjeta, borderRadius: 8, marginBottom: 16 }}>
              <TextInput
                accessibilityLabel="Contraseña"
                value={passphrase}
                onChangeText={setPassphrase}
                secureTextEntry={!showPass}
                // A la vista es un texto común: sin esto el teclado le pone mayúscula y lo sugiere después.
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="off"
                placeholder="Escribí una contraseña"
                placeholderTextColor={tema.textoSecundario}
                autoFocus
                style={{ flex: 1, color: tema.texto, padding: 12, fontSize: 16 }}
              />
              <TouchableOpacity onPress={() => setShowPass(v => !v)} accessibilityRole="button" accessibilityLabel={showPass ? 'Ocultar clave' : 'Mostrar clave'} style={{ paddingHorizontal: 12 }}>
                <Text style={{ fontSize: 18 }}>{showPass ? '🙈' : '👁'}</Text>
              </TouchableOpacity>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginTop: -6, marginBottom: 16 }}>
              <View>
                {requisitosClave(passphrase).map(r => (
                  <Text key={r.texto} accessibilityLabel={`${r.texto}: ${r.cumple ? 'cumple' : 'falta'}`}
                    style={{ color: r.cumple ? verdeBien(tema.superficie) : tema.textoSecundario, fontSize: 12, lineHeight: 19 }}>
                    {r.cumple ? '✓' : '○'} {r.texto}
                  </Text>
                ))}
              </View>
              <TouchableOpacity
                onPress={() => { setPassphrase(generarClave()); setShowPass(true); }}
                accessibilityRole="button" accessibilityLabel="Generar una contraseña"
                style={{ paddingVertical: 8, paddingLeft: 12 }}
              >
                <Text style={{ color: tema.acentoTexto ?? tema.acento, fontWeight: '700', fontSize: 14 }}>Generar</Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity
              onPress={() => unaVez(() => iniciarEmisor(passphrase))}
              disabled={!claveValida(passphrase)}
              style={claveValida(passphrase) ? btnStyle() : btnDeshabilitado}
            >
              <Text style={{ color: claveValida(passphrase) ? tema.sobreAcento : tema.textoSecundario, fontWeight: '700', fontSize: 15 }}>Continuar →</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={resetear} style={[btnStyle(), { backgroundColor: tema.tarjeta, borderWidth: 1, borderColor: tema.borde }]}>
              <Text style={{ color: tema.textoSecundario, fontWeight: '600' }}>Cancelar</Text>
            </TouchableOpacity>
          </View>
        );

      case 'emisor_subiendo':
        return (
          <ProgresoPasos
            compacto
            paso={pasoEmisor}
            total={3}
            texto={pasoEmisor === 1 ? 'preparando tus datos' : pasoEmisor === 2 ? 'cifrando' : 'subiendo'}
            nota={pasoEmisor === 2 ? 'Esto puede tomar unos segundos' : undefined}
          />
        );

      case 'emisor_listo': {
        const restante = Math.max(0, expiryTs - ahora);
        if (restante <= 0) {
          return (
            <View style={{ alignItems: 'center', paddingVertical: 16 }}>
              <Text style={{ fontSize: 40, marginBottom: 8 }}>⌛</Text>
              <Text style={{ color: tema.texto, fontWeight: '700', fontSize: 15, marginBottom: 4 }}>
                El código venció
              </Text>
              <Text style={{ color: tema.textoSecundario, fontSize: 13, textAlign: 'center', marginBottom: 16 }}>
                Los códigos duran 10 minutos. Generá otro para seguir.
              </Text>
              <TouchableOpacity
                onPress={() => { setCode(''); setPassphrase(''); setShowPass(false); setEstado('emisor_ingresando_clave'); }}
                style={[btnStyle(), { alignSelf: 'stretch' }]}
              >
                <Text style={{ color: tema.sobreAcento, fontWeight: '700', fontSize: 15 }}>Generar otro</Text>
              </TouchableOpacity>
            </View>
          );
        }
        const fraccion = restante / EXPIRY_MS;
        const poco = restante < 60 * 1000;
        const colorBarra = poco ? '#FF9800' : (tema.acentoFondo ?? tema.acento);
        return (
          <View style={{ alignItems: 'center' }}>
            <Text style={{ color: tema.texto, fontWeight: '700', fontSize: 15, marginBottom: 4 }}>
              Código listo
            </Text>
            <Text style={{ color: tema.textoSecundario, fontSize: 12, marginBottom: 16, textAlign: 'center' }}>
              En el otro dispositivo elegí "Recibir datos"{'\n'}
              y escaneá el QR o escribí el código.
            </Text>

            {/* QR — visible en móvil y escritorio */}
            {code ? (
              <View style={{ backgroundColor: '#fff', borderRadius: 12, padding: 12, marginBottom: 16 }}>
                <QRCode value={qrPayload} size={180} color="#121212" backgroundColor="#fff" />
              </View>
            ) : null}

            {/* Código escrito */}
            <TouchableOpacity
              onPress={() => code && copiarCodigo(code)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={`Copiar código ${code ?? ''}`}
              accessibilityHint="Copia el código al portapapeles"
              style={{
                flexDirection: 'row', alignItems: 'center', gap: 10,
                backgroundColor: copiado === 'ok' ? '#4CAF5022' : tema.tarjeta, borderRadius: 10,
                borderWidth: 1, borderColor: copiado === 'ok' ? '#4CAF50' : 'transparent',
                paddingVertical: 10, paddingHorizontal: 18, marginBottom: 4,
                ...(Platform.OS === 'web' ? { cursor: 'pointer' } as any : {}),
              }}
            >
              <Text selectable={false} style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 28, fontWeight: '700', letterSpacing: 4 }}>
                {code}
              </Text>
              <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={tema.acentoTexto ?? tema.acento} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" opacity={0.8}>
                <Rect x={9} y={9} width={12} height={12} rx={2} />
                <Path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
              </Svg>
            </TouchableOpacity>
            <Text
              accessibilityLiveRegion="polite"
              style={{
                fontSize: 11, marginBottom: 6,
                color: copiado === 'ok' ? verdeBien(tema.superficie) : copiado === 'error' ? '#F44336' : tema.textoSecundario,
                fontWeight: copiado ? '600' : '400',
              }}
            >
              {copiado === 'ok' ? 'Código copiado al portapapeles' : copiado === 'error' ? 'No se pudo copiar el código' : 'Tocá el código para copiarlo'}
            </Text>
            <View
              style={{ width: '100%', maxWidth: 260, alignItems: 'center', marginTop: 4 }}
              accessibilityRole="timer"
              accessibilityLabel={`Vence en ${formatearCuentaRegresiva(restante)}`}
            >
              <Text style={{ color: poco ? naranjaAviso(tema.superficie) : tema.textoSecundario, fontSize: 12, fontWeight: poco ? '700' : '400' }}>
                Vence en {formatearCuentaRegresiva(restante)} · uso único
              </Text>
              <View style={{ width: '100%', height: 4, borderRadius: 2, backgroundColor: tema.borde, marginTop: 6, overflow: 'hidden' }}>
                <View style={{ width: `${fraccion * 100}%`, height: '100%', borderRadius: 2, backgroundColor: colorBarra }} />
              </View>
            </View>
          </View>
        );
      }

      case 'receptor_escaneando':
        return (
          <View>
            <Text style={{ color: tema.texto, fontWeight: '700', fontSize: 15, marginBottom: 12, textAlign: 'center' }}>
              Código del otro dispositivo
            </Text>

            {/* Escanear QR solo en móvil */}
            {Platform.OS !== 'web' && (
              <TouchableOpacity onPress={() => setMostrarScanner(true)} style={btnStyle()}>
                <Text style={{ color: tema.sobreAcento, fontWeight: '700' }}>📷  Escanear el QR</Text>
              </TouchableOpacity>
            )}

            <Text style={{ color: tema.textoSecundario, fontSize: 12, textAlign: 'center', marginBottom: 8 }}>
              {Platform.OS !== 'web' ? 'O escribí el código:' : 'Escribí el código que muestra el otro dispositivo:'}
            </Text>
            <TextInput
              accessibilityLabel="Código del otro dispositivo"
              value={codigoManual}
              // Pegado puede venir con espacios o guiones: se sacan antes de cortar a 8.
              onChangeText={v => setCodigoManual(v.replace(/[^a-z0-9]/gi, '').slice(0, 8).toUpperCase())}
              placeholder="Ej: AB3F9C2D"
              placeholderTextColor={tema.textoSecundario}
              autoCapitalize="characters"
              style={{
                backgroundColor: tema.tarjeta, color: tema.texto,
                padding: 12, borderRadius: 8, fontSize: 18,
                fontWeight: '700', textAlign: 'center', letterSpacing: 4, marginBottom: 12,
              }}
            />
            <TouchableOpacity
              onPress={() => descargarComoReceptor(codigoManual)}
              disabled={codigoManual.trim().length < 8}
              style={codigoManual.trim().length >= 8 ? btnStyle() : btnDeshabilitado}
            >
              <Text style={{ color: codigoManual.trim().length >= 8 ? tema.sobreAcento : tema.textoSecundario, fontWeight: '700' }}>Conectar</Text>
            </TouchableOpacity>
          </View>
        );

      case 'receptor_descargando':
        return <ProgresoPasos compacto paso={1} total={1} texto="descargando" />;

      case 'receptor_desencriptando':
        return <ProgresoPasos compacto paso={1} total={1} texto="descifrando" nota="Esto puede tomar unos segundos" />;

      case 'receptor_ingresando_clave':
        return (
          <View>
            <Text style={{ color: tema.texto, fontSize: 16, fontWeight: '700', textAlign: 'center', marginBottom: 6 }}>
              Contraseña de sincronización
            </Text>
            <Text style={{ color: tema.textoSecundario, fontSize: 13, textAlign: 'center', marginBottom: 20, lineHeight: 20 }}>
              Ingresá la contraseña que se eligió{'\n'}en el dispositivo que envía.
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: tema.tarjeta, borderRadius: 8, marginBottom: errorClave ? 8 : 16 }}>
              <TextInput
                accessibilityLabel="Contraseña"
                value={passphrase}
                onChangeText={v => { setPassphrase(v); setErrorClave(''); }}
                secureTextEntry={!showPass}
                // A la vista es un texto común: sin esto el teclado le pone mayúscula y lo sugiere después.
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="off"
                placeholder="Contraseña del otro dispositivo"
                placeholderTextColor={tema.textoSecundario}
                autoFocus
                style={{ flex: 1, color: tema.texto, padding: 12, fontSize: 16 }}
              />
              <TouchableOpacity onPress={() => setShowPass(v => !v)} accessibilityRole="button" accessibilityLabel={showPass ? 'Ocultar clave' : 'Mostrar clave'} style={{ paddingHorizontal: 12 }}>
                <Text style={{ fontSize: 18 }}>{showPass ? '🙈' : '👁'}</Text>
              </TouchableOpacity>
            </View>
            {errorClave ? (
              <Text style={{ color: '#F44336', fontSize: 12, textAlign: 'center', marginBottom: 12 }}>
                {errorClave}
              </Text>
            ) : null}
            <TouchableOpacity
              onPress={aplicarClave}
              disabled={passphrase.length < 1}
              style={passphrase.length >= 1 ? btnStyle() : btnDeshabilitado}
            >
              <Text style={{ color: passphrase.length >= 1 ? tema.sobreAcento : tema.textoSecundario, fontWeight: '700', fontSize: 15 }}>Desencriptar</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={resetear} style={[btnStyle(), { backgroundColor: tema.tarjeta, borderWidth: 1, borderColor: tema.borde }]}>
              <Text style={{ color: tema.textoSecundario, fontWeight: '600' }}>Cancelar</Text>
            </TouchableOpacity>
          </View>
        );

      case 'receptor_confirmando': {
        const nombreEmisor = pendingPayload?.meta.perfiles[0]?.nombre ?? 'Perfil';
        const cantMaterias = pendingPayload?.estados[0]?.materias.length ?? 0;
        const puedeCrearNuevo = hayLugarParaPerfil(perfiles);
        return (
          <View>
            <Text style={{ color: tema.texto, fontSize: 16, fontWeight: '700', textAlign: 'center', marginBottom: 4 }}>
              Sincronizar perfil
            </Text>
            <Text style={{ color: tema.textoSecundario, fontSize: 13, textAlign: 'center', marginBottom: 20 }}>
              "{nombreEmisor}" · {cantMaterias} materia{cantMaterias !== 1 ? 's' : ''}
            </Text>

            {!puedeCrearNuevo && (
              <Text style={{ color: tema.textoSecundario, fontSize: 13, marginBottom: 10 }}>
                Ya tenés {MAX_PERFILES} perfiles: para recibirlo hay que reemplazar uno.
              </Text>
            )}
            <Text style={{ color: tema.textoSecundario, fontSize: 12, lineHeight: 17, marginBottom: 10 }}>
              Si reemplazás un perfil, sus materias y su configuración se cambian por las del otro dispositivo. Antes guardamos una copia.
            </Text>
            {perfilesPropios(perfiles).map(p => (
              <TouchableOpacity
                key={p.id}
                onPress={() => unaVez(() => aplicarPendingSync(p.id))}
                style={{
                  backgroundColor: p.id === perfilActivoId
                    ? (tema.acentoFondo ?? tema.acento) + '22'
                    : tema.tarjeta,
                  padding: 14, borderRadius: 10, marginBottom: 8,
                  flexDirection: 'row', alignItems: 'center',
                  borderWidth: 1,
                  borderColor: p.id === perfilActivoId
                    ? (tema.acentoLineas ?? tema.acento)
                    : tema.borde,
                }}
              >
                <Text style={{
                  color: tema.texto,
                  fontWeight: p.id === perfilActivoId ? '700' : '400',
                  flex: 1,
                }}>
                  {p.id === perfilActivoId ? '▶ ' : ''}{p.nombre}
                </Text>
                <Text style={{ color: tema.textoSecundario, fontSize: 12 }}>Reemplazar</Text>
              </TouchableOpacity>
            ))}

            {puedeCrearNuevo && (
              <TouchableOpacity
                onPress={() => unaVez(() => aplicarPendingSync('nuevo'))}
                style={{
                  backgroundColor: tema.tarjeta,
                  padding: 14, borderRadius: 10, marginBottom: 8,
                  alignItems: 'center',
                  borderWidth: 1, borderColor: tema.acentoLineas ?? tema.acento,
                }}
              >
                <Text style={{ color: tema.acentoTexto ?? tema.acento, fontWeight: '700' }}>
                  + Crear perfil nuevo
                </Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              onPress={resetear}
              style={[btnStyle(), { backgroundColor: tema.tarjeta, borderWidth: 1, borderColor: tema.borde, marginTop: 4 }]}
            >
              <Text style={{ color: tema.textoSecundario, fontWeight: '600' }}>Cancelar</Text>
            </TouchableOpacity>
          </View>
        );
      }

      case 'receptor_aplicando':
        return <ProgresoPasos compacto paso={1} total={1} texto="aplicando" />;

      case 'receptor_listo':
        return (
          <View style={{ alignItems: 'center', paddingVertical: 16 }}>
            <Text style={{ fontSize: 52 }}>✅</Text>
            <Text style={{ color: verdeBien(tema.superficie), fontWeight: '700', fontSize: 16, marginTop: 8 }}>
              ¡Sincronización completa!
            </Text>
            <Text style={{ color: tema.textoSecundario, fontSize: 12, marginTop: 4, textAlign: 'center' }}>
              Los datos del otro dispositivo ya están en este.
            </Text>
          </View>
        );

      case 'error':
        return (
          <View style={{ alignItems: 'center', paddingVertical: 16 }}>
            <ErrorConCodigo codigo={errorCodigo} tecnico={errorMsg || undefined} />
            <TouchableOpacity onPress={reintentar} style={{ marginTop: 16 }}>
              <Text style={{ color: tema.acentoTexto ?? tema.acento }}>Intentar de nuevo</Text>
            </TouchableOpacity>
          </View>
        );
    }
  };

  const puedeVolver = [
    'emisor_listo', 'receptor_listo', 'error',
    'receptor_escaneando', 'emisor_ingresando_clave', 'receptor_ingresando_clave',
  ].includes(estado);

  return (
    <>
      <Modal visible={visible} transparent animationType="slide" onRequestClose={onCerrar}>
        {/* Sin esto el teclado tapa la contraseña, sus requisitos y "Generar". */}
        <KeyboardAvoidingView behavior="padding" enabled={Platform.OS !== 'web'} style={{ flex: 1 }}>
        <FondoVentana estilo={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }} onCerrar={onCerrar}>
          <TouchableOpacity
            activeOpacity={1}
            onPress={() => {}}
            style={{
              maxHeight: '100%', flexShrink: 1,
              ...(Platform.OS === 'web'
                ? { maxWidth: 480, alignSelf: 'center', width: '100%', marginBottom: 'auto', marginTop: 'auto' }
                : HOJA),
            }}
          >
          <CajaVentana
            estilo={{
              backgroundColor: tema.superficie,
              borderTopLeftRadius: 20, borderTopRightRadius: 20,
              ...(Platform.OS === 'web' ? { borderRadius: 16 } : {}),
            }}
            contenido={{ padding: 24, paddingBottom: Platform.OS !== 'web' ? 36 + safeBottomModal : 36 }}
          >
            {(() => {
              // Punto 36: paso del recorrido arriba de cada pantalla
              const p = pasoFlujo(estado);
              if (!p) return null;
              return (
                <View style={{ marginBottom: 16 }} accessibilityLabel={`${p.recorrido}, paso ${p.paso} de 3: ${p.titulo}`}>
                  <Text style={{ color: tema.textoSecundario, fontSize: 11, textAlign: 'center', marginBottom: 6 }}>
                    {p.recorrido} · Paso {p.paso} de 3 · {p.titulo}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 6, justifyContent: 'center' }}>
                    {[1, 2, 3].map(n => (
                      <View key={n} style={{
                        width: 28, height: 4, borderRadius: 2,
                        backgroundColor: n <= p.paso ? (tema.acentoFondo ?? tema.acento) : tema.borde,
                      }} />
                    ))}
                  </View>
                </View>
              );
            })()}
            {renderContenido()}
            {puedeVolver && (
              <TouchableOpacity onPress={onCerrar} style={{ alignItems: 'center', marginTop: 16 }}>
                <Text style={{ color: tema.textoSecundario }}>Cerrar</Text>
              </TouchableOpacity>
            )}
          </CajaVentana>
          </TouchableOpacity>
        </FondoVentana>
        </KeyboardAvoidingView>
      </Modal>

      {/* Scanner: solo para receptor móvil */}
      <QrScannerModal
        visible={mostrarScanner}
        onCerrar={() => {
          setMostrarScanner(false);
          // Quedarse en receptor_escaneando para poder reintentar o escribir el código
        }}
        onDeviceSyncDetectado={handleSyncDetectado}
      />
    </>
  );
}
