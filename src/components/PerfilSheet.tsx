import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  type DimensionValue,
} from 'react-native';
import { ancla } from '../tutorial/anclas';
import { Modal } from './ModalApp';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore, CONFIG_DEFAULT } from '../store/useStore';
import { useTema } from '../theme/ThemeContext';
import { useAlert } from '../contexts/AlertContext';
import { useCopiaPrevia } from '../hooks/useCopiaPrevia';
import { useUnaVez } from '../hooks/useUnaVez';
import { MAX_NOMBRE, cargarPerfilEstado, hayLugarParaPerfil, nombreRepetido, perfilesALaVista, perfilesPropios } from '../utils/perfiles';
import { showAviso } from '../utils/avisos';
import { textoResumenPerfil } from '../utils/resumenPerfil';
import { estadoA11y } from '../utils/estadoA11y';
import { HOJA } from '../utils/anchoPantalla';

interface Props {
  visible: boolean;
  onCerrar: () => void;
}

export function PerfilSheet({ visible, onCerrar }: Props) {
  const { bottom: bottomInset } = useSafeAreaInsets();
  const safeBottomModal = Math.max(bottomInset, Platform.OS === 'android' ? 24 : 0);
  const { perfiles, perfilActivoId, cambiarPerfil, crearPerfil, renombrarPerfil, eliminarPerfil, materias, config } =
    useStore();
  // El perfil del tutorial solo se ve mientras se está en él.
  const visibles = perfilesALaVista(perfiles, perfilActivoId);
  const tema = useTema();
  const { showConfirm, showAlert } = useAlert();
  const hacerCopiaPrevia = useCopiaPrevia();
  const unaVez = useUnaVez();
  const avisarSinGuardar = () =>
    showAlert('Hay cambios sin guardar', 'No pudimos guardar los últimos cambios, así que no cambiamos de perfil. Probá de nuevo.');

  const isWeb = Platform.OS === 'web';

  const [renombrandoId, setRenombrandoId] = useState<string | null>(null);
  const [nombreEdicion, setNombreEdicion] = useState('');
  const [creando, setCreando] = useState(false);
  const [nombreNuevo, setNombreNuevo] = useState('');
  const [menuId, setMenuId] = useState<string | null>(null);
  const [resumenes, setResumenes] = useState<Record<string, string>>({});

  // Punto 16: "52/120 cr · modificado hoy" por perfil. El activo usa lo que hay en memoria
  // (puede tener cambios más nuevos que lo guardado) y la fecha de lo guardado.
  useEffect(() => {
    if (!visible) { setMenuId(null); return; }
    let vigente = true;
    (async () => {
      const r: Record<string, string> = {};
      for (const p of visibles) {
        try {
          const guardado = await cargarPerfilEstado(p.id);
          const estado = p.id === perfilActivoId
            ? { materias, config, modificadoEn: guardado.modificadoEn }
            : { ...guardado, config: { ...CONFIG_DEFAULT, ...guardado.config } };
          r[p.id] = textoResumenPerfil(estado);
        } catch {
          // sin resumen para este perfil; la fila igual se muestra
        }
      }
      if (vigente) setResumenes(r);
    })();
    return () => { vigente = false; };
  }, [visible, perfiles, perfilActivoId, materias, config]);

  const handleCambiar = async (id: string) => {
    try {
      await cambiarPerfil(id);
    } catch {
      avisarSinGuardar();
      return;
    }
    onCerrar();
  };

  const nombreValido = (nombre: string, id?: string): boolean => {
    if (!nombre.trim()) showAviso('Escribí un nombre para el perfil', '');
    else if (nombreRepetido(nombre, perfiles, id)) showAviso('Ya tenés un perfil con ese nombre', 'Elegí otro para poder distinguirlos.');
    else return true;
    return false;
  };

  const handleConfirmarRenombrar = async (id: string) => {
    if (!nombreValido(nombreEdicion, id)) return;
    await renombrarPerfil(id, nombreEdicion);
    setRenombrandoId(null);
    setNombreEdicion('');
  };

  const handleEliminar = (id: string, nombre: string) => {
    setMenuId(null);
    showConfirm(
      'Eliminar perfil',
      `¿Eliminar "${nombre}"? Antes guardamos una copia en este dispositivo.`,
      async () => { if (await hacerCopiaPrevia('eliminar')) await eliminarPerfil(id); },
      { labelConfirmar: 'Eliminar', destructivo: true },
    );
  };

  const handleCrear = () => unaVez(async () => {
    if (!nombreValido(nombreNuevo)) return;
    try {
      await crearPerfil(nombreNuevo);
    } catch {
      avisarSinGuardar();
      return;
    }
    setCreando(false);
    setNombreNuevo('');
    onCerrar();
  });

  const cancelarCrear = () => {
    setCreando(false);
    setNombreNuevo('');
  };

  const inputStyle = {
    flex: 1,
    minWidth: 0,
    color: tema.texto,
    borderBottomWidth: 1,
    borderBottomColor: tema.acentoLineas ?? tema.acento,
    fontSize: 15,
    paddingVertical: 4,
  } as const;

  const filaPerfil = (perfil: { id: string; nombre: string; tutorial?: boolean }) => {
    const activo = perfilActivoId === perfil.id;
    const menuAbierto = menuId === perfil.id;
    return (
      <View key={perfil.id} style={{ borderBottomWidth: 1, borderBottomColor: tema.borde }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12 }}>
          {renombrandoId === perfil.id ? (
            <>
              <TextInput
                value={nombreEdicion}
                onChangeText={setNombreEdicion}
                accessibilityLabel="Nombre del perfil"
                onSubmitEditing={() => handleConfirmarRenombrar(perfil.id)}
                maxLength={MAX_NOMBRE}
                autoFocus
                style={inputStyle}
              />
              <TouchableOpacity onPress={() => handleConfirmarRenombrar(perfil.id)} style={{ marginLeft: 12 }} accessibilityLabel="Guardar nombre">
                <Text style={{ color: tema.acentoTexto ?? tema.acento, fontWeight: '700', fontSize: 16 }}>✓</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => { setRenombrandoId(null); setNombreEdicion(''); }} style={{ marginLeft: 10 }} accessibilityLabel="Cancelar">
                <Text style={{ color: tema.textoSecundario, fontSize: 16 }}>✕</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <TouchableOpacity
                style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center' }}
                onPress={() => handleCambiar(perfil.id)}
                accessibilityRole="radio"
                {...estadoA11y({ selected: activo }, true)}
                accessibilityLabel={`${perfil.nombre}${resumenes[perfil.id] ? `, ${resumenes[perfil.id]}` : ''}`}
              >
                <Text style={{ fontSize: 16, marginRight: 10, width: 22 }}>
                  {activo ? '✅' : '⬜'}
                </Text>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ color: tema.texto, fontSize: 15, fontWeight: '700' }} numberOfLines={1}>
                    {perfil.nombre}
                  </Text>
                  <Text style={{ color: tema.textoSecundario, fontSize: 12, marginTop: 2 }} numberOfLines={1}>
                    {resumenes[perfil.id] ?? ' '}
                  </Text>
                </View>
              </TouchableOpacity>
              {!perfil.tutorial && <TouchableOpacity
                onPress={() => setMenuId(menuAbierto ? null : perfil.id)}
                accessibilityRole="button"
                accessibilityLabel={`Más opciones de ${perfil.nombre}`}
                {...estadoA11y({ expanded: menuAbierto })}
                style={{ marginLeft: 8, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, backgroundColor: menuAbierto ? tema.tarjeta : 'transparent' }}
              >
                <Text style={{ color: tema.textoSecundario, fontSize: 18, fontWeight: '700' }}>⋯</Text>
              </TouchableOpacity>}
            </>
          )}
        </View>
        {/* Menú ⋯ de la fila */}
        {menuAbierto && renombrandoId !== perfil.id && (
          <View style={{ flexDirection: 'row', gap: 8, paddingBottom: 12, paddingLeft: 32 }}>
            <TouchableOpacity
              onPress={() => { setMenuId(null); setRenombrandoId(perfil.id); setNombreEdicion(perfil.nombre); }}
              style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, backgroundColor: tema.tarjeta }}
            >
              <Text style={{ color: tema.texto, fontSize: 13 }}>✏️ Renombrar</Text>
            </TouchableOpacity>
            {perfilesPropios(perfiles).length > 1 && (
              <TouchableOpacity
                onPress={() => handleEliminar(perfil.id, perfil.nombre)}
                style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, backgroundColor: tema.tarjeta, borderWidth: 1, borderColor: '#F44336' }}
              >
                <Text style={{ color: '#F44336', fontSize: 13 }}>🗑️ Eliminar</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </View>
    );
  };

  const contenido = (
    <>
      <Text style={{ color: tema.texto, fontSize: 16, fontWeight: '700', textAlign: 'center', marginBottom: 12 }}>
        Mis perfiles
      </Text>

      {visibles.map(filaPerfil)}

      {hayLugarParaPerfil(perfiles) && (
        <View style={{ marginTop: 14 }}>
          {creando ? (
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <TextInput
                value={nombreNuevo}
                onChangeText={setNombreNuevo}
                accessibilityLabel="Nombre del perfil"
                onSubmitEditing={handleCrear}
                maxLength={MAX_NOMBRE}
                placeholder="Nombre del perfil"
                placeholderTextColor={tema.textoSecundario}
                autoFocus
                style={inputStyle}
              />
              <TouchableOpacity onPress={handleCrear} style={{ marginLeft: 12 }} accessibilityLabel="Crear perfil">
                <Text style={{ color: tema.acentoTexto ?? tema.acento, fontWeight: '700', fontSize: 16 }}>✓</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={cancelarCrear} style={{ marginLeft: 10 }} accessibilityLabel="Cancelar">
                <Text style={{ color: tema.textoSecundario, fontSize: 16 }}>✕</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity onPress={() => setCreando(true)} style={{ paddingVertical: 10 }}>
              <Text style={{ color: tema.acentoTexto ?? tema.acento, fontWeight: '600', fontSize: 15 }}>+ Nuevo perfil</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      <TouchableOpacity onPress={onCerrar} style={{ marginTop: 18, alignItems: 'flex-end' }}>
        <Text style={{ color: tema.textoSecundario, fontWeight: '600', fontSize: 14 }}>Cerrar</Text>
      </TouchableOpacity>
    </>
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType={isWeb ? 'fade' : 'slide'}
      onRequestClose={onCerrar}
    >
      {isWeb ? (
        /* ── Web: modal centrado ── */
        <KeyboardAvoidingView style={{ flex: 1 }}>
          <TouchableOpacity
            style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center' }}
            activeOpacity={1}
            onPress={onCerrar}
          >
            <TouchableOpacity activeOpacity={1} onPress={() => {}} style={{ width: 380, maxWidth: '90%' as DimensionValue }}>
              <View
                ref={ancla('lista-perfiles')}
                collapsable={false}
                style={{
                  backgroundColor: tema.superficie,
                  borderRadius: 16,
                  padding: 24,
                  shadowColor: '#000',
                  shadowOpacity: 0.3,
                  shadowRadius: 16,
                  shadowOffset: { width: 0, height: 4 },
                }}
              >
                {contenido}
              </View>
            </TouchableOpacity>
          </TouchableOpacity>
        </KeyboardAvoidingView>
      ) : (
        /* ── Móvil: bottom sheet ── */
        <View style={{ flex: 1, justifyContent: 'flex-end' }}>
          <TouchableOpacity
            style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.5)' }}
            activeOpacity={1}
            onPress={onCerrar}
          />
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <View
              ref={ancla('lista-perfiles')}
              collapsable={false}
              style={{
                backgroundColor: tema.superficie,
                borderTopLeftRadius: 20,
                borderTopRightRadius: 20,
                paddingHorizontal: 20,
                paddingTop: 20,
                paddingBottom: 32 + safeBottomModal,
                ...HOJA,
              }}
            >
              {contenido}
            </View>
          </KeyboardAvoidingView>
        </View>
      )}
    </Modal>
  );
}
