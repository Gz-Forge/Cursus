import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Config, EstadoMateria, Materia } from '../../types';
import { useTema } from '../../theme/ThemeContext';
import { useEstadoEstilo } from '../../hooks/useEstadoEstilo';
import { calcularEstadoFinal } from '../../utils/calculos';
import { cadenaDe, curva, dibujoColumnas, dibujoFilas } from '../../utils/mapaPrevias';
import { esClaro } from '../../utils/colores';
import { estadoA11y } from '../../utils/estadoA11y';

const ANTES = '#A35CF5';
const DESPUES = '#39B36A';
const ORDEN: EstadoMateria[] = ['exonerado', 'aprobado', 'cursando', 'por_cursar', 'reprobado', 'recursar'];

interface Props {
  materias: Materia[];
  config: Config;
  elegidaId: string | null;
  onElegir: (id: string | null) => void;
  /** Altura de la materia elegida dentro del mapa, para desplazar la pantalla hasta ella. */
  onPosicion?: (y: number) => void;
  fondo: string;
}

/** Toda la carrera. Al elegir una materia se marca lo que pide antes y lo que abre después. */
export function MapaCompleto({ materias, config, elegidaId, onElegir, onPosicion, fondo }: Props) {
  const tema = useTema();
  const { getColor, getLabel, getLabelSingular } = useEstadoEstilo();
  const columnas = Platform.OS === 'web';
  const [ancho, setAncho] = useState(0);
  const horizontal = useRef<ScrollView>(null);

  const dibujo = useMemo(
    () => (columnas ? dibujoColumnas(materias) : ancho > 0 ? dibujoFilas(materias, ancho) : null),
    [materias, ancho, columnas],
  );
  const estados = useMemo(() => new Map(materias.map(m => [m.id, calcularEstadoFinal(m, config)])), [materias, config]);
  const cadena = useMemo(() => (elegidaId ? cadenaDe(materias, elegidaId) : null), [materias, elegidaId]);
  const deOpciones = (cadena?.opciones ?? []).flatMap(g => [...g.juntas, ...g.sueltas]);
  const antes = new Set(cadena ? [...cadena.previas, ...deOpciones, ...cadena.previasIndirectas].map(m => m.id) : []);
  const despues = new Set(cadena ? [...cadena.habilita, ...cadena.habilitaIndirectas].map(m => m.id) : []);

  // Al abrir el mapa con una materia ya elegida (desde Búsqueda o desde otra vista), se la trae a la vista.
  const ubicada = useRef(false);
  useEffect(() => {
    if (ubicada.current || !dibujo) return;
    const caja = elegidaId ? dibujo.cajas.get(elegidaId) : undefined;
    const t = setTimeout(() => {
      ubicada.current = true;
      if (!caja) return;
      onPosicion?.(caja.y);
      horizontal.current?.scrollTo({ x: Math.max(0, caja.x - 180), animated: false });
    }, 120);
    return () => clearTimeout(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- solo la primera vez que hay medidas
  }, [dibujo]);

  const elegida = elegidaId && dibujo ? dibujo.cajas.get(elegidaId) : undefined;
  const lineas = elegida && cadena && dibujo ? [
    ...cadena.previas.map(p => ({ id: `a${p.id}`, d: curva(dibujo.cajas.get(p.id)!, elegida, columnas), color: ANTES, opcion: false })),
    ...[...new Set(deOpciones)].filter(o => !cadena.previas.includes(o))
      .map(o => ({ id: `o${o.id}`, d: curva(dibujo.cajas.get(o.id)!, elegida, columnas), color: ANTES, opcion: true })),
    ...cadena.habilita.map(h => ({
      id: `d${h.id}`, d: curva(elegida, dibujo.cajas.get(h.id)!, columnas), color: DESPUES,
      opcion: cadena.habilitaComoOpcion?.includes(h) ?? false,
    })),
  ] : [];
  const hayOpciones = materias.some(m => (m.previasOpciones?.length ?? 0) > 0);
  const enUso = ORDEN.filter(e => [...estados.values()].includes(e));

  const lienzo = dibujo && (
    <View style={{ width: dibujo.ancho, height: dibujo.alto }}>
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0 }}>
        <Svg width={dibujo.ancho} height={dibujo.alto}>
          {lineas.map(l => <Path key={l.id} d={l.d} stroke={l.color} strokeWidth={2.2} strokeDasharray={l.opcion ? '5 4' : undefined} fill="none" />)}
        </Svg>
      </View>
      {dibujo.semestres.map(s => (
        <Text
          key={s.semestre}
          style={{
            position: 'absolute', left: s.x, top: s.y + (columnas ? 2 : 8),
            color: columnas ? (tema.acentoTexto ?? tema.acento) : tema.textoSecundario, fontSize: 13, fontWeight: '600',
          }}
        >
          {columnas ? `${s.semestre}° semestre` : `${s.semestre}°`}
        </Text>
      ))}
      {materias.map(m => {
        const c = dibujo.cajas.get(m.id);
        if (!c) return null;
        const estado = estados.get(m.id)!;
        const color = getColor(estado);
        const esElegida = m.id === elegidaId;
        const borde = esElegida ? tema.texto : antes.has(m.id) ? ANTES : despues.has(m.id) ? DESPUES : null;
        const relacion = esElegida ? '' : antes.has(m.id) ? ', se necesita antes' : despues.has(m.id) ? ', se abre después' : '';
        return (
          <TouchableOpacity
            key={m.id}
            onPress={() => onElegir(esElegida ? null : m.id)}
            hitSlop={3}
            accessibilityRole="button"
            {...estadoA11y({ selected: esElegida })}
            accessibilityLabel={`${m.numero}, ${m.nombre}, ${getLabelSingular(estado)}${relacion}`}
            style={{
              position: 'absolute', left: c.x, top: c.y, width: c.ancho, height: c.alto, borderRadius: 8,
            }}
          >
            <View
              style={{
                flex: 1, borderRadius: 8, justifyContent: 'center', overflow: 'hidden',
                opacity: elegida && !borde ? 0.25 : 1,
                borderWidth: borde ? 3 : 0, borderColor: borde ?? 'transparent',
                backgroundColor: columnas ? tema.tarjeta : color,
                alignItems: columnas ? 'stretch' : 'center',
              }}
            >
              {columnas ? (
                <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
                  <View style={{ width: 5, alignSelf: 'stretch', backgroundColor: color }} />
                  <Text numberOfLines={2} style={{ flex: 1, color: tema.texto, fontSize: 12, lineHeight: 15, paddingHorizontal: 7 }}>
                    {m.numero} · {m.nombre}
                  </Text>
                </View>
              ) : (
                <Text allowFontScaling={false} style={{ color: esClaro(color) ? '#111111' : '#FFFFFF', fontSize: m.numero > 99 ? 12 : 13, fontWeight: '700' }}>
                  {m.numero}
                </Text>
              )}
            </View>
          </TouchableOpacity>
        );
      })}
    </View>
  );

  const muestra = (color: string, texto: string, hueco = false) => (
    <View key={texto} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      <View style={{ width: 12, height: 12, borderRadius: 3, ...(hueco ? { borderWidth: 3, borderColor: color } : { backgroundColor: color }) }} />
      <Text style={{ color: tema.textoSecundario, fontSize: 12 }}>{texto}</Text>
    </View>
  );

  return (
    <View style={{ backgroundColor: fondo, borderRadius: 10, padding: 10 }}>
      {/* Las dos de la cadena están siempre: si aparecieran al elegir, el mapa saltaría */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 4, marginBottom: 12 }}>
        {enUso.map(e => muestra(getColor(e), getLabel(e)))}
        {muestra(ANTES, 'Se necesita antes', true)}
        {muestra(DESPUES, 'Se abre después', true)}
        {hayOpciones && <Text style={{ color: tema.textoSecundario, fontSize: 12 }}>- - - Alcanza con una</Text>}
      </View>
      <View onLayout={e => setAncho(Math.floor(e.nativeEvent.layout.width))}>
        {columnas ? <ScrollView ref={horizontal} horizontal>{lienzo}</ScrollView> : lienzo}
      </View>
    </View>
  );
}
