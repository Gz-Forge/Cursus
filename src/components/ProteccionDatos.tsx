import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Platform, Text, TouchableOpacity, View } from 'react-native';
import { materiasTxt } from '../utils/cantidad';
import { Modal } from './ModalApp';
import { CajaVentana } from './CajaVentana';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { guardador, useStore } from '../store/useStore';
import { useTema } from '../theme/ThemeContext';
import { perfilesDanados, suscribirDanados } from '../utils/perfiles';
import { PerfilCopia } from '../utils/copias';
import { formatearFechaHora } from '../utils/fecha';
import { reemplazarFondos, rescatarFondos } from '../utils/fondosPropios';
import { copiaAutomaticaSiToca, copiaManual, empezarVacio, restaurarPerfil, ultimaCopiaDePerfil } from '../utils/copiasServicio';
import { compartirCopia, guardarEnDispositivo, tieneCompartir } from '../utils/copiasDestino';

/** Copias automáticas, aviso de guardado fallido y perfil dañado. Montar una sola vez en App. */
export function ProteccionDatos() {
  useEffect(() => {
    // Si falla, se vuelve a intentar al volver a la app; la pantalla Copias muestra la fecha de la última.
    const revisar = () => { copiaAutomaticaSiToca().catch(() => {}); };
    revisar();
    const sub = AppState.addEventListener('change', e => { if (e === 'active') revisar(); });
    return () => sub.remove();
  }, []);
  // Dos pestañas abiertas en la web: cada una guarda el perfil entero, así que hay que tomar lo que guardó la otra.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const alCambiar = (e: StorageEvent) => {
      if (e.key && e.newValue !== null) useStore.getState().recargarDeOtraPestana(e.key).catch(() => {});
    };
    window.addEventListener('storage', alCambiar);
    return () => window.removeEventListener('storage', alCambiar);
  }, []);
  // Fondos guardados por versiones anteriores en la caché: se pasan a la carpeta de la app.
  const perfilId = useStore(s => s.perfilActivoId);
  useEffect(() => {
    rescatarFondos(useStore.getState().config).then(nuevas => {
      const s = useStore.getState();
      if (nuevas && s.perfilActivoId === perfilId) s.actualizarConfig(reemplazarFondos(s.config, nuevas));
    }).catch(() => {});
  }, [perfilId]);
  return (
    <>
      <AvisoGuardado />
      <PerfilDanadoModal />
    </>
  );
}

function AvisoGuardado() {
  const tema = useTema();
  const { top } = useSafeAreaInsets();
  const hayError = useStore(s => s.errorGuardado);
  const [error, setError] = useState('');
  if (!hayError) return null;

  const copiar = async () => {
    setError('');
    try {
      const { nombre, texto } = await copiaManual();
      if (tieneCompartir) await compartirCopia(nombre, texto);
      else await guardarEnDispositivo(nombre, texto);
    } catch {
      setError('Tampoco pudimos hacer la copia.');
    }
  };
  const boton = (texto: string, onPress: () => void) => (
    <TouchableOpacity onPress={onPress} accessibilityRole="button" style={{ paddingVertical: 8 }}>
      <Text style={{ color: tema.acentoTexto ?? tema.acento, fontWeight: '700', fontSize: 14 }}>{texto}</Text>
    </TouchableOpacity>
  );
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: top + 8, left: 12, right: 12, alignItems: 'center' }}>
    <View accessibilityRole="alert" style={{
      width: '100%', maxWidth: 440,
      backgroundColor: tema.superficie, borderWidth: 1, borderColor: '#F44336', borderRadius: 12, padding: 14,
    }}>
      <Text style={{ color: tema.texto, fontWeight: '700', fontSize: 15 }}>No pudimos guardar los últimos cambios</Text>
      <Text style={{ color: tema.textoSecundario, fontSize: 13, marginTop: 4 }}>
        No cierres la app: se perderían. Revisá que haya espacio libre. {error}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 20, marginTop: 4 }}>
        {boton('Reintentar', () => { guardador.vaciar(); })}
        {boton('Hacer una copia ahora', copiar)}
      </View>
    </View>
    </View>
  );
}

function PerfilDanadoModal() {
  const tema = useTema();
  const perfiles = useStore(s => s.perfiles);
  const [id, setId] = useState<string | undefined>(() => perfilesDanados()[0]);
  const [copia, setCopia] = useState<{ fecha: number; perfil: PerfilCopia } | null | undefined>(undefined);
  const [confirmarVacio, setConfirmarVacio] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => suscribirDanados(() => setId(perfilesDanados()[0])), []);
  useEffect(() => {
    setCopia(undefined); setConfirmarVacio(false); setError('');
    if (!id) return;
    let vigente = true;
    ultimaCopiaDePerfil(id).catch(() => null).then(c => { if (vigente) setCopia(c); });
    return () => { vigente = false; };
  }, [id]);

  const hacer = useCallback(async (f: () => Promise<unknown>) => {
    setOcupado(true); setError('');
    try { await f(); } catch { setError('No pudimos completarlo. Tus datos originales no se modificaron.'); }
    finally { setOcupado(false); }
  }, []);

  if (!id) return null;
  const nombre = perfiles.find(p => p.id === id)?.nombre ?? 'Perfil';
  const boton = (texto: string, onPress: () => void, principal = false) => (
    <TouchableOpacity onPress={onPress} disabled={ocupado} accessibilityRole="button" style={{
      padding: 13, borderRadius: 10, alignItems: 'center', marginTop: 10, opacity: ocupado ? 0.5 : 1,
      borderWidth: 1, borderColor: principal ? 'transparent' : tema.borde,
      backgroundColor: principal ? (tema.acentoFondo ?? tema.acento) : 'transparent',
    }}>
      <Text style={{ color: principal ? tema.sobreAcento : tema.texto, fontWeight: '700' }}>{texto}</Text>
    </TouchableOpacity>
  );

  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => {}}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', alignItems: 'center', padding: 24 }}>
        <CajaVentana estilo={{ backgroundColor: tema.superficie, borderRadius: 16, width: '100%', maxWidth: 420 }} contenido={{ padding: 22 }}>
          <Text style={{ color: tema.texto, fontSize: 17, fontWeight: '700' }}>No pudimos leer "{nombre}"</Text>
          <Text style={{ color: tema.textoSecundario, fontSize: 14, marginTop: 8 }}>
            {confirmarVacio
              ? 'El perfil va a quedar sin materias. Los datos que no pudimos leer se guardan aparte en este dispositivo.'
              : copia === undefined ? 'Buscando la última copia…'
              : copia ? `Los datos guardados están dañados. La última copia es del ${formatearFechaHora(copia.fecha)} y tiene ${materiasTxt(copia.perfil.materias.length)}.`
              : 'Los datos guardados están dañados y no hay copias de este perfil. Si guardaste una en Drive, empezá sin datos y después cargala desde Ajustes.'}
          </Text>
          {error !== '' && <Text style={{ color: '#F44336', fontSize: 13, marginTop: 8 }}>{error}</Text>}
          {confirmarVacio ? (
            <>
              {boton('Empezar sin datos', () => hacer(() => empezarVacio(id)), true)}
              {boton('Volver', () => setConfirmarVacio(false))}
            </>
          ) : (
            <>
              {copia && boton('Restaurar esa copia', () => hacer(() => restaurarPerfil(copia.perfil)), true)}
              {boton('Volver a intentar leerlo', () => hacer(() => useStore.getState().cargar()))}
              {boton('Empezar sin datos', () => setConfirmarVacio(true))}
            </>
          )}
        </CajaVentana>
      </View>
    </Modal>
  );
}
