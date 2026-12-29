import React, { useState, useEffect, useMemo, useRef } from 'react';
import { View, Text, TouchableOpacity, Platform, Linking, AppState, useWindowDimensions } from 'react-native';
import { contar, materiasTxt } from '../utils/cantidad';
import { Modal } from './ModalApp';
import { BarcodeScanningResult, CameraView, useCameraPermissions } from 'expo-camera';
import { useTema } from '../theme/ThemeContext';
import { showAviso } from '../utils/avisos';
import { useAlert } from '../contexts/AlertContext';
import { useCopiaPrevia } from '../hooks/useCopiaPrevia';
import { useUnaVez } from '../hooks/useUnaVez';
import LZString from 'lz-string';
import { decodeCarrera, esChunkQR, joinChunks, sumarChunk, decodificarEvaluacionesQr } from '../utils/qrPayload';
import { importarCarreraJson, combinarTipos, aplicarConfigJson } from '../utils/importExport';
import { useStore } from '../store/useStore';
import { Evaluacion, Materia } from '../types';
import { aplicarEnPerfil } from '../utils/aplicarEnPerfil';
import { ElegirPerfilModal } from './ElegirPerfilModal';
import { nativo } from '../utils/nativo';
import { ESPERA_SIN_LEER_MS, PASO_ZOOM_MS, acercamientoAlLeer, acercamientoBusqueda, valorZoom } from '../utils/zoomQr';
import { estadoA11y } from '../utils/estadoA11y';

interface Props {
  visible: boolean;
  onCerrar: () => void;
  onEvaluacionesDetectadas?: (evaluaciones: Evaluacion[]) => void;
  onDeviceSyncDetectado?: (data: { code: string; exp: number }) => void;
}

/** QR de Cursus que solo se pueden usar desde su propia pantalla: título y dónde leerlos. */
const DE_OTRA_PANTALLA = new Map<unknown, [string, string]>([
  ['cursus-evaluaciones', ['Es un QR de evaluaciones', 'Leelo desde la materia: Editar > Evaluaciones.']],
  ['cursus-device-sync', ['Es un QR para pasar datos', 'Leelo desde Ajustes > Datos > Pasar a otro dispositivo.']],
]);

/** Con más partes, los puntos taparían la cámara: alcanza con el número. */
const MAX_PUNTOS = 60;

export function QrScannerModal({ visible, onCerrar, onEvaluacionesDetectadas, onDeviceSyncDetectado }: Props) {
  const tema = useTema();
  const { showAlert, showError } = useAlert();
  const hacerCopiaPrevia = useCopiaPrevia();
  const unaVez = useUnaVez();
  const { config, actualizarConfig } = useStore();
  const [permission, requestPermission, consultarPermiso] = useCameraPermissions();
  // El permiso se pudo activar en los ajustes del teléfono: se vuelve a mirar al abrir y al volver a la app.
  useEffect(() => {
    if (!visible) return;
    consultarPermiso().catch(() => {});
    const sub = AppState.addEventListener('change', e => { if (e === 'active') consultarPermiso().catch(() => {}); });
    return () => sub.remove();
  }, [visible, consultarPermiso]);
  const [totalEsperado, setTotalEsperado] = useState<number | null>(null);
  const procesando = useRef(false);
  const chunksRef = useRef<(string | undefined)[]>([]);
  const [chunksListos, setChunksListos] = useState(0);
  /** Carrera ya leída, esperando que se elija el perfil. */
  const [carrera, setCarrera] = useState<{ materias: Materia[]; tipos: string[]; avisos: string[] } | null>(null);
  const [importando, setImportando] = useState(false);
  const { width: anchoPantalla } = useWindowDimensions();

  useEffect(() => {
    if (visible) {
      chunksRef.current = [];
      setTotalEsperado(null);
      setChunksListos(0);
      setCarrera(null);
      procesando.current = false;
    }
  }, [visible]);

  // ── Zoom automático ──────────────────────────────────────────────────────
  // El usuario solo apunta: la cámara prueba acercamientos hasta leer y después se queda en el que sirve.
  const zoomMaximo = useMemo(() => {
    try { return nativo?.zoomMaximo?.() ?? 1; } catch { return 1; }
  }, []);
  const [acercamiento, setAcercamiento] = useState(1);
  const [linterna, setLinterna] = useState(false);
  const ultimaLectura = useRef(0);
  const paso = useRef(0);
  const camaraLista = visible && Platform.OS !== 'web' && permission?.granted === true;
  useEffect(() => {
    if (!camaraLista) { setAcercamiento(1); setLinterna(false); return; }
    paso.current = 0;
    ultimaLectura.current = 0;
    const id = setInterval(() => {
      if (procesando.current || Date.now() - ultimaLectura.current < ESPERA_SIN_LEER_MS) return;
      paso.current += 1;
      setAcercamiento(acercamientoBusqueda(paso.current));
    }, PASO_ZOOM_MS);
    return () => clearInterval(id);
  }, [camaraLista]);

  const alLeer = (r: BarcodeScanningResult) => {
    ultimaLectura.current = Date.now();
    const ocupado = (r.bounds?.size?.width ?? 0) / anchoPantalla;
    setAcercamiento(a => acercamientoAlLeer(a, ocupado));
    onQrLeido(r);
  };

  // ── Lógica de escaneo ────────────────────────────────────────────────────
  const importar = (encoded: string) => {
    try {
      const { materias: materiaJson, tipos: tiposArchivo } = decodeCarrera(encoded);
      const { materias, avisos } = importarCarreraJson([], materiaJson, 'reemplazar', config.oportunidadesExamenDefault);
      setCarrera({ materias, avisos, tipos: combinarTipos([], tiposArchivo, materiaJson) });
    } catch (e) {
      if (__DEV__) console.warn('[QrScannerModal] Error al decodificar QR de carrera:', e);
      showError('QR-01', e);
      // Se vuelve a leer desde la primera parte: con las que hay ya se sabe que no sale.
      chunksRef.current = [];
      setChunksListos(0);
      setTotalEsperado(null);
      procesando.current = false;
    }
  };

  /** La carrera va entera a un perfil: agregarla de a una materia renumeraba las que ya estaban y mezclaba previas. */
  const importarEn = async (destino: string | 'nuevo') => {
    if (!carrera) return;
    if (!(await hacerCopiaPrevia('importar'))) return;
    setImportando(true);
    try {
      const nombre = await aplicarEnPerfil(destino, carrera, { nombre: 'Carrera importada', renombrar: false });
      onCerrar();
      showAviso('Carrera importada', `${materiasTxt(carrera.materias.length)} en "${nombre}".${destino === 'nuevo' ? ' Podés cambiarle el nombre desde el selector de perfiles.' : ''}`);
    } catch (e) {
      showError('IMP-05', e);
    } finally {
      setImportando(false);
    }
  };

  const onQrLeido = async ({ data }: { data: string }) => {
    if (procesando.current) return;

    // Detectar payload de QR login
    try {
      const parsed = JSON.parse(data);
      if (
        parsed.type === 'cursus-device-sync' && onDeviceSyncDetectado &&
        typeof parsed.code === 'string' && typeof parsed.exp === 'number'
      ) {
        procesando.current = true;
        // Si venció lo dice el servidor: con el reloj de uno de los dos corrido, acá se rechazaba un código bueno.
        onDeviceSyncDetectado({ code: parsed.code, exp: parsed.exp });
        onCerrar();
        return;
      }
      if (parsed.type === 'cursus-evaluaciones' && onEvaluacionesDetectadas) {
        procesando.current = true;
        try {
          const evaluaciones: Evaluacion[] = decodificarEvaluacionesQr(parsed.data);
          onEvaluacionesDetectadas(evaluaciones);
          onCerrar();
        } catch (e) {
          if (__DEV__) console.warn('[QrScannerModal] Error al decodificar evaluaciones:', e);
          showError('QR-02', e);
          procesando.current = false;
        }
        return;
      }
      if (parsed.type === 'cursus-config') {
        procesando.current = true;
        try {
          if (!(await hacerCopiaPrevia('importar'))) { procesando.current = false; return; }
          const decoded = LZString.decompressFromBase64(parsed.data);
          const configData = JSON.parse(decoded ?? '{}');
          const resultado = aplicarConfigJson(configData, actualizarConfig, useStore.getState().config);
          onCerrar();
          const ign = resultado.ignorados.map(x => `• ${x.campo}: ${x.motivo}`).join('\n');
          if (ign) showAlert('Configuración aplicada', `${contar(resultado.aplicados.length, 'campo aplicado', 'campos aplicados')}.\n\nNo se aplicaron por inválidos:\n${ign}`);
          else showAviso('Configuración aplicada', `${contar(resultado.aplicados.length, 'campo aplicado', 'campos aplicados')}.`);
        } catch (e) {
          if (__DEV__) console.warn('[QrScannerModal] Error al decodificar configuración:', e);
          showError('QR-03', e);
          procesando.current = false;
        }
        return;
      }
      if (parsed.type === 'cursus-horario') {
        procesando.current = true;
        try {
          const decoded = LZString.decompressFromBase64(parsed.data);
          const horarioData = JSON.parse(decoded ?? '{}') as { nombre: string; numero?: number; bloques: unknown[] };
          const { parsearJSONMateria, materiaDelQr, sumarBloques, avisoRepetidas } = await import('../utils/horarioImportExport');
          const bloques = parsearJSONMateria(JSON.stringify({ bloques: horarioData.bloques ?? [] }));
          const { materias: materiasActuales, guardarMateria } = useStore.getState();
          const { materia, repetida } = materiaDelQr(materiasActuales, horarioData);
          if (materia) {
            const despues = sumarBloques(materia, bloques);
            if (despues !== materia) guardarMateria(despues);
            onCerrar();
            const agregados = (despues.bloques ?? []).length - (materia.bloques ?? []).length;
            const nombre = `"${materia.nombre}"${repetida ? ` (N° ${materia.numero})` : ''}`;
            const texto = [
              agregados > 0 ? `${contar(agregados, 'bloque agregado', 'bloques agregados')} a ${nombre}.` : `${nombre}: nada nuevo para agregar.`,
              avisoRepetidas(materia, despues, bloques.length, 'QR'),
            ].filter(Boolean).join('\n\n');
            showAviso('Horario importado', texto);
          } else {
            showAlert(
              repetida ? 'Hay varias materias con ese nombre' : 'Materia no encontrada',
              repetida
                ? `No sabemos a cuál "${horarioData.nombre}" va este horario. Cambiale el nombre a una y volvé a leerlo.`
                : `No existe una materia llamada "${horarioData.nombre}" en esta app.`,
              'OK', () => { procesando.current = false; },
            );
          }
        } catch (e) {
          if (__DEV__) console.warn('[QrScannerModal] Error al decodificar horario:', e);
          showError('QR-04', e);
          procesando.current = false;
        }
        return;
      }
      // Es de Cursus, pero se lee desde otra pantalla.
      const deOtraPantalla = DE_OTRA_PANTALLA.get(parsed.type);
      if (deOtraPantalla) {
        procesando.current = true;
        showAlert(deOtraPantalla[0], deOtraPantalla[1], 'OK', () => { procesando.current = false; });
        return;
      }
    } catch {
      // no es JSON, continuar con lógica existente
    }

    // Lógica existente: chunks o carrera completa
    if (esChunkQR(data)) {
      const chunk = JSON.parse(data) as { i: number; t: number; d: string };
      const partes = sumarChunk(chunksRef.current, chunk);
      if (partes === chunksRef.current) return;
      chunksRef.current = partes;
      const listos = chunksRef.current.filter(c => c !== undefined).length;
      setChunksListos(listos);
      setTotalEsperado(chunk.t);
      if (listos === chunk.t) {
        procesando.current = true;
        const encoded = joinChunks(chunksRef.current as string[]);
        setTimeout(() => importar(encoded), 300);
      }
    } else {
      procesando.current = true;
      importar(data);
    }
  };

  if (!visible) return null;

  if (carrera) {
    return (
      <ElegirPerfilModal
        visible
        titulo="Importar carrera"
        resumen={[`${materiasTxt(carrera.materias.length)} en el QR`, ...carrera.avisos].join('\n\n')}
        aviso="El QR trae solo el plan de estudios: se pierden las notas, evaluaciones, horarios y faltas de ese perfil. Antes guardamos una copia."
        ocupado={importando}
        onElegir={destino => { unaVez(() => importarEn(destino)); }}
        onCancelar={onCerrar}
      />
    );
  }

  // ── Web: no soportado ────────────────────────────────────────────────────
  if (Platform.OS === 'web') {
    return (
      <Modal visible animationType="fade" transparent onRequestClose={onCerrar}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', justifyContent: 'center', alignItems: 'center', padding: 32 }}>
          <Text style={{ fontSize: 40, marginBottom: 16 }}>📷</Text>
          <Text style={{ color: '#fff', fontSize: 16, textAlign: 'center', marginBottom: 24 }}>
            El escaneo QR no está disponible en la versión web.{'\n'}Usá la app móvil para escanear.
          </Text>
          <TouchableOpacity onPress={onCerrar}
            style={{ backgroundColor: tema.acentoFondo ?? tema.acento, paddingHorizontal: 32, paddingVertical: 14, borderRadius: 10 }}>
            <Text style={{ color: tema.sobreAcento, fontWeight: '700' }}>Cerrar</Text>
          </TouchableOpacity>
        </View>
      </Modal>
    );
  }

  // ── Permisos ──────────────────────────────────────────────────────────────
  if (!permission) {
    return (
      <Modal visible animationType="fade" transparent onRequestClose={onCerrar}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', justifyContent: 'center', alignItems: 'center' }}>
          <Text style={{ color: '#fff' }}>Cargando permisos...</Text>
        </View>
      </Modal>
    );
  }

  if (!permission.granted) {
    // Punto 56: se explica para qué es la cámara antes de pedir el permiso.
    // Si ya se negó y el sistema no deja volver a preguntar, se manda a los ajustes del teléfono.
    const bloqueado = permission.status === 'denied' && !permission.canAskAgain;
    return (
      <Modal visible animationType="slide" transparent onRequestClose={onCerrar}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', alignItems: 'center', padding: 32 }}>
          <Text style={{ fontSize: 48, marginBottom: 12 }}>📷</Text>
          <Text style={{ color: '#fff', fontSize: 18, fontWeight: '700', textAlign: 'center', marginBottom: 8 }}>
            Para leer el QR
          </Text>
          <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 14, textAlign: 'center', lineHeight: 21, marginBottom: bloqueado ? 8 : 24, maxWidth: 320 }}>
            Usamos la cámara solo para escanear. No guardamos imágenes.
          </Text>
          {bloqueado && (
            <Text style={{ color: '#FFB74D', fontSize: 13, textAlign: 'center', lineHeight: 19, marginBottom: 24, maxWidth: 320 }}>
              El permiso está desactivado. Activalo en los ajustes del teléfono y volvé a intentar.
            </Text>
          )}
          <TouchableOpacity
            onPress={bloqueado ? () => { Linking.openSettings().catch(() => {}); } : requestPermission}
            accessibilityRole="button"
            style={{ backgroundColor: tema.acentoFondo ?? tema.acento, paddingHorizontal: 32, paddingVertical: 14, borderRadius: 10, marginBottom: 12 }}
          >
            <Text style={{ color: tema.sobreAcento, fontWeight: '700', fontSize: 16 }}>{bloqueado ? 'Abrir ajustes' : 'Continuar'}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={onCerrar}>
            <Text style={{ color: tema.textoSecundario, marginTop: 8 }}>Cancelar</Text>
          </TouchableOpacity>
        </View>
      </Modal>
    );
  }

  // ── Cámara ────────────────────────────────────────────────────────────────
  return (
    <Modal visible animationType="slide" onRequestClose={onCerrar}>
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        <CameraView
          style={{ flex: 1 }}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={procesando.current ? undefined : alLeer}
          zoom={valorZoom(acercamiento, Platform.OS, zoomMaximo)}
          enableTorch={linterna}
        />

        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, paddingTop: 60, paddingHorizontal: 20, alignItems: 'center' }}>
          <View style={{ backgroundColor: 'rgba(0,0,0,0.7)', borderRadius: 14, padding: 14, alignItems: 'center' }}>
            {totalEsperado !== null && totalEsperado > 1 ? (
              <>
                <Text style={{ color: '#fff', fontSize: 16, fontWeight: '700' }}>
                  Escaneado {chunksListos} de {totalEsperado} QRs
                </Text>
                {totalEsperado <= MAX_PUNTOS && <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 10 }}>
                  {Array.from({ length: totalEsperado }).map((_, i) => (
                    <View
                      key={i}
                      style={{
                        width: 18, height: 18, borderRadius: 9,
                        backgroundColor: chunksRef.current[i] !== undefined ? (tema.acentoFondo ?? tema.acento) : 'rgba(255,255,255,0.25)',
                      }}
                    />
                  ))}
                </View>}
                <Text style={{ color: tema.textoSecundario, fontSize: 12, marginTop: 8 }}>
                  Seguí apuntando: los QR pasan solos
                </Text>
              </>
            ) : (
              <Text style={{ color: tema.sobreAcento, fontSize: 14, textAlign: 'center' }}>
                Apuntá al QR. No hace falta que entre justo en el recuadro.
              </Text>
            )}
          </View>
        </View>

        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'center', alignItems: 'center' }} pointerEvents="none">
          <View style={{ width: 280, height: 280, borderRadius: 12, borderWidth: 2, borderColor: tema.acentoLineas ?? tema.acento, opacity: 0.7 }} />
        </View>

        <View style={{ position: 'absolute', bottom: 48, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 12 }}>
          <TouchableOpacity
            onPress={() => setLinterna(v => !v)}
            accessibilityRole="switch"
            {...estadoA11y({ checked: linterna })}
            style={{ backgroundColor: linterna ? '#fff' : 'rgba(0,0,0,0.7)', paddingHorizontal: 24, paddingVertical: 14, borderRadius: 30 }}
          >
            <Text style={{ color: linterna ? '#000' : '#fff', fontSize: 16 }}>Linterna</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={onCerrar}
            style={{ backgroundColor: 'rgba(0,0,0,0.7)', paddingHorizontal: 40, paddingVertical: 14, borderRadius: 30 }}
          >
            <Text style={{ color: '#fff', fontSize: 16 }}>Cancelar</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}
