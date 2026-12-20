import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, Keyboard, Platform, ScrollView, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTema } from '../theme/ThemeContext';
import { useStore } from '../store/useStore';
import { cargarPerfilEstado } from '../utils/perfiles';
import { navegacion } from '../navigation/navegacion';
import { alAvisar, Medida, medirAncla, medirNodo, traerALaVista } from './anclas';
import { ANCLAS, anclaEnRuta, LECCIONES, PasoTutorial, PESTANAS, TEXTOS } from './tipos';
import { pasoEn, resumenTemas, temasPorDefecto, ultimaBasica } from './motor';
import { Caja, dondeEsta, marco, topVentana } from './posicion';
import {
  abrirVentana, achicar, agregarCapaTutorial, avanzar, cerrarTutorial, cumplirPaso, empezarLeccion, empezarTemas, irALaPantalla,
  omitirTutorial, prepararTutorial, quitarCapaTutorial, recibirAviso, retroceder, revisarPerfil, revisarRegla,
  salirDelTutorial, useTutorial,
} from './estadoTutorial';

const ROJO = '#FF4B4B';
const VERDE = '#4CC97A';
const CADA = 250;

/** Montar una sola vez en App: arranca el tutorial y mira si se cumple cada paso. */
export function Tutorial() {
  useEffect(() => {
    prepararTutorial();
    const soltarAvisos = alAvisar(recibirAviso);
    const soltarStore = useStore.subscribe(() => { revisarPerfil(); revisarRegla(); });
    return () => { soltarAvisos(); soltarStore(); };
  }, []);
  return <CapaTutorial principal />;
}

/** Como los avisos breves: hay una capa en la pantalla y otra en cada ventana, y dibuja la última. */
export function CapaTutorial({ principal = false }: { principal?: boolean }) {
  const [id, setId] = useState<number | null>(null);
  useEffect(() => {
    const capa = agregarCapaTutorial();
    setId(capa);
    return () => quitarCapaTutorial(capa);
  }, []);
  const dibuja = useTutorial(s => id !== null && s.capas[s.capas.length - 1] === id && (s.ventana !== null || s.lugar !== null));
  return dibuja ? <Contenido enVentana={!principal} /> : null;
}

function Contenido({ enVentana }: { enVentana: boolean }) {
  const ventana = useTutorial(s => s.ventana);
  const lugar = useTutorial(s => s.lugar);
  if (ventana) return <Ventanas key={ventana} />;
  const paso = lugar ? pasoEn(lugar) : null;
  return paso ? <Paso key={paso.id} paso={paso} enVentana={enVentana} /> : null;
}

// ── Paso en curso ─────────────────────────────────────────────────────────────

interface Vista {
  /** Elemento a marcar, en coordenadas de la capa. */
  caja: Caja | null;
  /** Ancla que se marca: la del paso o, si todavía no se ve, una guía para llegar. */
  id: string;
  fija: boolean;
  rutaBien: boolean;
  tapado: boolean;
  /** La pantalla tiene la barra de pestañas abajo. */
  conBarra: boolean;
}

const SIN_VER: Vista = { caja: null, id: '', fija: false, rutaBien: true, tapado: false, conBarra: false };

function Paso({ paso, enVentana }: { paso: PasoTutorial; enVentana: boolean }) {
  const tema = useTema();
  const insets = useSafeAreaInsets();
  const { height: altoPantalla } = useWindowDimensions();
  const lugar = useTutorial(s => s.lugar)!;
  const hecho = useTutorial(s => s.hecho);
  const achicada = useTutorial(s => s.achicada);
  const capaRef = useRef<View>(null);
  const [vista, setVista] = useState<Vista>(SIN_VER);
  const [tam, setTam] = useState({ ancho: 0, alto: 0 });
  const [altoVentana, setAltoVentana] = useState(190);
  const [teclado, setTeclado] = useState(0);
  const web = Platform.OS === 'web';
  const traidas = useRef(new Set<string>());

  useEffect(() => {
    if (web) return;
    const abre = Keyboard.addListener('keyboardDidShow', e => setTeclado(e.endCoordinates.screenY));
    const cierra = Keyboard.addListener('keyboardDidHide', () => setTeclado(0));
    return () => { abre.remove(); cierra.remove(); };
  }, [web]);

  // Se vuelve a medir seguido en lugar de escuchar cada scroll, giro o cambio de pestaña de todas las pantallas.
  useEffect(() => {
    let vivo = true;
    let midiendo = false;
    const medir = async () => {
      if (midiendo || AppState.currentState === 'background') return;
      midiendo = true;
      try {
        const ruta = navegacion.isReady() ? navegacion.getCurrentRoute()?.name ?? '' : '';
        if (paso.fin.startsWith('aparece:')) {
          const espera = paso.fin.slice(8);
          if (anclaEnRuta(espera, ruta) && (await medirAncla(espera))) { if (vivo) cumplirPaso(); return; }
        }
        const capa = await medirNodo(capaRef.current as any);
        if (!capa) return;
        const conBarra = !web && !enVentana && PESTANAS.includes(ruta);
        let nueva: Vista = { ...SIN_VER, rutaBien: false, conBarra };
        for (const id of [paso.ancla, ...(paso.guia ?? [])]) {
          if (!anclaEnRuta(id, ruta)) continue;
          nueva.rutaBien = true;
          const m: Medida | null = await medirAncla(id);
          if (!m) continue;
          // Con una ventana de la app abierta, lo de atrás no se puede tocar.
          if (enVentana && !ANCLAS[id].ventana && id !== 'deshacer') { nueva.tapado = true; continue; }
          nueva = {
            caja: { x: m.x - capa.x, y: m.y - capa.y, ancho: m.ancho, alto: m.alto },
            id, fija: !!ANCLAS[id].fija || !!ANCLAS[id].ventana, rutaBien: true, tapado: false, conBarra,
          };
          break;
        }
        if (vivo) setVista(v => (JSON.stringify(v) === JSON.stringify(nueva) ? v : nueva));
      } finally {
        midiendo = false;
      }
    };
    medir();
    const t = setInterval(medir, CADA);
    return () => { vivo = false; clearInterval(t); };
  }, [paso, enVentana, web]);

  const alto = tam.alto || altoPantalla;
  const espacio = {
    alto: teclado > 0 ? Math.min(alto, teclado) : alto,
    arriba: insets.top,
    // Sin elemento, o marcando algo de la barra de abajo, se deja libre la barra de pestañas.
    abajo: teclado > 0 ? 0 : insets.bottom + (vista.conBarra ? 58 : 0),
  };
  const donde = vista.caja ? dondeEsta(espacio, vista.caja, vista.fija) : 'visible';
  // Se ve solo la parte de arriba, pero entero entraría.
  const cortado = !!vista.caja && !vista.fija && vista.caja.alto < espacio.alto * 0.7
    && vista.caja.y + vista.caja.alto > espacio.alto - espacio.abajo;
  // Una sola vez por elemento: después, el usuario se mueve libremente y queda la ayuda escrita.
  useEffect(() => {
    if ((donde === 'visible' && !cortado) || traidas.current.has(vista.id)) return;
    traidas.current.add(vista.id);
    const ruta = navegacion.isReady() ? navegacion.getCurrentRoute()?.name ?? '' : '';
    traerALaVista(ruta, vista.id);
  }, [donde, cortado, vista.id]);
  const caja = donde === 'visible' ? vista.caja : null;
  const top = topVentana(espacio, achicada ? 44 : altoVentana, caja, enVentana && !web);

  // En pantallas anchas las ventanas de la app van centradas: el paso se corre al costado para no taparlas.
  const costado = web && enVentana && tam.ancho >= 860 ? Math.max(280, (tam.ancho - 460) / 2 - 20) : 0;

  let ayuda = '';
  const cerrarAntes = !vista.caja && (vista.tapado || (enVentana && !vista.rutaBien));
  if (cerrarAntes) ayuda = 'Cerrá la ventana abierta para seguir.';
  else if (vista.caja && donde !== 'visible') ayuda = `Está más ${donde}: deslizá la pantalla.`;
  const llevame = !cerrarAntes && !vista.rutaBien;

  return (
    <View
      ref={capaRef}
      collapsable={false}
      pointerEvents="box-none"
      onLayout={e => setTam({ ancho: e.nativeEvent.layout.width, alto: e.nativeEvent.layout.height })}
      style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 9000 }}
    >
      {caja && tam.ancho > 0 && <Marco caja={marco(caja, tam.ancho, vista.fija ? { ...espacio, abajo: 0 } : espacio)} hecho={hecho} />}
      {cerrarAntes && !web ? (
        // Solo una línea: la ventana entera podría tapar justo el botón de cerrar.
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: insets.top + 8, alignItems: 'center', paddingHorizontal: 10 }}>
          <Text
            accessibilityLiveRegion="polite"
            style={{
              color: '#fff', fontSize: 14, fontWeight: '700', backgroundColor: tema.acentoFondo ?? tema.acento,
              paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20, overflow: 'hidden', elevation: 8,
            }}
          >
            {ayuda}
          </Text>
        </View>
      ) : achicada ? (
        <TouchableOpacity
          onPress={() => achicar(false)}
          accessibilityRole="button"
          style={{ position: 'absolute', left: 12, top, minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 22, backgroundColor: tema.acentoFondo ?? tema.acento, elevation: 8 }}
        >
          <Text style={{ color: '#fff', fontSize: 14, fontWeight: '700' }}>Ver paso {lugar.paso + 1} de {LECCIONES[lugar.leccion].pasos.length}</Text>
        </TouchableOpacity>
      ) : (
        <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, top: costado ? Math.max(12, alto - altoVentana - 12) : top, alignItems: costado ? 'flex-start' : 'center', paddingHorizontal: 10 }}>
          <View
            onLayout={e => setAltoVentana(e.nativeEvent.layout.height)}
            style={{
              width: '100%', maxWidth: costado || 440, maxHeight: Math.max(200, espacio.alto * 0.45),
              backgroundColor: tema.superficie, borderRadius: 14, borderWidth: 1.5, borderColor: tema.acentoLineas ?? tema.acento,
              shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 12,
            }}
          >
            <Tarjeta paso={paso} hecho={hecho} ayuda={ayuda} llevame={llevame} />
          </View>
        </View>
      )}
    </View>
  );
}

function Marco({ caja, hecho }: { caja: Caja; hecho: boolean }) {
  const [opacidad] = useState(() => new Animated.Value(1));
  useEffect(() => {
    let vivo = true;
    let anim: Animated.CompositeAnimation | null = null;
    opacidad.setValue(1);
    if (!hecho) {
      AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then(reducir => {
        if (!vivo || reducir) return;
        const nativo = Platform.OS !== 'web';
        anim = Animated.loop(Animated.sequence([
          Animated.timing(opacidad, { toValue: 0.25, duration: 550, useNativeDriver: nativo }),
          Animated.timing(opacidad, { toValue: 1, duration: 550, useNativeDriver: nativo }),
        ]));
        anim.start();
      });
    }
    return () => { vivo = false; anim?.stop(); };
  }, [hecho, opacidad]);
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute', left: caja.x, top: caja.y, width: caja.ancho, height: caja.alto,
        borderWidth: 3, borderRadius: 10, borderColor: hecho ? VERDE : ROJO, opacity: opacidad,
      }}
    />
  );
}

function Tarjeta({ paso, hecho, ayuda, llevame }: { paso: PasoTutorial; hecho: boolean; ayuda: string; llevame: boolean }) {
  const tema = useTema();
  const lugar = useTutorial(s => s.lugar)!;
  const leccion = LECCIONES[lugar.leccion];
  const web = Platform.OS === 'web';
  const texto = (web && paso.com) || paso.t;
  const detalle = (web && paso.dcom) || paso.d;
  const acento = tema.acentoTexto ?? tema.acento;

  useEffect(() => {
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(texto);
  }, [texto]);

  const enlace = (label: string, onPress: () => void, color = acento) => (
    <TouchableOpacity onPress={onPress} accessibilityRole="button" hitSlop={{ top: 6, bottom: 6 }} style={{ paddingVertical: 8, paddingHorizontal: 6 }}>
      <Text style={{ color, fontSize: 13, fontWeight: '600' }}>{label}</Text>
    </TouchableOpacity>
  );
  const principal = llevame
    ? { label: 'Llevame', onPress: () => irALaPantalla(paso.ruta) }
    : paso.fin === 'leer' ? { label: 'Entendido', onPress: cumplirPaso }
      : paso.seguir ? { label: paso.seguir, onPress: cumplirPaso } : null;

  return (
    <View style={{ flexShrink: 1, paddingHorizontal: 14, paddingTop: 6, paddingBottom: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text numberOfLines={1} style={{ color: tema.textoSecundario, fontSize: 12, flex: 1 }}>
          Lección {lugar.leccion + 1} · paso {lugar.paso + 1} de {leccion.pasos.length}
        </Text>
        {enlace('Achicar', () => achicar(true))}
        {enlace('Salir', () => abrirVentana('salir'))}
      </View>
      <Text style={{ color: tema.texto, fontSize: 15, fontWeight: '700' }}>{leccion.titulo}</Text>
      <View style={{ flexDirection: 'row', gap: 4, marginTop: 6, marginBottom: 9 }}>
        {leccion.pasos.map((p, i) => (
          <View key={p.id} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i < lugar.paso || (i === lugar.paso && hecho) ? VERDE : i === lugar.paso ? acento : tema.borde }} />
        ))}
      </View>
      {/* Con letra grande el texto se desplaza y los botones quedan siempre a la vista */}
      <ScrollView bounces={false} style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ paddingBottom: 2 }}>
      <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', gap: 9 }}>
        <View style={{ width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: hecho ? '#1F8A4C' : (tema.acentoFondo ?? tema.acento) }}>
          <Text style={{ color: '#fff', fontSize: 13, fontWeight: '700' }}>{hecho ? '✓' : lugar.paso + 1}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: hecho ? VERDE : tema.texto, fontSize: 15, lineHeight: 21 }}>{texto}</Text>
          {detalle && <Text style={{ color: tema.textoSecundario, fontSize: 13, lineHeight: 18, marginTop: 4 }}>{detalle}</Text>}
          {ayuda !== '' && !hecho && <Text style={{ color: '#FF9800', fontSize: 13, fontWeight: '600', marginTop: 6 }}>{ayuda}</Text>}
        </View>
      </View>
      </ScrollView>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4, minHeight: 40 }}>
        {lugar.paso > 0 ? enlace('Atrás', retroceder, tema.textoSecundario) : <View />}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {paso.fin !== 'leer' && !paso.seguir && enlace('Saltar este paso', avanzar, tema.textoSecundario)}
          {principal && (
            <TouchableOpacity
              onPress={principal.onPress}
              accessibilityRole="button"
              style={{ minHeight: 40, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 9, backgroundColor: tema.acentoFondo ?? tema.acento }}
            >
              <Text style={{ color: '#fff', fontSize: 14, fontWeight: '700' }}>{principal.label}</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </View>
  );
}

// ── Ventanas: inicio, lecciones terminadas, final… ────────────────────────────

function Ventanas() {
  const tema = useTema();
  const insets = useSafeAreaInsets();
  const ventana = useTutorial(s => s.ventana)!;
  const lugar = useTutorial(s => s.lugar);
  const ocupado = useTutorial(s => s.ocupado);
  const guardado = useTutorial(s => s.guardado);
  const [borrar, setBorrar] = useState(false);
  const [usarAjustes, setUsarAjustes] = useState(true);
  /** Temas marcados en la lista. */
  const [temas, setTemas] = useState(() => temasPorDefecto(guardado.hechas));
  // Si la carrera propia ya tiene materias, seguramente también tiene sus ajustes: no se pisan sin querer.
  useEffect(() => {
    if (ventana !== 'final' || !guardado.origen) return;
    cargarPerfilEstado(guardado.origen).then(e => { if (e.materias.length > 0) setUsarAjustes(false); }).catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al abrirse
  }, []);

  const boton = (label: string, onPress: () => void, principal = false, detalle = '', habilitado = true) => (
    <TouchableOpacity
      key={label}
      onPress={onPress}
      disabled={ocupado || !habilitado}
      accessibilityRole="button"
      accessibilityState={{ disabled: ocupado || !habilitado }}
      style={{
        minHeight: 48, justifyContent: 'center', borderRadius: 11, paddingVertical: 10, paddingHorizontal: 14, marginTop: 8, opacity: ocupado || !habilitado ? 0.6 : 1,
        backgroundColor: principal ? (tema.acentoFondo ?? tema.acento) : tema.tarjeta,
        borderWidth: 1, borderColor: principal ? 'transparent' : tema.borde,
      }}
    >
      <Text style={{ color: principal ? '#fff' : tema.texto, fontSize: 15, fontWeight: '700', textAlign: detalle ? 'left' : 'center' }}>{label}</Text>
      {detalle !== '' && <Text style={{ color: tema.textoSecundario, fontSize: 13, marginTop: 2 }}>{detalle}</Text>}
    </TouchableOpacity>
  );
  const opcion = (label: string, marcada: boolean, onPress: () => void, rol: 'radio' | 'checkbox', detalle = '') => (
    <TouchableOpacity
      key={label}
      onPress={onPress}
      accessibilityRole={rol}
      accessibilityState={{ checked: marcada }}
      aria-checked={marcada}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 46, marginTop: 6, paddingHorizontal: 12, borderRadius: 10, backgroundColor: tema.tarjeta }}
    >
      <View style={{
        width: 20, height: 20, borderRadius: rol === 'radio' ? 10 : 5, borderWidth: 2, borderColor: marcada ? (tema.acentoLineas ?? tema.acento) : tema.textoSecundario,
        backgroundColor: marcada ? (tema.acentoFondo ?? tema.acento) : 'transparent', alignItems: 'center', justifyContent: 'center',
      }}>
        {marcada && <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700', lineHeight: 16 }}>✓</Text>}
      </View>
      <Text style={{ color: tema.texto, fontSize: 14, flex: 1 }}>{label}</Text>
      {detalle !== '' && <Text style={{ color: tema.textoSecundario, fontSize: 12 }}>{detalle}</Text>}
    </TouchableOpacity>
  );
  const irYCerrar = (ruta: string, params: object = {}) => {
    abrirVentana(null);
    irALaPantalla(ruta, params);
  };

  let titulo = '';
  let texto = '';
  let cuerpo: React.ReactNode = null;
  /** Botones que quedan a la vista aunque el contenido se desplace. */
  let pie: React.ReactNode = null;
  if (ventana === 'inicio') {
    const t = TEXTOS.inicio;
    titulo = t.titulo; texto = t.texto;
    cuerpo = <>{boton(t.si, () => abrirVentana('elegir'), true)}{boton(t.no, omitirTutorial)}</>;
  } else if (ventana === 'elegir') {
    const t = TEXTOS.elegir;
    const todos = LECCIONES.map(l => l.id);
    const todo = temas.length === todos.length;
    titulo = t.titulo; texto = t.texto;
    cuerpo = <>
      {opcion(t.todo, todo, () => setTemas(todo ? [] : todos), 'checkbox', `${LECCIONES.reduce((n, l) => n + l.pasos.length, 0)} pasos`)}
      <View style={{ height: 1, backgroundColor: tema.borde, marginTop: 8, marginBottom: 2 }} />
      {LECCIONES.map(l => opcion(
        l.titulo, temas.includes(l.id),
        () => setTemas(x => (x.includes(l.id) ? x.filter(id => id !== l.id) : [...x, l.id])),
        'checkbox', `${l.pasos.length} pasos${guardado.hechas.includes(l.id) ? ' · hecha' : ''}`,
      ))}
    </>;
    pie = <>
      {boton(temas.length > 0 ? `${t.si} · ${resumenTemas(temas)}` : t.vacio, () => empezarTemas(temas), true, '', temas.length > 0)}
      {boton(t.no, () => abrirVentana(guardado.origen ? 'final' : 'inicio'))}
    </>;
  } else if (ventana === 'retomar') {
    const t = TEXTOS.retomar;
    const l = LECCIONES.find(x => x.id === guardado.pendiente?.leccion);
    titulo = t.titulo; texto = t.texto.replace('{leccion}', l?.titulo ?? LECCIONES[0].titulo);
    cuerpo = <>{boton(t.si, () => empezarLeccion(), true)}{boton(t.no, salirDelTutorial)}</>;
  } else if (ventana === 'caminos') {
    const t = TEXTOS.caminos;
    const rutas: [string, object][] = [['PromptsIA', {}], ['ImportarExportar', { tab: 'importar' }], ['CrearMateria', {}]];
    titulo = t.titulo;
    cuerpo = <>
      {t.opciones.map(([label, detalle], i) => boton(label, () => irYCerrar(...rutas[i]), false, detalle))}
      {boton(t.cerrar, () => abrirVentana(null))}
    </>;
  } else if (ventana === 'salir') {
    const t = TEXTOS.salir;
    titulo = t.titulo; texto = t.texto;
    cuerpo = <>{boton(t.no, () => abrirVentana(null), true)}{boton(t.si, salirDelTutorial)}</>;
  } else if (ventana === 'sinLugar') {
    titulo = TEXTOS.sinLugar.titulo; texto = TEXTOS.sinLugar.texto;
    cuerpo = boton('Entendido', () => abrirVentana(null), true);
  } else if (ventana === 'finLeccion' && lugar) {
    const t = TEXTOS.finLeccion;
    // Al terminar una lección, la pendiente ya es la que sigue.
    const sigue = Math.max(0, LECCIONES.findIndex(l => l.id === guardado.pendiente?.leccion));
    const sig = LECCIONES[sigue];
    const quedan = guardado.elegidas.length;
    const basico = quedan === 0 && lugar.leccion === ultimaBasica();
    titulo = basico ? 'Terminaste lo básico' : t.titulo;
    texto = basico
      ? 'Quedan lecciones opcionales. También las vas a encontrar en Ajustes > App > Tutorial.'
      : `Terminaste "${LECCIONES[lugar.leccion].titulo}".${quedan > 0 ? ` Te ${quedan === 1 ? 'queda 1 tema' : `quedan ${quedan} temas`}.` : ''}`;
    cuerpo = <>{boton(`${t.si}: ${sig.titulo}`, () => empezarLeccion(sigue), true)}{boton(t.no, () => abrirVentana('final'))}</>;
  } else if (ventana === 'final') {
    const t = TEXTOS.final;
    titulo = temasPorDefecto(guardado.hechas).length === 0 ? t.titulo : t.parcial; texto = t.texto;
    cuerpo = <>
      {opcion(t.dejar, !borrar, () => setBorrar(false), 'radio')}
      {opcion(t.borrar, borrar, () => setBorrar(true), 'radio')}
      <View style={{ height: 8 }} />
      {opcion(t.ajustes, usarAjustes, () => setUsarAjustes(v => !v), 'checkbox')}
      <View style={{ height: 6 }} />
      {boton(t.si, () => cerrarTutorial({ borrar, usarAjustes }), true)}
      {LECCIONES.some(l => !guardado.hechas.includes(l.id))
        && boton(t.mas, () => { setTemas(temasPorDefecto(guardado.hechas)); abrirVentana('elegir'); })}
    </>;
  }

  return (
    <View
      accessibilityViewIsModal
      style={{
        position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 9000, backgroundColor: 'rgba(0,0,0,0.7)',
        justifyContent: 'center', alignItems: 'center', padding: 20, paddingTop: 20 + insets.top, paddingBottom: 20 + insets.bottom,
      }}
    >
      <View style={{ width: '100%', maxWidth: 420, maxHeight: '100%', backgroundColor: tema.superficie, borderRadius: 16 }}>
        <ScrollView bounces={false} style={{ flexShrink: 1 }} contentContainerStyle={{ padding: 20 }}>
          <Text accessibilityRole="header" style={{ color: tema.texto, fontSize: 18, fontWeight: '700' }}>{titulo}</Text>
          {texto !== '' && <Text style={{ color: tema.textoSecundario, fontSize: 14, lineHeight: 20, marginTop: 6, marginBottom: 6 }}>{texto}</Text>}
          {cuerpo}
        </ScrollView>
        {pie && <View style={{ paddingHorizontal: 20, paddingBottom: 20, paddingTop: 4, borderTopWidth: 1, borderTopColor: tema.borde }}>{pie}</View>}
      </View>
    </View>
  );
}

/** Lista de lecciones en Ajustes > App. */
export function MenuTutorial() {
  const tema = useTema();
  const hechas = useTutorial(s => s.guardado.hechas);
  const pendiente = useTutorial(s => s.guardado.pendiente);
  const ocupado = useTutorial(s => s.ocupado);
  const acento = tema.acentoTexto ?? tema.acento;
  return (
    <View style={{ backgroundColor: tema.tarjeta, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 4, marginBottom: 16 }}>
      {LECCIONES.map((l, i) => {
        const estado = pendiente?.leccion === l.id ? 'Seguir' : hechas.includes(l.id) ? 'Repetir' : 'Empezar';
        return (
          <TouchableOpacity
            key={l.id}
            disabled={ocupado}
            onPress={() => empezarLeccion(estado === 'Seguir' ? undefined : i)}
            accessibilityRole="button"
            accessibilityLabel={`Lección ${i + 1}, ${l.titulo}. ${estado}`}
            style={{ flexDirection: 'row', alignItems: 'center', minHeight: 46, gap: 10, borderTopWidth: i ? 1 : 0, borderTopColor: tema.borde }}
          >
            <Text style={{ color: tema.texto, fontSize: 14, flex: 1 }}>
              {i + 1}. {l.titulo}
              {hechas.includes(l.id) || l.opcional
                ? <Text style={{ color: tema.textoSecundario, fontSize: 12 }}>{hechas.includes(l.id) ? '  ✓ hecha' : '  opcional'}</Text>
                : null}
            </Text>
            <Text style={{ color: acento, fontSize: 13, fontWeight: '600' }}>{estado}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}
