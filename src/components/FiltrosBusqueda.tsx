import React, { useRef, useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, Pressable, ScrollView, useWindowDimensions } from 'react-native';
import { altoBarraEstado } from '../utils/barraEstado';
import { materiasTxt } from '../utils/cantidad';
import { Modal } from './ModalApp';
import { useTema } from '../theme/ThemeContext';
import { textoPillFiltro } from '../utils/busquedaFiltros';
import { estadoA11y } from '../utils/estadoA11y';

export interface OpcionFiltro {
  clave: string;
  etiqueta: string;
  icono?: string;
  color?: string;
  cantidad: number;
}

interface Props {
  /** Si es false no se muestra el botón de estados (solo aplica en la subpestaña "Todas"). */
  mostrarEstados: boolean;
  opcionesEstado: OpcionFiltro[];
  opcionesTipo: OpcionFiltro[];
  estadosSel: string[];
  tiposSel: string[];
  onAlternarEstado: (clave: string) => void;
  onAlternarTipo: (clave: string) => void;
  onVaciarEstados: () => void;
  onVaciarTipos: () => void;
  onLimpiar: () => void;
  /** Cambia cuando el padre cambia de subpestaña: cierra el desplegable. */
  claveCierre: string;
}

type Cual = 'estado' | 'tipo';

export function FiltrosBusqueda({
  mostrarEstados, opcionesEstado, opcionesTipo, estadosSel, tiposSel,
  onAlternarEstado, onAlternarTipo, onVaciarEstados, onVaciarTipos, onLimpiar, claveCierre,
}: Props) {
  const tema = useTema();
  const { width, height } = useWindowDimensions();
  const filaRef = useRef<View>(null);
  const [abierto, setAbierto] = useState<Cual | null>(null);
  const [ancla, setAncla] = useState({ x: 0, y: 0, w: 0 });

  useEffect(() => { setAbierto(null); }, [claveCierre]);
  useEffect(() => { if (!mostrarEstados && abierto === 'estado') setAbierto(null); }, [mostrarEstados, abierto]);

  const hayTipos = opcionesTipo.length > 0;
  if (!mostrarEstados && !hayTipos) return null;

  const acento = tema.acentoLineas ?? tema.acento;
  const acentoTxt = tema.acentoTexto ?? tema.acento;
  const hayFiltros = estadosSel.length > 0 || tiposSel.length > 0;

  const abrir = (cual: Cual) => {
    if (abierto === cual) { setAbierto(null); return; }
    if (abierto) { setAbierto(cual); return; }
    const nodo = filaRef.current;
    if (nodo && typeof nodo.measureInWindow === 'function') {
      nodo.measureInWindow((x, y, w, h) => {
        setAncla({ x, y: y + altoBarraEstado() + h, w });
        setAbierto(cual);
      });
    } else {
      setAbierto(cual);
    }
  };

  const pill = (cual: Cual, prefijo: string, sel: string[], etiqueta?: (x: string) => string) => {
    const activo = sel.length > 0;
    const texto = textoPillFiltro(prefijo, sel, etiqueta);
    return (
      <TouchableOpacity
        onPress={() => abrir(cual)}
        accessibilityRole="button"
        accessibilityLabel={`Filtrar por ${prefijo.toLowerCase()}`}
        {...estadoA11y({ selected: activo, expanded: abierto === cual })}
        style={{
          flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: 190,
          paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14, borderWidth: 1,
          borderColor: activo ? acento : tema.borde,
          backgroundColor: tema.tarjeta,
        }}
      >
        <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 12, fontWeight: activo ? '600' : '400', color: activo ? acentoTxt : tema.textoSecundario }}>
          {texto}
        </Text>
        <Text style={{ fontSize: 10, color: activo ? acentoTxt : tema.textoSecundario }}>{abierto === cual ? '▴' : '▾'}</Text>
      </TouchableOpacity>
    );
  };

  const opciones = abierto === 'estado' ? opcionesEstado : opcionesTipo;
  const seleccion = abierto === 'estado' ? estadosSel : tiposSel;
  const alternar = abierto === 'estado' ? onAlternarEstado : onAlternarTipo;
  const vaciar = abierto === 'estado' ? onVaciarEstados : onVaciarTipos;
  const maxAlto = Math.max(160, height - ancla.y - 40);

  return (
    <>
      <View ref={filaRef} collapsable={false} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, flexWrap: 'wrap' }}>
        {mostrarEstados && pill('estado', 'Estado', estadosSel, c => opcionesEstado.find(o => o.clave === c)?.etiqueta ?? c)}
        {hayTipos && pill('tipo', 'Tipo', tiposSel)}
        {hayFiltros && (
          <TouchableOpacity
            onPress={onLimpiar}
            accessibilityRole="button"
            accessibilityLabel="Limpiar filtros de estado y tipo"
            style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14, borderWidth: 1, borderColor: tema.borde, backgroundColor: tema.tarjeta }}
          >
            <Text style={{ fontSize: 12, color: tema.textoSecundario }}>Limpiar</Text>
          </TouchableOpacity>
        )}
      </View>

      <Modal visible={abierto !== null} transparent statusBarTranslucent animationType="fade" onRequestClose={() => setAbierto(null)}>
        <Pressable style={{ flex: 1 }} onPress={() => setAbierto(null)} accessibilityLabel="Cerrar filtro">
          <Pressable
            onPress={() => {}}
            style={{
              position: 'absolute', top: ancla.y, left: (ancla.w ? ancla.x : 0) + 12, width: Math.min(380, Math.max(0, (ancla.w || width) - 24)), maxHeight: maxAlto,
              backgroundColor: tema.superficie, borderRadius: 10, borderWidth: 1, borderColor: tema.borde,
              shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 8,
            }}
          >
            <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ paddingVertical: 4 }}>
              {opciones.map(o => {
                const marcada = seleccion.includes(o.clave);
                return (
                  <TouchableOpacity
                    key={o.clave}
                    onPress={() => alternar(o.clave)}
                    accessibilityRole="checkbox"
                    {...estadoA11y({ checked: marcada })}
                    accessibilityLabel={`${o.etiqueta}, ${materiasTxt(o.cantidad)}`}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10 }}
                  >
                    <View style={{
                      width: 20, height: 20, borderRadius: 4, borderWidth: 2, alignItems: 'center', justifyContent: 'center',
                      borderColor: marcada ? (o.color ?? acento) : tema.borde,
                      backgroundColor: marcada ? (o.color ?? tema.acentoFondo ?? tema.acento) : 'transparent',
                    }}>
                      {marcada && <Text allowFontScaling={false} style={{ color: tema.sobreAcento, fontSize: 13, fontWeight: '700', lineHeight: 16 }}>✓</Text>}
                    </View>
                    <Text numberOfLines={1} style={{ flex: 1, color: tema.texto, fontSize: 14, fontWeight: marcada ? '600' : '400' }}>
                      {o.icono ? `${o.icono} ` : ''}{o.etiqueta}
                    </Text>
                    <Text style={{ color: tema.textoSecundario, fontSize: 13 }}>{o.cantidad}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: tema.borde }}>
              <TouchableOpacity onPress={vaciar} accessibilityRole="button" hitSlop={8}>
                <Text style={{ color: tema.textoSecundario, fontSize: 13 }}>Ver todos</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setAbierto(null)} accessibilityRole="button" hitSlop={8}>
                <Text style={{ color: acentoTxt, fontSize: 13, fontWeight: '600' }}>Listo</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}
