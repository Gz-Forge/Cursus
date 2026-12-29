import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { materiasTxt } from '../utils/cantidad';
import { ancla, avisarTutorial, desplazable } from '../tutorial/anclas';
import { useNavigation } from '@react-navigation/native';
import { useTemaPantalla } from '../utils/useFondoPantalla';
import { showAviso } from '../utils/avisos';
import { useAlert } from '../contexts/AlertContext';
import { useCopiaPrevia } from '../hooks/useCopiaPrevia';
import { CampoNumerico } from '../components/CampoNumerico';
import { almacenCopias } from '../utils/almacenCopias';
import { ArchivoCopia, InfoCopia, PerfilCopia, TEXTO_MOTIVO, listarCopias } from '../utils/copias';
import { AJUSTES_COPIAS_DEFAULT, AjustesCopias, FRECUENCIAS, guardarAjustesCopias, leerAjustesCopias } from '../utils/copiasAjustes';
import { compartirCopia, elegirCarpeta, guardarEnDispositivo, tieneCarpeta, tieneCompartir, tieneGuardarAparte } from '../utils/copiasDestino';
import { borrarCopia, borrarTodasLasCopias, copiaManual, leerCopiaInterna, restaurarPerfil, restaurarTodo } from '../utils/copiasServicio';
import { formatearTamano } from '../utils/exportPayload';
import { formatearFechaHora } from '../utils/fecha';
import { isTauri } from '../utils/platform';
import { estadoA11y } from '../utils/estadoA11y';
import { ConTeclado } from '../components/ConTeclado';

const UBICACION = Platform.OS === 'ios'
  ? 'En este iPhone, en la app Archivos → En mi iPhone → Cursus → Copias.'
  : Platform.OS === 'web' && !isTauri()
    ? 'En este navegador. Si borrás los datos de navegación, se pierden: descargá una copia cada tanto.'
    : 'Dentro de la app, en este dispositivo. Si la desinstalás, se pierden.';

const AYUDA_DRIVE = isTauri()
  ? 'Elegí una carpeta que Google Drive sincronice en esta computadora: las copias se suben solas.'
  : Platform.OS === 'web'
    ? 'Descargá la copia y subila a drive.google.com.'
    : 'Tocá "Drive u otra app" y elegí Drive. Si no aparece, instalá la app de Google Drive.';

/** Número que se guarda solo cuando es válido: mientras se escribe puede quedar vacío o fuera de rango. */
function NumeroAjuste({ label, valor, min, max, onCambiar }: { label: string; valor: number; min: number; max: number; onCambiar: (n: number) => void }) {
  const [texto, setTexto] = useState(String(valor));
  useEffect(() => { setTexto(String(valor)); }, [valor]);
  const valido = /^\d+$/.test(texto) && Number(texto) >= min && Number(texto) <= max;
  return (
    <View style={{ maxWidth: 240, marginBottom: 10 }}>
      <CampoNumerico label={`${label} (${min} a ${max})`} texto={texto} min={min} max={max} error={!valido}
        onTexto={t => { setTexto(t); if (/^\d+$/.test(t) && Number(t) >= min && Number(t) <= max) onCambiar(Number(t)); }} />
    </View>
  );
}

export function CopiasScreen() {
  const tema = useTemaPantalla('config');
  const navigation = useNavigation<any>();
  const { showAlert, showConfirm } = useAlert();
  const scrollRef = useRef<ScrollView>(null);
  desplazable('Copias', scrollRef);
  const hacerCopiaPrevia = useCopiaPrevia();
  const [ajustes, setAjustes] = useState<AjustesCopias>(AJUSTES_COPIAS_DEFAULT);
  const [copias, setCopias] = useState<InfoCopia[] | null>(null);
  const [abierta, setAbierta] = useState<{ id: string; archivo: ArchivoCopia | null } | null>(null);
  const [personalizada, setPersonalizada] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  const refrescar = useCallback(async () => {
    const a = await leerAjustesCopias();
    setAjustes(a);
    setPersonalizada(!FRECUENCIAS.some(f => f.dias === a.frecuenciaDias));
    setCopias(await listarCopias(almacenCopias).catch(() => []));
  }, []);
  useEffect(() => { refrescar(); }, [refrescar]);

  const cambiar = async (p: Partial<AjustesCopias>) => {
    try { setAjustes(await guardarAjustesCopias(p)); }
    catch { showAlert('No pudimos guardar el ajuste', 'Probá de nuevo.'); }
  };

  const copiar = async (destino: 'dispositivo' | 'compartir') => {
    setOcupado(true);
    try {
      const { nombre, texto, interna } = await copiaManual();
      const nota = interna ? '' : ' No pudimos dejar otra dentro de la app: puede faltar espacio.';
      if (destino === 'compartir') {
        await compartirCopia(nombre, texto);
        // El sistema no informa si el archivo se envió: no decir "guardada en Drive".
        showAlert('Copia preparada', `Si elegiste Drive, revisá ahí que se haya subido "${nombre}".${nota}`);
      } else {
        const r = await guardarEnDispositivo(nombre, texto);
        // Si no quedó la copia interna, conviene leerlo con calma.
        const avisar = interna ? showAviso : showAlert;
        if (r === 'guardada') avisar('Copia guardada', `${nombre}.${nota}`);
        if (r === 'descargada') avisar('Copia descargada', `Buscá "${nombre}" en tus descargas.${nota}`);
      }
    } catch {
      showAlert('No pudimos hacer la copia', 'Revisá que haya espacio libre y probá de nuevo.');
    } finally {
      setOcupado(false);
      refrescar();
    }
  };

  const abrir = async (c: InfoCopia) => {
    if (abierta?.id === c.id) { setAbierta(null); return; }
    // Una copia dañada también se abre: no se puede restaurar, pero sí borrar.
    setAbierta({ id: c.id, archivo: await leerCopiaInterna(c.id).catch(() => null) });
  };

  const borrar = (titulo: string, mensaje: string, accion: () => Promise<void>) => {
    showConfirm(titulo, mensaje, async () => {
      setOcupado(true);
      try { await accion(); }
      catch { showAlert('No pudimos borrar todo', 'Puede haber quedado alguna copia. Revisá la lista y probá de nuevo.'); }
      finally { setOcupado(false); setAbierta(null); refrescar(); }
    }, { labelConfirmar: 'Borrar', destructivo: true });
  };

  const confirmarBorrarUna = (c: InfoCopia) => borrar(
    '¿Borrar esta copia?',
    `La del ${formatearFechaHora(c.fecha)}. ${copias?.filter(x => x.sana).length === 1 && c.sana ? 'Es la única que tenés en la app. ' : ''}No se puede deshacer.`,
    () => borrarCopia(c.id),
  );

  const confirmarBorrarTodas = () => borrar(
    '¿Borrar todas las copias?',
    'Se borran las que están dentro de la app. Tus materias y los archivos que guardaste afuera no cambian. No se puede deshacer.'
      + (ajustes.frecuenciaDias > 0 ? ' Las automáticas siguen activas: se va a hacer una nueva cuando vuelvas a abrir la app.' : ''),
    borrarTodasLasCopias,
  );

  const restaurar = (archivo: ArchivoCopia, perfil?: PerfilCopia) => {
    showConfirm(
      perfil ? `¿Restaurar "${perfil.nombre}"?` : '¿Restaurar toda la copia?',
      (perfil
        ? `Ese perfil vuelve a como estaba, con ${materiasTxt(perfil.materias.length)}. Los otros no cambian.`
        : `Quedan solo los perfiles de la copia: ${archivo.perfiles.map(p => p.nombre).join(', ')}.`)
        + ' Antes guardamos una copia de lo que tenés ahora.',
      async () => {
        if (!(await hacerCopiaPrevia('restaurar'))) return;
        setOcupado(true);
        try {
          const r = perfil ? await restaurarPerfil(perfil) : await restaurarTodo(archivo);
          if (r === 'sin_lugar') showAlert('No hay lugar', 'Ya tenés 3 perfiles. Eliminá uno y probá de nuevo.');
          else showAlert('Copia restaurada', 'Si no era la que buscabas, podés volver atrás con la copia "Antes de restaurar".');
        } catch {
          showAlert('No pudimos restaurar la copia', 'Tus datos anteriores están en la copia "Antes de restaurar".');
        } finally {
          setOcupado(false);
          setAbierta(null);
          refrescar();
        }
      },
      { labelConfirmar: 'Restaurar', destructivo: true },
    );
  };

  const acento = tema.acentoFondo ?? tema.acento;
  const titulo = (t: string) => <Text style={{ color: tema.texto, fontWeight: '700', fontSize: 16, marginTop: 24, marginBottom: 8 }}>{t}</Text>;
  const nota = (t: string, color = tema.textoSecundario) => <Text style={{ color, fontSize: 13, marginBottom: 8 }}>{t}</Text>;
  const botonBorrar = (t: string, onPress: () => void) => (
    <TouchableOpacity onPress={onPress} disabled={ocupado} accessibilityRole="button" style={{
      padding: 13, borderRadius: 10, alignItems: 'center', marginBottom: 8, opacity: ocupado ? 0.5 : 1,
      borderWidth: 1, borderColor: '#F44336',
    }}>
      <Text style={{ color: '#F44336', fontWeight: '700', fontSize: 14 }}>{t}</Text>
    </TouchableOpacity>
  );
  const boton = (t: string, onPress: () => void, principal = false) => (
    <TouchableOpacity key={t} onPress={onPress} disabled={ocupado} accessibilityRole="button" style={{
      padding: 13, borderRadius: 10, alignItems: 'center', marginBottom: 8, opacity: ocupado ? 0.5 : 1,
      borderWidth: 1, borderColor: principal ? acento : tema.borde, backgroundColor: principal ? acento : tema.tarjeta,
    }}>
      <Text style={{ color: principal ? tema.sobreAcento : tema.texto, fontWeight: '700', fontSize: 14 }}>{t}</Text>
    </TouchableOpacity>
  );
  const chip = (t: string, activo: boolean, onPress: () => void) => (
    <TouchableOpacity key={t} onPress={onPress} accessibilityRole="radio" {...estadoA11y({ checked: activo })} style={{
      paddingHorizontal: 14, paddingVertical: 9, borderRadius: 18, borderWidth: 1,
      borderColor: activo ? acento : tema.borde, backgroundColor: activo ? acento : tema.tarjeta,
    }}>
      <Text style={{ color: activo ? tema.sobreAcento : tema.texto, fontSize: 13 }}>{t}</Text>
    </TouchableOpacity>
  );
  const ultima = copias?.find(c => c.sana);
  const archivoAbierto = abierta?.archivo ?? null;

  return (
    <ConTeclado>
    <ScrollView ref={scrollRef} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets style={{ flex: 1, backgroundColor: tema.fondo }} contentContainerStyle={{ padding: 16, paddingBottom: 48, width: '100%', maxWidth: 720, alignSelf: 'center' }}>
      <Text style={{ color: tema.texto, fontSize: 15 }}>
        {copias === null ? 'Buscando copias…' : ultima ? `Última copia: ${formatearFechaHora(ultima.fecha)}` : 'Todavía no hay copias'}
      </Text>

      {titulo('Hacer una copia ahora')}
      <View ref={ancla('guardar-copia')} collapsable={false}>
      {tieneGuardarAparte && boton(Platform.OS === 'web' && !isTauri() ? 'Descargar' : 'Guardar en el dispositivo', () => copiar('dispositivo'), true)}
      {tieneCompartir && boton(tieneGuardarAparte ? 'Drive u otra app' : 'Guardar en Archivos, Drive u otra app', () => copiar('compartir'), !tieneGuardarAparte)}
      </View>
      {nota('Incluye todos los perfiles. El archivo no está cifrado: quien lo tenga puede ver tus notas. Las imágenes de fondo no se incluyen.')}

      {titulo('Copias automáticas')}
      <View ref={ancla('frecuencia')} collapsable={false} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
        {FRECUENCIAS.map(f => chip(f.texto, !personalizada && ajustes.frecuenciaDias === f.dias,
          () => { setPersonalizada(false); cambiar({ frecuenciaDias: f.dias }); avisarTutorial('frecuencia'); }))}
        {chip('Otra', personalizada, () => {
          setPersonalizada(true);
          // El campo arranca en 1 día: si estaban apagadas, se guarda lo mismo que se ve.
          if (ajustes.frecuenciaDias === 0) cambiar({ frecuenciaDias: 1 });
        })}
      </View>
      {personalizada && (
        <NumeroAjuste label="Cada cuántos días" valor={Math.max(1, ajustes.frecuenciaDias)} min={1} max={365}
          onCambiar={n => cambiar({ frecuenciaDias: n })} />
      )}
      <NumeroAjuste label="Cuántas conservar" valor={ajustes.conservar} min={3} max={20} onCambiar={n => cambiar({ conservar: n })} />
      {nota('Se hacen al abrir la app o volver a ella, si hubo cambios. Con la app cerrada no se hacen.')}

      {titulo('Dónde están')}
      {nota(UBICACION)}
      {tieneCarpeta && (
        <>
          {ajustes.carpeta && nota(`Las automáticas también van a: ${ajustes.carpeta.nombre}`)}
          {ajustes.errorCarpeta && nota('No pudimos escribir en esa carpeta. Elegila de nuevo.', '#F44336')}
          {boton(ajustes.carpeta ? 'Cambiar carpeta' : 'Guardarlas también en una carpeta', async () => {
            const carpeta = await elegirCarpeta().catch(() => null);
            // Los archivos de la carpeta anterior quedan donde están: son del usuario.
            if (carpeta) cambiar({ carpeta, archivosCarpeta: [], errorCarpeta: false });
          })}
          {ajustes.carpeta && boton('Dejar de usar la carpeta', () => cambiar({ carpeta: null, archivosCarpeta: [], errorCarpeta: false }))}
        </>
      )}
      <Text style={{ color: tema.texto, fontWeight: '600', fontSize: 14, marginTop: 6, marginBottom: 4 }}>Para tenerlas en Drive</Text>
      {nota(AYUDA_DRIVE)}

      <View ref={ancla('lista-copias')} collapsable={false}>
      {titulo('Restaurar')}
      {copias === null && <ActivityIndicator color={acento} />}
      {copias?.length === 0 && nota('Cuando haya una copia, va a aparecer acá.')}
      {copias?.map(c => (
        <View key={c.id} style={{ backgroundColor: tema.tarjeta, borderWidth: 1, borderColor: tema.borde, borderRadius: 12, padding: 14, marginBottom: 8 }}>
          <TouchableOpacity onPress={() => abrir(c)} disabled={ocupado} accessibilityRole="button"
            {...estadoA11y({ expanded: abierta?.id === c.id })}>
            <Text style={{ color: tema.texto, fontWeight: '700', fontSize: 14 }}>{formatearFechaHora(c.fecha)}</Text>
            <Text style={{ color: tema.textoSecundario, fontSize: 13, marginTop: 2 }}>
              {c.sana ? `${TEXTO_MOTIVO[c.motivo]} · ${materiasTxt(c.materias)} · ${formatearTamano(c.caracteres)}` : 'Dañada: no se puede restaurar'}
            </Text>
          </TouchableOpacity>
          {abierta?.id === c.id && (
            <View style={{ marginTop: 12 }}>
              {archivoAbierto && boton('Restaurar todo', () => restaurar(archivoAbierto), true)}
              {archivoAbierto?.perfiles.map(p => (
                <View key={p.id}>{boton(`Solo "${p.nombre}" (${materiasTxt(p.materias.length)})`, () => restaurar(archivoAbierto, p))}</View>
              ))}
              {botonBorrar('Borrar esta copia', () => confirmarBorrarUna(c))}
            </View>
          )}
        </View>
      ))}
      </View>
      {boton('Restaurar desde un archivo', () => navigation.navigate('ImportarExportar', { tab: 'importar' }))}
      {boton('Exportar eligiendo qué incluir', () => navigation.navigate('ImportarExportar', { tab: 'exportar' }))}
      {(copias?.length ?? 0) > 0 && <View style={{ marginTop: 16 }}>{botonBorrar('Borrar todas las copias', confirmarBorrarTodas)}</View>}
    </ScrollView>
    </ConTeclado>
  );
}
