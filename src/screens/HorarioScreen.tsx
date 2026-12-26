import React, { useState } from 'react';
import { naranjaAviso, rielApagado, textoSobre } from '../theme/contraste';
import { altoAsa } from '../utils/horarioSelector';
import { useAtras } from '../hooks/useAtras';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { View, Text, ScrollView, TouchableOpacity, Pressable, useWindowDimensions, Platform, Animated, TextInput, KeyboardAvoidingView } from 'react-native';
import { ancla } from '../tutorial/anclas';
import { Modal } from '../components/ModalApp';
import { useAlert } from '../contexts/AlertContext';
import { copiarConAviso } from '../utils/copiar';
import { useStore } from '../store/useStore';
import { showAviso } from '../utils/avisos';
import { borradoBloque, borradoEvaluacion } from '../utils/deshacer';
import { CompartirImagenModal } from '../components/CompartirImagenModal';
import { ImagenHorario } from '../components/ImagenHorario';
import { ANCHO_IMAGEN, datosImagenHorario, tituloSemana } from '../utils/imagenHorario';
import { borrarEnMateria, textoEvaluacionBorrada } from '../utils/useBorradoConDeshacer';
import { useTema } from '../theme/ThemeContext';
import { useEstadoEstilo } from '../hooks/useEstadoEstilo';
import TiledBackground from '../components/TiledBackground';
import { useFondoPantalla, useTemaPantalla, hexOpacity } from '../utils/useFondoPantalla';
import { BloqueHorario, EvaluacionSimple, GrupoEvaluacion, Materia, SubEvaluacion, TipoBloque, TipoNota } from '../types';
import { avisoPeso, asignadoGrupo, calcularEstadoFinal, convertirNotaDeTipo, pesoSubEvaluacion } from '../utils/calculos';
import {
  exportarJSONMultiMateria, generarEjemploJSON, compartirArchivo,
  parsearJSONMultiMateria, leerArchivo, repartirHorarios, sumarBloques, bloquesDeFilas,
  parsearCSV, leerICS, expandirEventosICS,
  generarEjemploCSV, generarEjemploTexto,
  avisoSinCursar, filasDeVistaPrevia, textoImportados, type FilaParseada,
} from '../utils/horarioImportExport';
import { desplazamientoHoy } from '../utils/horarioHoy';
import { calcularLayoutSuperposicion, LayoutBloque, ajustarAPaso, inicioQueEntra, DURACION_MIN_BLOQUE, textoBloque } from '../utils/horarioLayout';
import { SelectorHorario } from '../components/SelectorHorario';
import { escribirFechaFiltro, esIsoValida, fechaCercana, semanasEntre, sumarMeses, tituloMes } from '../utils/calendario';
import { fmtNum } from '../utils/ayudas';
import { focoEnBoton, hayVentanaAbierta } from '../utils/teclado';
import { COLORES_MATERIA_DEFAULT } from '../utils/vistaMes';
import { formatearDecimal, parsearDecimal, textoConTope, textoEditableDecimal } from '../utils/decimal';
import { ajustarNota } from '../utils/numerosNotas';
import { nombresTipoDe, generarICS } from '../utils/exportarICS';
import { VistaMesHorario } from '../components/VistaMesHorario';
import { mostrarCuentaRegresiva, textoCuentaRegresiva } from '../utils/cuentaRegresiva';
import { horariosSugeridos, horariosOcupados } from '../utils/horarioSelector';
import {
  LongPressGestureHandler,
  PanGestureHandler,
  TapGestureHandler,
  State,
  type PanGestureHandlerGestureEvent,
  type PanGestureHandlerEventPayload,
  type HandlerStateChangeEvent,
  type LongPressGestureHandlerStateChangeEvent,
  type TapGestureHandlerStateChangeEvent,
} from 'react-native-gesture-handler';
import { CampoSalon } from '../components/CampoSalon';
import { estadoA11y } from '../utils/estadoA11y';
import { contar, materiasTxt } from '../utils/cantidad';

const DIAS_CORTO = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const DIAS_LARGO = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const HORA_DEF_INICIO = 7 * 60;
const HORA_DEF_FIN   = 22 * 60;
const PX_POR_MIN     = 1.2;
const HORA_PX        = 60 * PX_POR_MIN; // 72px por hora
const TIME_COL_W     = 38;

function fmtHora(mins: number): string {
  return `${Math.floor(mins / 60).toString().padStart(2, '0')}:${(mins % 60).toString().padStart(2, '0')}`;
}

function isoDate(date: Date): string {
  const y = date.getFullYear();
  const m = (date.getMonth() + 1).toString().padStart(2, '0');
  const d = date.getDate().toString().padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function startOfWeek(date: Date, primerDia: 'lunes' | 'domingo' = 'domingo'): Date {
  const d = new Date(date);
  if (primerDia === 'lunes') {
    const day = d.getDay(); // 0=Dom, 1=Lun, ..., 6=Sáb
    d.setDate(d.getDate() - (day === 0 ? 6 : day - 1)); // retrocede al lunes
  } else {
    d.setDate(d.getDate() - d.getDay()); // retrocede al domingo
  }
  d.setHours(0, 0, 0, 0);
  return d;
}

function addDays(date: Date, n: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
}

function fmtFechaCorta(iso: string): string {
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}

/**
 * Punto 91: texto del bloque. Con dos líneas o más: la materia en negrita y
 * debajo el detalle, más tenue. Con una sola línea: "Materia · detalle".
 */
function TextoBloqueVista({ texto, color, lineas, fuente, cuenta }: {
  texto: { titulo: string; detalle: string; unaLinea: string };
  color: string;
  lineas: number;
  /** Tamaño de letra del bloque (configurable en Ajustes). */
  fuente: number;
  /** Punto 27: cuenta regresiva de una evaluación; solo se muestra si sobra lugar (nunca le quita lugar al nombre). */
  cuenta?: string | null;
}) {
  const altoLinea = fuente + 4;
  // Se prioriza el nombre: la cuenta necesita al menos 3 líneas (con detalle) o 2 (sin detalle).
  const hayDetalle = !!texto.detalle;
  const mostrarCuenta = !!cuenta && (hayDetalle ? lineas >= 3 : lineas >= 2);
  const lineasNombre = Math.max(1, lineas - (mostrarCuenta ? 1 : 0));
  // 2.1.0: el detalle (p. ej. el nombre de la evaluación) usa todas las líneas que sobran en el bloque.
  // La materia toma 1 línea (2 si el bloque es alto) y el detalle el resto, en vez de cortarse en 1 línea.
  const lineasTitulo = lineasNombre >= 5 ? 2 : 1;
  const lineasDetalle = Math.max(1, lineasNombre - lineasTitulo);
  const lineaCuenta = mostrarCuenta ? (
    <Text
      style={{ color, fontSize: fuente - 1, lineHeight: altoLinea, opacity: 0.85 }}
      numberOfLines={1}
      ellipsizeMode="tail"
    >
      {cuenta}
    </Text>
  ) : null;
  if (lineas < 2 || !hayDetalle) {
    return (
      <>
        <Text
          style={{ color, fontSize: fuente, fontWeight: '700', lineHeight: altoLinea }}
          numberOfLines={lineasNombre}
          ellipsizeMode="tail"
        >
          {lineas < 2 ? texto.unaLinea : texto.titulo}
        </Text>
        {lineaCuenta}
      </>
    );
  }
  return (
    <>
      <Text
        style={{ color, fontSize: fuente, fontWeight: '700', lineHeight: altoLinea }}
        numberOfLines={lineasTitulo}
        ellipsizeMode="tail"
      >
        {texto.titulo}
      </Text>
      <Text
        style={{ color, fontSize: fuente - 1, lineHeight: altoLinea, opacity: 0.85 }}
        numberOfLines={lineasDetalle}
        ellipsizeMode="tail"
      >
        {texto.detalle}
      </Text>
      {lineaCuenta}
    </>
  );
}

export function HorarioScreen() {
  const { materias, config, actualizarConfig } = useStore();
  const { bottom: bottomInset } = useSafeAreaInsets();
  // En pantallas dentro de un tab navigator, bottomInset puede ser 0 porque el
  // navigator ya consumió el inset. Los modales se renderizan sobre la pantalla
  // completa, así que necesitamos un mínimo seguro para la barra de navegación Android.
  const safeBottomModal = Math.max(bottomInset, Platform.OS === 'android' ? 24 : 0);
  const BLOCK_FONT   = config.horarioFontSize ?? (Platform.OS === 'web' ? 12 : 8);
  const BLOCK_LINE_H = BLOCK_FONT + 4;
  const { showAlert } = useAlert();
  const { getLabel } = useEstadoEstilo();
  const tema = useTemaPantalla('horario');
  const { width, height } = useWindowDimensions();
  const isFocused = useIsFocused();
  const navigation = useNavigation<any>();
  const [weekOffset, setWeekOffset] = useState(0);
  // 2.0.5: vista Semana | Mes
  const [vista, setVista] = useState<'semana' | 'mes'>('semana');
  const [mesIso, setMesIso] = useState(() => isoDate(new Date()).slice(0, 8) + '01');
  const [diaSel, setDiaSel] = useState(() => isoDate(new Date()));
  const [mostrarPeriodos, setMostrarPeriodos] = useState(true);
  const [formatoExport, setFormatoExport] = useState<'json' | 'ics'>('json');
  const [icsIncluirEvaluaciones, setIcsIncluirEvaluaciones] = useState(true);
  const [tickHoraActual, setTickHoraActual] = useState(0);
  const [modalExport, setModalExport] = useState(false);
  const [modalImport, setModalImport] = useState(false);
  const [modalDatos, setModalDatos] = useState(false);
  const [modalFiltro, setModalFiltro] = useState(false);
  /** Los siete días de la semana que se comparte como imagen; null = cerrado. */
  const [semanaImagen, setSemanaImagen] = useState<string[] | null>(null);
  const [seleccionadas, setSeleccionadas] = useState<Set<string>>(new Set());

  type ModoImportHorario = 'menu' | 'texto' | 'csv' | 'json' | 'ics';
  const [modoImportHorario, setModoImportHorario] = useState<ModoImportHorario>('menu');
  const [importMateriasSelec, setImportMateriasSelec] = useState<Set<string>>(new Set());
  const [importMateriaConfirmada, setImportMateriaConfirmada] = useState(false);
  const [importTexto, setImportTexto] = useState('');
  const [importFilas, setImportFilas] = useState<FilaParseada[]>([]);
  const [importEventosICS, setImportEventosICS] = useState<ReturnType<typeof leerICS>['eventos']>([]);
  const [importSemanasICS, setImportSemanasICS] = useState('16');
  const [importAcordeon, setImportAcordeon] = useState(false);

  const scrollAnim = React.useRef(new Animated.Value(0)).current;
  const [contentHeight, setContentHeight] = useState(0);

  const timeColRef     = React.useRef<ScrollView>(null);
  const headerHRef     = React.useRef<ScrollView>(null);
  const gridHRef       = React.useRef<ScrollView>(null);
  const vScrollOffRef  = React.useRef(0);
  const hScrollOffRef  = React.useRef(0);
  const outerViewRef   = React.useRef<View>(null);
  const outerOriginRef = React.useRef({ x: 0, y: 0 });

  // --- Estado de modo edición (bloques) ---
  const [cardEnEdicion, setCardEnEdicion] = useState<string | null>(null);
  const [draftBloque, setDraftBloque]     = useState<BloqueHorario | null>(null);
  const [ghostPos, setGhostPos]           = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const cardRefs         = React.useRef<Map<string, View>>(new Map());
  const ghostOriginRef   = React.useRef<{ x: number; y: number } | null>(null);

  // --- Modal edición rápida (doble tap) ---
  const [modalEdicionRapida, setModalEdicionRapida] = useState<{
    bloqueId: string;
    tipo: 'regular' | 'eval';
    materiaId?: string;
  } | null>(null);
  const [modalFechaStr, setModalFechaStr] = useState('');
  // Selector de hora D en la edición rápida (se carga al abrir, ver efecto más abajo)
  const [modalHora, setModalHora] = useState<{ inicio: number; fin: number | null } | null>(null);
  const [modalSalonStr, setModalSalonStr] = useState('');
  const [modalTab, setModalTab] = useState<'descripcion' | 'edicion' | 'nota'>('edicion');
  const [modalTipoBloque, setModalTipoBloque] = useState<TipoBloque>('teorica');
  const [modalDescStr, setModalDescStr] = useState('');
  const [modalTipoNota, setModalTipoNota] = useState<TipoNota>('numero');
  const [modalNotaStr, setModalNotaStr] = useState('');
  const maxNumeroRef = React.useRef<number | null>(null);
  const [modalNotaMaxStr, setModalNotaMaxStr] = useState('10');
  const [salonOverride, setSalonOverride] = useState<{ id: string; salon?: string } | null>(null);
  const modalAbiertaRef = React.useRef(false);
  React.useEffect(() => { modalAbiertaRef.current = modalEdicionRapida !== null; }, [modalEdicionRapida]);

  const buscarEvaluacion = (materia: Materia | undefined, id: string) => {
    if (!materia) return null;
    for (const ev of materia.evaluaciones) {
      if (ev.tipo === 'simple' && ev.id === id) {
        return { nombre: ev.nombre, nota: ev.nota, notaMaxima: ev.notaMaxima, tipoNota: ev.tipoNota, peso: ev.pesoEnMateria };
      }
      if (ev.tipo === 'grupo') {
        const sub = ev.subEvaluaciones.find(s => s.id === id);
        if (sub) {
          return { nombre: sub.nombre || ev.nombre, nota: sub.nota, notaMaxima: sub.notaMaxima, tipoNota: sub.tipoNota, peso: pesoSubEvaluacion(ev, sub) };
        }
      }
    }
    return null;
  };

  React.useEffect(() => {
    if (!modalEdicionRapida) return;
    const { materias: mats } = useStore.getState();
    setModalTab('edicion');
    if (modalEdicionRapida.tipo === 'regular') {
      const bloque = mats.flatMap(m => m.bloques ?? []).find(b => b.id === modalEdicionRapida.bloqueId);
      setModalTipoBloque(bloque?.tipo ?? 'teorica');
      setModalDescStr(bloque?.descripcion ?? '');
    } else {
      const materia = mats.find(m => m.id === modalEdicionRapida.materiaId);
      const ev = buscarEvaluacion(materia, modalEdicionRapida.bloqueId);
      setModalTipoNota(ev?.tipoNota ?? 'numero');
      setModalNotaStr(ev?.nota !== null && ev?.nota !== undefined ? formatearDecimal(ev.nota, 4) : '');
      setModalNotaMaxStr(formatearDecimal(ev?.notaMaxima ?? config.notaMaxima, 4));
    }
  }, [modalEdicionRapida?.bloqueId]);
  // --- Modal crear bloque (doble tap en espacio vacío) ---
  const [modalCrearBloque, setModalCrearBloque] = useState<{
    fecha: string; horaInicio: number; horaFin: number | null;
  } | null>(null);
  const [cmbMateriaId, setCmbMateriaId] = useState('');
  const [cmbTipoBloque, setCmbTipoBloque] = useState<'horario' | 'evaluacion' | null>(null);
  const [cmbSubTipo, setCmbSubTipo] = useState<TipoBloque>('teorica');
  const [cmbSalon, setCmbSalon] = useState('');
  const [cmbDescripcion, setCmbDescripcion] = useState('');
  const [cmbEsGrupal, setCmbEsGrupal] = useState<boolean | null>(null);
  const [cmbNombreEval, setCmbNombreEval] = useState('');
  const [cmbPesoEval, setCmbPesoEval] = useState('');
  const [cmbGrupoId, setCmbGrupoId] = useState<string | null>(null);
  const [cmbNombreGrupo, setCmbNombreGrupo] = useState('');
  const [cmbPesoGrupo, setCmbPesoGrupo] = useState('');
  const [cmbError, setCmbError] = useState<string | null>(null);
  const [cmbNombrePrimeraSubEval, setCmbNombrePrimeraSubEval] = useState('');
  const [cmbPaso, setCmbPaso] = useState(1);
  const lastTapRef = React.useRef<{ fecha: string; t: number } | null>(null);
  const zonasVaciasRef = React.useRef(new Map<string, View>());
  const modalCrearAbiertaRef = React.useRef(false);
  React.useEffect(() => { modalCrearAbiertaRef.current = modalCrearBloque !== null; }, [modalCrearBloque]);
  // --- Estado de drag para evaluaciones ---
  const [evalEnDrag, setEvalEnDrag] = useState<string | null>(null);
  const evalDragDataRef = React.useRef<{
    fondoColor: string; textoColor: string; labelBloque: string; height: number;
    horaI: number; duracion: number; tieneHoraFin: boolean; fecha: string;
    salon?: string; materiaId?: string;
  } | null>(null);
  // Ref a la función persistirEval del render actual (para usarla en el useEffect de web)
  const persistirEvalRef = React.useRef<((fecha: string, hora: number, horaFin: number | undefined) => void) | null>(null);
  // Draft para resize de evaluaciones (live feedback durante el arrastre)
  const [draftEval, setDraftEval] = useState<{ id: string; horaI: number; horaF: number } | null>(null);
  const draftEvalRef = React.useRef<{ id: string; horaI: number; horaF: number } | null>(null);
  const resizeStartRef   = React.useRef<{ horaInicio: number; horaFin: number } | null>(null);
  const webDragStartRef  = React.useRef<{ x: number; y: number } | null>(null);
  const webDragModeRef   = React.useRef<'resize-top' | 'drag' | 'resize-bottom' | null>(null);
  const draftBloqueRef          = React.useRef<BloqueHorario | null>(null);
  const gridAreaRef             = React.useRef<View>(null);
  const gridAreaTopRef          = React.useRef(0);
  const [gridW, setGridW]       = useState(width - TIME_COL_W);
  const [headerAvailW, setHeaderAvailW] = useState(width - TIME_COL_W);
  // Refs para evitar stale closures en callbacks de gesture handlers (RNGH no re-adjunta handlers en cada render)
  const fechasSemanaDisplayRef  = React.useRef<string[]>([]);
  const dayColWidthsRef         = React.useRef<number[]>([]);
  const horaInicioRef           = React.useRef(HORA_DEF_INICIO);
  const horaFinRef              = React.useRef(HORA_DEF_FIN);

  React.useEffect(() => { draftBloqueRef.current = draftBloque; }, [draftBloque]);
  React.useEffect(() => { draftEvalRef.current = draftEval; }, [draftEval]);

  // Punto 100: Enter guarda y Esc cancela la edición rápida (escritorio)
  const guardarEdicionRapidaRef = React.useRef<(() => void) | null>(null);
  React.useEffect(() => {
    if (Platform.OS !== 'web' || modalEdicionRapida === null) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setModalEdicionRapida(null);
        return;
      }
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
      // En un campo de varias líneas (descripción) Enter sigue siendo salto de línea
      const activo = document.activeElement as HTMLElement | null;
      if (activo?.tagName?.toLowerCase() === 'textarea') return;
      e.preventDefault();
      guardarEdicionRapidaRef.current?.();
    };
    document.addEventListener('keydown', handleKeyDown, true);
    return () => document.removeEventListener('keydown', handleKeyDown, true);
  }, [modalEdicionRapida]);

  // Escape para salir del modo edición en escritorio
  React.useEffect(() => {
    if (Platform.OS !== 'web') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && (cardEnEdicion !== null || evalEnDrag !== null)) {
        setCardEnEdicion(null);
        setDraftBloque(null);
        setEvalEnDrag(null);
        setDraftEval(null);
        setGhostPos(null);
        ghostOriginRef.current   = null;
        evalDragDataRef.current  = null;
        persistirEvalRef.current = null;
        webDragModeRef.current = null;
        webDragStartRef.current = null;
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [cardEnEdicion, evalEnDrag]);

  // "Atrás" del teléfono: termina de editar el bloque, igual que tocar afuera
  useAtras(cardEnEdicion !== null || evalEnDrag !== null, () => {
    setCardEnEdicion(null);
    setDraftBloque(null);
    setEvalEnDrag(null);
    setGhostPos(null);
    ghostOriginRef.current   = null;
    evalDragDataRef.current  = null;
    persistirEvalRef.current = null;
  });

  const irAHoyMesRef = React.useRef<(() => void) | null>(null);
  // ← → / A D para navegar entre semanas y Espacio para ir a hoy (escritorio, punto 86)
  React.useEffect(() => {
    if (Platform.OS !== 'web' || !isFocused) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (cardEnEdicion !== null) return; // no interferir con edición de bloques
      // Con una ventana abierta los atajos no aplican
      if (modalAbiertaRef.current || modalCrearAbiertaRef.current || hayVentanaAbierta()) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const activo = document.activeElement as HTMLElement | null;
      const tag = activo?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || activo?.isContentEditable) return;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        if (vista === 'mes') setMesIso(m => sumarMeses(m, -1)); else setWeekOffset(w => w - 1);
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        if (vista === 'mes') setMesIso(m => sumarMeses(m, 1)); else setWeekOffset(w => w + 1);
      } else if (e.key === ' ' && !focoEnBoton()) {
        e.preventDefault();
        if (vista === 'mes') irAHoyMesRef.current?.(); else setWeekOffset(0);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isFocused, cardEnEdicion, vista]);

  React.useEffect(() => {
    if (!config.horarioMostrarLineaHoraActual) return;
    const id = setInterval(() => setTickHoraActual(t => t + 1), 60000);
    return () => clearInterval(id);
  }, [config.horarioMostrarLineaHoraActual]);
  React.useEffect(() => {
    if (Platform.OS !== 'web') return;
    if (cardEnEdicion === null) return;

    const blockEl = cardRefs.current.get(cardEnEdicion) as unknown as HTMLElement | null;
    if (!blockEl) return;


    const handleBlockPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();

      const rect = blockEl.getBoundingClientRect();
      const relY = e.clientY - rect.top;
      const draft = draftBloqueRef.current;
      if (!draft) return;

      // Recalcular outerOriginRef sincrónicamente (puede haber scroll desde el último onLayout)
      const outerEl = outerViewRef.current as unknown as HTMLElement | null;
      if (outerEl) {
        const outerRect = outerEl.getBoundingClientRect();
        outerOriginRef.current = { x: outerRect.left, y: outerRect.top };
      }

      // Actualizar refs de geometría del bloque (sincrónico via getBoundingClientRect)
      ghostOriginRef.current = { x: rect.left, y: rect.top };
      const blockTopInGrid = (draft.horaInicio - horaInicioRef.current) * PX_POR_MIN;
      gridAreaTopRef.current = rect.top - blockTopInGrid + vScrollOffRef.current;

      webDragStartRef.current = { x: e.clientX, y: e.clientY };

      if (relY < altoAsa(rect.height, 'arriba')) {
        resizeStartRef.current = { horaInicio: draft.horaInicio, horaFin: draft.horaFin };
        webDragModeRef.current = 'resize-top';
      } else if (relY > rect.height - altoAsa(rect.height, 'abajo')) {
        resizeStartRef.current = { horaInicio: draft.horaInicio, horaFin: draft.horaFin };
        webDragModeRef.current = 'resize-bottom';
      } else {
        webDragModeRef.current = 'drag';
        setGhostPos({
          x: rect.left - outerOriginRef.current.x,
          y: rect.top  - outerOriginRef.current.y,
          w: rect.width,
          h: rect.height,
        });
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      const mode = webDragModeRef.current;
      if (!mode || !webDragStartRef.current) return;
      e.preventDefault();

      if (mode === 'resize-top') {
        if (!resizeStartRef.current) return;
        const deltaMin = (e.clientY - webDragStartRef.current.y) / PX_POR_MIN;
        const nuevoInicio = ajustarAPaso(resizeStartRef.current.horaInicio + deltaMin);
        const maxInicio   = resizeStartRef.current.horaFin - DURACION_MIN_BLOQUE;
        setDraftBloque(d => d ? {
          ...d, horaInicio: Math.max(horaInicioRef.current, Math.min(nuevoInicio, maxInicio)),
        } : d);
      } else if (mode === 'resize-bottom') {
        if (!resizeStartRef.current) return;
        const deltaMin = (e.clientY - webDragStartRef.current.y) / PX_POR_MIN;
        const nuevaFin = ajustarAPaso(resizeStartRef.current.horaFin + deltaMin);
        const minFin   = resizeStartRef.current.horaInicio + DURACION_MIN_BLOQUE;
        setDraftBloque(d => d ? {
          ...d, horaFin: Math.min(horaFinRef.current, Math.max(nuevaFin, minFin)),
        } : d);
      } else {
        // drag — mover el ghost
        const start = webDragStartRef.current;
        const origin = ghostOriginRef.current;
        if (!origin) return;
        const dx = e.clientX - start.x;
        const dy = e.clientY - start.y;
        setGhostPos(prev => prev ? {
          x: origin.x - outerOriginRef.current.x + dx,
          y: origin.y - outerOriginRef.current.y + dy,
          w: prev.w, h: prev.h,
        } : prev);
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      const mode = webDragModeRef.current;
      const dragStart = webDragStartRef.current;
      const origin = ghostOriginRef.current;
      webDragModeRef.current = null;
      webDragStartRef.current = null;

      if (mode === 'drag') {
        if (origin && dragStart) {
          const dy = e.clientY - dragStart.y;
          const ghostTopY = origin.y + dy;
          const draft = draftBloqueRef.current;
          if (draft) {
            const duracion = draft.horaFin - draft.horaInicio;
            const { fecha: destFecha, horaInicio: nuevoInicio } = calcularDestino(e.clientX, ghostTopY, duracion);
            const bloqueActualizado: BloqueHorario = {
              ...draft, fecha: destFecha,
              horaInicio: nuevoInicio, horaFin: nuevoInicio + duracion,
            };
            persistirBloque(bloqueActualizado);
            setDraftBloque(bloqueActualizado);
          }
        }
        setGhostPos(null);
        setCardEnEdicion(null);
      } else if (mode === 'resize-top' || mode === 'resize-bottom') {
        if (draftBloqueRef.current) persistirBloque(draftBloqueRef.current);
      }
    };

    // Clic fuera del bloque → salir del modo edición (no aplica cuando el modal está abierto)
    const handleOutsidePointerDown = (e: PointerEvent) => {
      if (modalAbiertaRef.current) return;
      if (!blockEl.contains(e.target as Node)) {
        webDragModeRef.current = null;
        webDragStartRef.current = null;
        setCardEnEdicion(null);
        setDraftBloque(null);
        setGhostPos(null);
      }
    };

    blockEl.addEventListener('pointerdown', handleBlockPointerDown);
    document.addEventListener('pointermove', handlePointerMove, { passive: false });
    document.addEventListener('pointerup', handlePointerUp);
    document.addEventListener('pointerdown', handleOutsidePointerDown, { capture: true });

    return () => {
      blockEl.removeEventListener('pointerdown', handleBlockPointerDown);
      document.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('pointerup', handlePointerUp);
      document.removeEventListener('pointerdown', handleOutsidePointerDown, { capture: true });
    };
  }, [cardEnEdicion]);

  // Web: drag y resize de evaluaciones — mismo patrón que bloques
  React.useEffect(() => {
    if (Platform.OS !== 'web') return;
    if (evalEnDrag === null) return;

    const evalEl = cardRefs.current.get(evalEnDrag) as unknown as HTMLElement | null;
    if (!evalEl) return;


    const handleEvalPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();

      const rect = evalEl.getBoundingClientRect();
      const relY = e.clientY - rect.top;

      // Recalibrar outerOriginRef y gridAreaTopRef sincrónicamente
      const outerEl = outerViewRef.current as unknown as HTMLElement | null;
      if (outerEl) {
        const outerRect = outerEl.getBoundingClientRect();
        outerOriginRef.current = { x: outerRect.left, y: outerRect.top };
      }
      ghostOriginRef.current = { x: rect.left, y: rect.top };
      const horaI = evalDragDataRef.current?.horaI ?? 0;
      const blockTopInGrid = (horaI - horaInicioRef.current) * PX_POR_MIN;
      gridAreaTopRef.current = rect.top - blockTopInGrid + vScrollOffRef.current;

      webDragStartRef.current = { x: e.clientX, y: e.clientY };

      if (relY < altoAsa(rect.height, 'arriba')) {
        const data = evalDragDataRef.current;
        if (data) resizeStartRef.current = { horaInicio: data.horaI, horaFin: data.horaI + data.duracion };
        webDragModeRef.current = 'resize-top';
      } else if (relY > rect.height - altoAsa(rect.height, 'abajo')) {
        const data = evalDragDataRef.current;
        if (data) resizeStartRef.current = { horaInicio: data.horaI, horaFin: data.horaI + data.duracion };
        webDragModeRef.current = 'resize-bottom';
      } else {
        webDragModeRef.current = 'drag';
        setGhostPos({
          x: rect.left - outerOriginRef.current.x,
          y: rect.top  - outerOriginRef.current.y,
          w: rect.width,
          h: rect.height,
        });
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      const mode = webDragModeRef.current;
      if (!mode || !webDragStartRef.current) return;
      e.preventDefault();

      if (mode === 'resize-top') {
        if (!resizeStartRef.current) return;
        const deltaMin = (e.clientY - webDragStartRef.current.y) / PX_POR_MIN;
        const nuevoInicio = ajustarAPaso(resizeStartRef.current.horaInicio + deltaMin);
        const maxInicio   = resizeStartRef.current.horaFin - DURACION_MIN_BLOQUE;
        const clampedInicio = Math.max(horaInicioRef.current, Math.min(nuevoInicio, maxInicio));
        setDraftEval({ id: evalEnDrag, horaI: clampedInicio, horaF: resizeStartRef.current.horaFin });
      } else if (mode === 'resize-bottom') {
        if (!resizeStartRef.current) return;
        const deltaMin = (e.clientY - webDragStartRef.current.y) / PX_POR_MIN;
        const nuevaFin = ajustarAPaso(resizeStartRef.current.horaFin + deltaMin);
        const minFin   = resizeStartRef.current.horaInicio + DURACION_MIN_BLOQUE;
        const clampedFin = Math.min(horaFinRef.current, Math.max(nuevaFin, minFin));
        setDraftEval({ id: evalEnDrag, horaI: resizeStartRef.current.horaInicio, horaF: clampedFin });
      } else {
        // drag
        const start  = webDragStartRef.current;
        const origin = ghostOriginRef.current;
        if (!origin) return;
        const dx = e.clientX - start.x;
        const dy = e.clientY - start.y;
        setGhostPos(prev => prev ? {
          x: origin.x - outerOriginRef.current.x + dx,
          y: origin.y - outerOriginRef.current.y + dy,
          w: prev.w, h: prev.h,
        } : prev);
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      const mode      = webDragModeRef.current;
      const dragStart = webDragStartRef.current;
      const origin    = ghostOriginRef.current;
      webDragModeRef.current  = null;
      webDragStartRef.current = null;

      if (mode === 'drag' && origin && dragStart) {
        const dy = e.clientY - dragStart.y;
        const ghostTopY = origin.y + dy;
        const data = evalDragDataRef.current;
        const { fecha: destFecha, horaInicio: nuevoInicio } =
          calcularDestino(e.clientX, ghostTopY, data?.tieneHoraFin ? data.duracion : 0);
        if (data && persistirEvalRef.current) {
          const nuevaHoraFin = data.tieneHoraFin ? nuevoInicio + data.duracion : undefined;
          persistirEvalRef.current(destFecha, nuevoInicio, nuevaHoraFin);
        }
      } else if ((mode === 'resize-top' || mode === 'resize-bottom') && persistirEvalRef.current) {
        const draft = draftEvalRef.current;
        const data  = evalDragDataRef.current;
        if (draft && data?.fecha) {
          persistirEvalRef.current(data.fecha, draft.horaI, draft.horaF);
        }
        setDraftEval(null);
        resizeStartRef.current = null;
      }
      setGhostPos(null);
      setEvalEnDrag(null);
      ghostOriginRef.current  = null;
      evalDragDataRef.current = null;
      persistirEvalRef.current = null;
    };

    const handleOutsidePointerDown = (e: PointerEvent) => {
      if (!evalEl.contains(e.target as Node)) {
        webDragModeRef.current  = null;
        webDragStartRef.current = null;
        setEvalEnDrag(null);
        setDraftEval(null);
        setGhostPos(null);
        ghostOriginRef.current  = null;
        evalDragDataRef.current = null;
        persistirEvalRef.current = null;
        resizeStartRef.current  = null;
      }
    };

    evalEl.addEventListener('pointerdown', handleEvalPointerDown);
    document.addEventListener('pointermove', handlePointerMove, { passive: false });
    document.addEventListener('pointerup', handlePointerUp);
    document.addEventListener('pointerdown', handleOutsidePointerDown, { capture: true });

    return () => {
      evalEl.removeEventListener('pointerdown', handleEvalPointerDown);
      document.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('pointerup', handlePointerUp);
      document.removeEventListener('pointerdown', handleOutsidePointerDown, { capture: true });
    };
  }, [evalEnDrag]);

  const sinMateriasAviso = (): boolean => {
    if (materias.length > 0) return false;
    showAviso('Todavía no tenés materias', 'Agregá una en Carrera y volvé.');
    return true;
  };

  const cerrarModal = () => {
    setModalExport(false);
    setSeleccionadas(new Set());
  };

  const toggleMateria = (id: string) => {
    setSeleccionadas(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const toggleTodas = () => {
    if (seleccionadas.size === materias.length) {
      setSeleccionadas(new Set());
    } else {
      setSeleccionadas(new Set(materias.map(m => m.id)));
    }
  };

  const exportarSeleccionadas = async () => {
    try {
      const elegidas = materias.filter(m => seleccionadas.has(m.id));
      if (elegidas.length === 0) return;
      if (formatoExport === 'ics') {
        await compartirArchivo('horarios.ics', generarICS(elegidas, { incluirEvaluaciones: icsIncluirEvaluaciones, nombresTipo: nombresTipoDe(config), perfil: useStore.getState().perfilActivoId }), 'text/calendar');
      } else {
        await compartirArchivo('horarios.json', exportarJSONMultiMateria(elegidas), 'application/json');
      }
      cerrarModal();
    } catch (e: any) {
      showAlert('Error al exportar', e.message);
    }
  };

  const copiarSeleccionadas = async () => {
    try {
      const elegidas = materias.filter(m => seleccionadas.has(m.id));
      if (elegidas.length === 0) return;
      if (formatoExport === 'ics') {
        await copiarConAviso(generarICS(elegidas, { incluirEvaluaciones: icsIncluirEvaluaciones, nombresTipo: nombresTipoDe(config), perfil: useStore.getState().perfilActivoId }), 'El calendario (.ics) fue copiado al portapapeles.');
      } else {
        await copiarConAviso(exportarJSONMultiMateria(elegidas), 'El JSON de horarios fue copiado al portapapeles.');
      }
    } catch (e: any) {
      showAlert('Error al copiar', e.message);
    }
  };

  const resetImport = () => {
    setModoImportHorario('menu');
    setImportMateriasSelec(new Set());
    setImportMateriaConfirmada(false);
    setImportTexto('');
    setImportFilas([]);
    setImportEventosICS([]);
    setImportSemanasICS('16');
    setImportAcordeon(false);
  };

  const aplicarBloquesAMaterias = (bloques: BloqueHorario[], materiaIds: string[]): number => {
    const { guardarMateria } = useStore.getState();
    let totalNuevos = 0;
    materiaIds.forEach(id => {
      const materia = useStore.getState().materias.find(m => m.id === id);
      if (!materia) return;
      const conNuevos = sumarBloques(materia, bloques);
      if (conNuevos !== materia) {
        guardarMateria(conNuevos);
        totalNuevos += conNuevos.bloques!.length - (materia.bloques ?? []).length;
      }
    });
    return totalNuevos;
  };

  /** Nombres de las que no están en curso: sus clases se guardan, pero la semana no las muestra. */
  const sinCursarDe = (ids: string[]): string[] => {
    const { materias: actuales, config: ahora } = useStore.getState();
    return actuales.filter(m => ids.includes(m.id) && calcularEstadoFinal(m, ahora) !== 'cursando').map(m => m.nombre);
  };

  const avisarImportados = (total: number, conError: number, materiaIds: string[]) => {
    const sinCursar = sinCursarDe(materiaIds);
    const { titulo, texto } = textoImportados(total, conError, sinCursar, getLabel('cursando'));
    if (conError > 0 || (total > 0 && sinCursar.length > 0)) showAlert(titulo, texto);
    else showAviso(titulo, texto);
  };

  const materiasEnCurso = materias.filter(m => calcularEstadoFinal(m, config) === 'cursando');

  const todosLosBloques = materiasEnCurso
    .flatMap(m => (m.bloques ?? []).map(b => ({ ...b, materia: m })));

  // Tipos de bloque que realmente existen en las materias cursando (para el modal de filtro)
  const tiposPresentes = (['teorica', 'practica', 'parcial', 'otro'] as const)
    // Uno oculto se lista aunque ya no haya clases de ese tipo: si no, no habría cómo volver a mostrarlo.
    .filter(tipo => todosLosBloques.some(b => b.tipo === tipo) || (config.horarioFiltroOcultos ?? []).includes(tipo));

  const labelDeTipo = (tipo: TipoBloque): string => {
    switch (tipo) {
      case 'teorica':  return config.labelTeorica  || 'Teórica';
      case 'practica': return config.labelPractica || 'Práctica';
      case 'parcial':  return config.labelParcial  || 'Parcial';
      case 'otro':     return config.labelOtro     || 'Otro';
    }
  };

  const filtroActivo =
    (config.horarioFiltroOcultos ?? []).length > 0 ||
    config.horarioFiltroOcultarEvaluaciones;

  // Evaluaciones con fecha de todas las materias: un examen puede ser de una que ya no se cursa (igual que en Mes)
  type MateriaRef = typeof todosLosBloques[0]['materia'];
  type EvalSimpleConMateria = EvaluacionSimple & { materia: MateriaRef; esGrupal?: false; grupoNombre?: undefined };
  type EvalGrupalConMateria = SubEvaluacion & { materia: MateriaRef; esGrupal: true; grupoNombre: string; grupoId: string };
  type EvalConMateria = EvalSimpleConMateria | EvalGrupalConMateria;

  const evaluacionesConFecha: EvalConMateria[] = config.horarioMostrarEvaluaciones
    ? materias.flatMap(m => {
        const simples: EvalConMateria[] = m.evaluaciones
          .filter((ev): ev is EvaluacionSimple =>
            ev.tipo === 'simple' && !!ev.fecha
          )
          .map(ev => ({ ...ev, materia: m, esGrupal: false as const }));

        const grupales: EvalConMateria[] = m.evaluaciones
          .filter((ev): ev is GrupoEvaluacion => ev.tipo === 'grupo')
          .flatMap(grupo =>
            grupo.subEvaluaciones
              .filter(sub => !!sub.fecha)
              .map(sub => ({
                ...sub,
                materia: m,
                esGrupal: true as const,
                grupoNombre: grupo.nombre,
                grupoId: grupo.id,
              }))
          );

        return [...simples, ...grupales];
      })
    : [];
  const todasLasEvaluaciones = evaluacionesConFecha.filter(ev => ev.hora !== undefined && ev.hora !== null);
  // Sin hora no tienen lugar en la grilla: van debajo de la fecha.
  const evaluacionesSinHora = config.horarioFiltroOcultarEvaluaciones
    ? [] : evaluacionesConFecha.filter(ev => ev.hora === undefined || ev.hora === null);

  const semanaBase   = startOfWeek(new Date(), config.horarioPrimerDia as 'lunes' | 'domingo');
  const semanaInicio = addDays(semanaBase, weekOffset * 7);
  const fechasSemana = Array.from({ length: 7 }, (_, i) => isoDate(addDays(semanaInicio, i)));
  const hoyIso       = isoDate(new Date());

  const fechasSemanaDisplay = fechasSemana;

  const bloquesEstaSemana = React.useMemo(
    () => todosLosBloques.filter(b =>
      b.fecha >= fechasSemana[0] && b.fecha <= fechasSemana[6] &&
      !(config.horarioFiltroOcultos ?? []).includes(b.tipo)
    ),
    [todosLosBloques.map(b => `${b.id}:${b.fecha}:${b.horaInicio}:${b.horaFin}:${b.tipo}:${b.salon ?? ''}:${b.descripcion ?? ''}:${b.materia.colorBase ?? b.materia.numero}:${b.materia.nombre}`).join('|'), fechasSemana[0], fechasSemana[6], (config.horarioFiltroOcultos ?? []).join(',')]
  );

  const evaluacionesEstaSemana = React.useMemo(
    () => config.horarioFiltroOcultarEvaluaciones
      ? []
      : todasLasEvaluaciones.filter(ev => ev.fecha! >= fechasSemana[0] && ev.fecha! <= fechasSemana[6]),
    [todasLasEvaluaciones.map(ev => `${ev.id}:${ev.fecha}:${ev.hora}:${ev.horaFin}:${ev.salon ?? ''}:${ev.nombre}:${ev.grupoNombre ?? ''}:${!!ev.ocultarCuentaRegresiva}:${ev.materia.numero}:${ev.materia.nombre}`).join('|'), fechasSemana[0], fechasSemana[6], config.horarioFiltroOcultarEvaluaciones]
  );

  const MARGEN_RANGO_MIN = 2 * 60;
  const tiemposEstaSemana = [
    ...bloquesEstaSemana.flatMap(b => [b.horaInicio, b.horaFin]),
    ...evaluacionesEstaSemana.flatMap(ev => [ev.hora!, ev.horaFin ?? ev.hora! + 60]),
  ];
  const horaInicio = tiemposEstaSemana.length > 0
    ? Math.max(0, Math.floor((Math.min(...tiemposEstaSemana) - MARGEN_RANGO_MIN) / 60) * 60)
    : HORA_DEF_INICIO;
  const horaFin = tiemposEstaSemana.length > 0
    ? Math.min(24 * 60, Math.ceil((Math.max(...tiemposEstaSemana) + MARGEN_RANGO_MIN) / 60) * 60)
    : HORA_DEF_FIN;

  const totalMins    = horaFin - horaInicio;
  const TOTAL_HEIGHT = totalMins * PX_POR_MIN;
  const horas        = Array.from({ length: totalMins / 60 }, (_, i) => horaInicio / 60 + i);
  const BASE_DAY_COL_W = gridW / 7;

  // Limpiar salonOverride cuando bloquesEstaSemana o evaluacionesEstaSemana ya reflejan el nuevo valor de Zustand
  React.useEffect(() => {
    if (!salonOverride) return;
    const bloque = bloquesEstaSemana.find(b => b.id === salonOverride.id);
    const eval_ = evaluacionesEstaSemana.find(ev => ev.id === salonOverride.id);
    const item = bloque ?? eval_;
    if (item && item.salon === salonOverride.salon) {
      setSalonOverride(null);
    }
  }, [bloquesEstaSemana, evaluacionesEstaSemana, salonOverride]);

  const datosContextMenuRef = React.useRef({ bloques: bloquesEstaSemana, evals: evaluacionesEstaSemana });
  datosContextMenuRef.current = { bloques: bloquesEstaSemana, evals: evaluacionesEstaSemana };

  React.useEffect(() => {
    if (Platform.OS !== 'web' || !isFocused) return;

    const abrirEdicionRapida = (fechaIso: string, salon: string | undefined) => {
      const [, mesStr, diaStr] = fechaIso.split('-');
      setModalFechaStr(`${diaStr.replace(/^0/, '')}/${mesStr.replace(/^0/, '')}`);
      setModalSalonStr(salon ?? '');
    };

    const handleContextMenu = (e: MouseEvent) => {
      if (modalAbiertaRef.current || modalCrearAbiertaRef.current) return;
      const target = e.target as Node | null;
      if (!target) return;

      for (const [id, el] of cardRefs.current.entries()) {
        const node = el as unknown as HTMLElement | null;
        if (!node?.contains(target)) continue;

        const { bloques, evals } = datosContextMenuRef.current;
        const bloque = bloques.find(b => b.id === id);
        if (bloque) {
          e.preventDefault();
          const actual = draftBloqueRef.current?.id === id ? draftBloqueRef.current : bloque;
          setModalEdicionRapida({ bloqueId: id, tipo: 'regular' });
          abrirEdicionRapida(actual.fecha, actual.salon);
          return;
        }
        const ev = evals.find(x => x.id === id);
        if (ev?.fecha) {
          e.preventDefault();
          setModalEdicionRapida({ bloqueId: id, tipo: 'eval', materiaId: ev.materia.id });
          abrirEdicionRapida(ev.fecha, ev.salon);
        }
        return;
      }

      for (const [fecha, el] of zonasVaciasRef.current.entries()) {
        const node = el as unknown as HTMLElement | null;
        if (!node?.contains(target)) continue;
        e.preventDefault();
        const offsetY = e.clientY - node.getBoundingClientRect().top;
        const hI = horaInicioRef.current;
        const hF = horaFinRef.current;
        const hiSnapped = Math.max(hI, Math.min(snap30(hI + offsetY / PX_POR_MIN), hF - 60));
        abrirCrearBloque(fecha, hiSnapped);
        return;
      }
    };

    document.addEventListener('contextmenu', handleContextMenu);
    return () => document.removeEventListener('contextmenu', handleContextMenu);
  }, [isFocused]);

  // Layout de superposición por día — incluye bloques Y evaluaciones para que compartan columna
  const layoutPorDia = React.useMemo(() => {
    const map = new Map<string, Map<string, LayoutBloque>>();
    for (const fecha of fechasSemanaDisplay) {
      const bloquesDia = bloquesEstaSemana.filter(b => b.fecha === fecha);
      const evalsDia   = evaluacionesEstaSemana.filter(ev => ev.fecha === fecha);
      const combined = [
        ...bloquesDia.map(b  => ({ id: b.id,  horaInicio: b.horaInicio, horaFin: b.horaFin })),
        ...evalsDia.map(ev   => ({ id: ev.id, horaInicio: ev.hora!, horaFin: ev.horaFin ?? ev.hora! + 60 })),
      ];
      map.set(fecha, calcularLayoutSuperposicion(combined));
    }
    return map;
  }, [bloquesEstaSemana, evaluacionesEstaSemana, fechasSemanaDisplay.join(',')]);

  const dayColWidths = React.useMemo(() =>
    fechasSemanaDisplay.map(fecha => {
      const layout = layoutPorDia.get(fecha) ?? new Map<string, LayoutBloque>();
      if (layout.size === 0) return BASE_DAY_COL_W;
      const maxCols = Math.max(...[...layout.values()].map(l => l.totalSubCols));
      return BASE_DAY_COL_W * maxCols;
    }),
    [layoutPorDia, BASE_DAY_COL_W]
  );

  const totalGridW = dayColWidths.reduce((a, b) => a + b, 0);

  // Mantener refs sincronizados para uso en callbacks de RNGH (evita stale closures)
  React.useEffect(() => { fechasSemanaDisplayRef.current = fechasSemanaDisplay; }, [fechasSemanaDisplay]);
  React.useEffect(() => { dayColWidthsRef.current = dayColWidths; }, [dayColWidths]);
  React.useEffect(() => { horaInicioRef.current = horaInicio; horaFinRef.current = horaFin; }, [horaInicio, horaFin]);

  // Resetear scroll horizontal al cambiar semana o al recalcular el ancho del grid.
  // gridW cambia después del primer layout (onLayout asíncrono), lo que puede causar que
  // el contenido quede desplazado si totalGridW supera el ancho visible por un instante.
  React.useEffect(() => {
    // En la semana actual, si hoy no entra en la pantalla, se arranca donde se vea.
    const x = desplazamientoHoy(dayColWidths, fechasSemanaDisplay.indexOf(hoyIso), gridW);
    gridHRef.current?.scrollTo({ x, animated: false });
    hScrollOffRef.current = x;
    headerHRef.current?.scrollTo({ x, animated: false });
    if (x === 0) return;
    // En el teléfono la grilla puede tardar en tomar el ancho de la semana nueva y recortar el pedido: se repite.
    const otraVez = setTimeout(() => gridHRef.current?.scrollTo({ x, animated: false }), 80);
    return () => clearTimeout(otraVez);
  }, [weekOffset, gridW]);

  const obtenerColorBloque = (materiaId: string, tipo: BloqueHorario['tipo']): { fondo: string; texto: string } => {
    const configurado = config.coloresHorario?.[materiaId]?.[tipo];
    if (configurado) return configurado;
    const mat = materias.find(m => m.id === materiaId);
    const fondo = COLORES_MATERIA_DEFAULT[Math.abs(Math.round(mat?.colorBase ?? mat?.numero ?? 0)) % COLORES_MATERIA_DEFAULT.length];
    return { fondo, texto: '#ffffff' };
  };
  const sigla = (tipo: BloqueHorario['tipo']): string => {
    if (config.mostrarNombreCompletoEnBloque) {
      switch (tipo) {
        case 'teorica':  return config.labelTeorica  || 'Teórica';
        case 'practica': return config.labelPractica || 'Práctica';
        case 'parcial':  return config.labelParcial  || 'Parcial';
        case 'otro':     return config.labelOtro     || 'Otro';
      }
    }
    switch (tipo) {
      case 'teorica':  return config.abrevTeorica  || 'T';
      case 'practica': return config.abrevPractica || 'P';
      case 'parcial':  return config.abrevParcial  || '★';
      case 'otro':     return config.abrevOtro     || 'O';
    }
  };

  const fondoPantalla = useFondoPantalla('horario');
  const hasImgBg = fondoPantalla?.tipo === 'imagen' && !!fondoPantalla.valor;
  const opacidadPct = useStore(s => s.config.temaPersonalizado?.opacidadSuperficie ?? 85);
  const surfaceBg = hasImgBg ? tema.superficie + hexOpacity(opacidadPct) : tema.superficie;
  const fondoStyle = fondoPantalla?.tipo === 'color' ? { backgroundColor: fondoPantalla.valor } : {};
  const isMovible = hasImgBg && !!fondoPantalla?.movible;
  const bgHeight = contentHeight + height;
  const bgTranslateY = React.useMemo(
    () => (isMovible ? Animated.multiply(scrollAnim, -1) : new Animated.Value(0)),
    [isMovible, scrollAnim],
  );

  function calcularDestino(ghostScreenX: number, ghostScreenY: number, duracion: number): { fecha: string; horaInicio: number } {
    // Usar refs para evitar stale closures (RNGH puede no re-adjuntar handlers en cada render)
    const fechas    = fechasSemanaDisplayRef.current;
    const colWidths = dayColWidthsRef.current;
    const hInicio   = horaInicioRef.current;
    const hFin      = horaFinRef.current;

    // relX: posición relativa al borde izquierdo del contenedor externo + scroll horizontal
    // acum arranca en TIME_COL_W para saltear la columna de etiquetas de hora
    const relX = ghostScreenX - outerOriginRef.current.x + hScrollOffRef.current;
    const relY = ghostScreenY - gridAreaTopRef.current + vScrollOffRef.current;

    let acum   = TIME_COL_W;
    let diaIdx = 0;
    for (let i = 0; i < fechas.length; i++) {
      acum += colWidths[i];
      if (relX < acum) { diaIdx = i; break; }
      diaIdx = i; // actualizar para que el último día sea el default cuando relX supera todo
    }

    const minsDesdeInicio = relY / PX_POR_MIN;
    const nuevaHoraInicio = ajustarAPaso(hInicio + minsDesdeInicio);

    return {
      fecha: fechas[Math.max(0, Math.min(diaIdx, fechas.length - 1))],
      // Tiene que terminar antes de la medianoche: no hay lugar para lo que sigue al otro día.
      horaInicio: inicioQueEntra(Math.max(hInicio, Math.min(nuevaHoraInicio, hFin - DURACION_MIN_BLOQUE)), duracion),
    };
  }

  function abrirCrearBloque(fecha: string, hiSnapped: number) {
    setModalCrearBloque({ fecha, horaInicio: hiSnapped, horaFin: hiSnapped + 60 });
    setCmbPaso(1); setCmbMateriaId(''); setCmbTipoBloque(null); setCmbSubTipo('teorica');
    setCmbSalon(''); setCmbDescripcion(''); setCmbEsGrupal(null); setCmbNombreEval('');
    setCmbPesoEval(''); setCmbGrupoId(null); setCmbNombreGrupo('');
    setCmbPesoGrupo(''); setCmbNombrePrimeraSubEval(''); setCmbError(null);
  }

  function snap30(mins: number): number {
    return Math.round(mins / 30) * 30;
  }

  function persistirBloque(bloque: BloqueHorario) {
    const { id, fecha, horaInicio, horaFin, tipo, salon, descripcion } = bloque;
    const clean: BloqueHorario = { id, fecha, horaInicio, horaFin, tipo };
    if (salon !== undefined) clean.salon = salon;
    if (descripcion !== undefined) clean.descripcion = descripcion;
    // La del momento, no la de cuando se tocó la clase: otra pestaña pudo cambiarla.
    const { guardarMateria, materias: actuales } = useStore.getState();
    const materia = actuales.find(m => m.bloques?.some(b => b.id === id));
    if (!materia) return;
    guardarMateria({
      ...materia,
      bloques: materia.bloques!.map(b => b.id === id ? clean : b),
    });
  }
  const nowMinutes = new Date().getHours() * 60 + new Date().getMinutes();

  const materiaEdicionRapida = !modalEdicionRapida
    ? undefined
    : modalEdicionRapida.tipo === 'regular'
      ? materias.find(m => m.bloques?.some(b => b.id === modalEdicionRapida.bloqueId))
      : materias.find(m => m.id === modalEdicionRapida.materiaId);
  const evalEdicionRapida = modalEdicionRapida?.tipo === 'eval'
    ? buscarEvaluacion(materiaEdicionRapida, modalEdicionRapida.bloqueId)
    : null;
  const subtituloEdicionRapida = [
    modalEdicionRapida?.tipo === 'regular' ? labelDeTipo(modalTipoBloque) : (evalEdicionRapida?.nombre || 'Evaluación'),
    materiaEdicionRapida?.nombre,
  ].filter(Boolean).join(' · ');
  const notaPrevia = parsearDecimal(modalNotaStr);
  const maxPrevio = modalTipoNota === 'porcentaje' ? 100 : (parsearDecimal(modalNotaMaxStr) ?? NaN);
  // Lo mismo que se va a guardar: una nota mayor al máximo queda en el máximo.
  const notaAGuardar = maxPrevio > 0 ? ajustarNota(notaPrevia, maxPrevio) : null;
  const aportePrevio = evalEdicionRapida && notaAGuardar !== null
    ? (notaAGuardar / maxPrevio) * evalEdicionRapida.peso
    : null;

  const cambiarTipoNotaModal = (nuevo: TipoNota) => {
    if (nuevo === modalTipoNota) return;
    const nota = parsearDecimal(modalNotaStr);
    const max = parsearDecimal(modalNotaMaxStr) ?? 0;
    // Al pasar a porcentaje el máximo queda en 100: se recuerda el que tenía para poder volver.
    if (modalTipoNota === 'numero' && max > 0) maxNumeroRef.current = max;
    const conv = convertirNotaDeTipo(nota, max > 0 ? max : 10, nuevo, maxNumeroRef.current ?? config.notaMaxima);
    setModalNotaStr(conv.nota !== null ? formatearDecimal(conv.nota, 4) : '');
    setModalNotaMaxStr(formatearDecimal(conv.notaMaxima, 4));
    setModalTipoNota(nuevo);
  };

  // Selector de hora D: al abrir la edición rápida se carga la hora del bloque o la evaluación
  React.useEffect(() => {
    if (!modalEdicionRapida) { setModalHora(null); maxNumeroRef.current = null; return; }
    if (modalEdicionRapida.tipo === 'regular') {
      const b = draftBloqueRef.current?.id === modalEdicionRapida.bloqueId
        ? draftBloqueRef.current
        : bloquesEstaSemana.find(x => x.id === modalEdicionRapida.bloqueId);
      setModalHora(b ? { inicio: b.horaInicio, fin: b.horaFin } : null);
    } else {
      const ev = evaluacionesEstaSemana.find(x => x.id === modalEdicionRapida.bloqueId);
      setModalHora(ev ? { inicio: ev.hora ?? 480, fin: ev.hora === undefined ? null : (ev.horaFin ?? null) } : null);
    }
  // Solo al abrir: después manda lo que se elige en el selector
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modalEdicionRapida]);

  const irAHoyMes = () => { setMesIso(hoyIso.slice(0, 8) + '01'); setDiaSel(hoyIso); };
  irAHoyMesRef.current = irAHoyMes;
  const navAnterior = () => { if (vista === 'mes') setMesIso(m => sumarMeses(m, -1)); else setWeekOffset(w => w - 1); };
  const navSiguiente = () => { if (vista === 'mes') setMesIso(m => sumarMeses(m, 1)); else setWeekOffset(w => w + 1); };
  const mesEsActual = mesIso.slice(0, 7) === hoyIso.slice(0, 7);
  const cambiarVista = (v: 'semana' | 'mes') => {
    if (v === vista) return;
    if (v === 'mes') {
      // Mes de la semana que se está viendo; selecciona hoy si cae en ese mes
      const medio = fechasSemanaDisplay[3] ?? hoyIso;
      const mes = medio.slice(0, 8) + '01';
      setMesIso(mes);
      setDiaSel(hoyIso.startsWith(mes.slice(0, 7)) ? hoyIso : mes);
    }
    setVista(v);
  };
  const seleccionarDiaMes = (iso: string) => {
    setDiaSel(iso);
    if (!iso.startsWith(mesIso.slice(0, 7))) setMesIso(iso.slice(0, 8) + '01');
  };
  const dobleToqueDiaMes = (iso: string) => {
    setDiaSel(iso);
    setWeekOffset(semanasEntre(hoyIso, iso, (config.horarioPrimerDia ?? 'lunes') as 'lunes' | 'domingo'));
    setVista('semana');
  };
  // Si el día seleccionado no está en el mes mostrado, vale hoy (si cae en el mes) o el primero
  const diaSelEfectivo = diaSel.startsWith(mesIso.slice(0, 7))
    ? diaSel
    : (hoyIso.startsWith(mesIso.slice(0, 7)) ? hoyIso : mesIso);
  // En la vista Mes, la semana del día elegido
  const fechasImagen = vista === 'semana'
    ? fechasSemana
    : (() => {
        const inicio = startOfWeek(new Date(`${diaSelEfectivo}T12:00:00`), config.horarioPrimerDia as 'lunes' | 'domingo');
        return Array.from({ length: 7 }, (_, i) => isoDate(addDays(inicio, i)));
      })();
  const datosImagen = semanaImagen ? datosImagenHorario(materias, config, semanaImagen) : null;
  const abrirImagen = () => {
    setModalDatos(false);
    if (datosImagenHorario(materias, config, fechasImagen)) setSemanaImagen(fechasImagen);
    else showAviso('No hay nada en esa semana', 'Andá a una semana con clases y probá de nuevo.');
  };
  const selectorVista = (
    <View style={{ flexDirection: 'row', marginTop: 4, borderRadius: 8, borderWidth: 1, borderColor: tema.acentoLineas ?? tema.acento, overflow: 'hidden' }}>
      {(['semana', 'mes'] as const).map(v => {
        const activo = vista === v;
        return (
          <TouchableOpacity
            key={v}
            ref={ancla(`ver-${v}`)}
            onPress={() => cambiarVista(v)}
            accessibilityRole="button"
            {...estadoA11y({ selected: activo })}
            accessibilityLabel={v === 'semana' ? 'Vista semana' : 'Vista mes'}
            style={{ paddingHorizontal: 12, paddingVertical: 3, backgroundColor: activo ? (tema.acentoFondo ?? tema.acento) : 'transparent' }}
          >
            <Text style={{ fontSize: 11, fontWeight: '600', color: activo ? tema.sobreAcento : tema.textoSecundario }}>
              {v === 'semana' ? 'Semana' : 'Mes'}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
  const tituloCabecera = vista === 'mes'
    ? tituloMes(mesIso)
    : `${fmtFechaCorta(fechasSemanaDisplay[0])} — ${fmtFechaCorta(fechasSemanaDisplay[6])}`;
  const ayudaCabecera = vista === 'mes'
    ? { activo: mesEsActual, texto: mesEsActual ? 'Este mes' : 'Ir a hoy' }
    : { activo: weekOffset === 0, texto: weekOffset === 0 ? 'Esta semana' : 'Ir a hoy' };
  const irAHoyCabecera = () => { if (vista === 'mes') irAHoyMes(); else setWeekOffset(0); };

  // Punto 100: guardar la edición rápida (botón "Guardar" y tecla Enter en escritorio)
  const guardarEdicionRapida = () => {
    if (!modalEdicionRapida) return;
    const m = modalFechaStr.match(/^(\d{1,2})\/(\d{1,2})$/);
    if (!m) {
      setModalTab('edicion');
      showAviso('Día inválido', 'Ingresá el día con formato DD/MM en la pestaña Edición.');
      return;
    }
    const [, d, mo] = m;
    // El campo no lleva año: se toma el de la fecha que tenía, no el de hoy.
    const { bloqueId } = modalEdicionRapida;
    const original = modalEdicionRapida.tipo === 'eval'
      ? evaluacionesEstaSemana.find(x => x.id === bloqueId)?.fecha
      : draftBloqueRef.current?.id === bloqueId
        ? draftBloqueRef.current.fecha
        : bloquesEstaSemana.find(x => x.id === bloqueId)?.fecha;
    const nuevaFecha = fechaCercana(parseInt(d, 10), parseInt(mo, 10), esIsoValida(original) ? original : hoyIso);
    if (nuevaFecha === null) {
      setModalTab('edicion');
      showAviso('Día inválido', 'Esa fecha no existe. Revisá el día en la pestaña Edición.');
      return;
    }
    const { guardarMateria, materias: mats } = useStore.getState();
    if (modalEdicionRapida.tipo === 'regular') {
      const materia = mats.find(mat => mat.bloques?.some(bl => bl.id === modalEdicionRapida.bloqueId));
      if (materia) {
        const descripcion = modalDescStr.trim() || undefined;
        setSalonOverride({ id: modalEdicionRapida.bloqueId, salon: modalSalonStr || undefined });
        guardarMateria({
          ...materia,
          bloques: (materia.bloques ?? []).map(bl =>
            bl.id === modalEdicionRapida.bloqueId
              ? {
                  ...bl, fecha: nuevaFecha, salon: modalSalonStr || undefined, tipo: modalTipoBloque, descripcion,
                  ...(modalHora ? { horaInicio: modalHora.inicio, horaFin: modalHora.fin ?? modalHora.inicio + 60 } : {}),
                }
              : bl
          ),
        });
        setCardEnEdicion(null);
        setDraftBloque(null);
      }
    } else {
      const materia = mats.find(m2 => m2.id === modalEdicionRapida.materiaId);
      if (materia) {
        const notaTxt = modalNotaStr.trim();
        const notaVal = notaTxt === '' ? null : parsearDecimal(notaTxt);
        if (notaTxt !== '' && notaVal === null) {
          setModalTab('nota');
          showAviso('Nota inválida', 'Ingresá un número en la pestaña Nota.');
          return;
        }
        const maxParsed = parsearDecimal(modalNotaMaxStr);
        if (modalTipoNota !== 'porcentaje' && !maxParsed) {
          setModalTab('nota');
          showAviso('Máximo inválido', 'Escribí sobre cuánto es la nota: un número mayor a 0.');
          return;
        }
        const maxVal = modalTipoNota === 'porcentaje'
          ? 100
          : Math.min(9999, Math.max(0.01, maxParsed ?? 0));
        const camposNota = { tipoNota: modalTipoNota, nota: ajustarNota(notaVal, maxVal), notaMaxima: maxVal };
        const patchEval = (evs: typeof materia.evaluaciones): typeof materia.evaluaciones =>
          evs.map(ev => {
            if (ev.tipo === 'simple' && ev.id === modalEdicionRapida.bloqueId) {
              return { ...ev, fecha: nuevaFecha, salon: modalSalonStr || undefined, ...camposNota, ...(modalHora ? { hora: modalHora.inicio, horaFin: modalHora.fin ?? undefined } : {}) };
            }
            if (ev.tipo === 'grupo') {
              return { ...ev, subEvaluaciones: ev.subEvaluaciones.map(sub =>
                sub.id === modalEdicionRapida.bloqueId
                  ? { ...sub, fecha: nuevaFecha, salon: modalSalonStr || undefined, ...camposNota, ...(modalHora ? { hora: modalHora.inicio, horaFin: modalHora.fin ?? undefined } : {}) }
                  : sub
              )};
            }
            return ev;
          });
        guardarMateria({ ...materia, evaluaciones: patchEval(materia.evaluaciones) });
        setSalonOverride({ id: modalEdicionRapida.bloqueId, salon: modalSalonStr || undefined });
      }
    }
    setModalEdicionRapida(null);
  };
  guardarEdicionRapidaRef.current = guardarEdicionRapida;

  const innerContent = (
    <View style={{ flex: 1, backgroundColor: fondoPantalla ? 'transparent' : tema.fondo }}>
      {/* Navegación de semana */}
      <View style={{
        flexDirection: 'row', alignItems: 'center',
        backgroundColor: surfaceBg, paddingHorizontal: 14, paddingVertical: 8,
        borderBottomWidth: 1, borderBottomColor: tema.borde,
        // En la web, si no entran en un renglón, los botones pasan abajo.
        ...(Platform.OS === 'web' ? { flexWrap: 'wrap', justifyContent: 'center', rowGap: 8 } : { justifyContent: 'space-between' }),
      }}>
        {Platform.OS === 'web' ? (
          <>
            {/* Nav: ocupa el espacio disponible y centra su contenido */}
            <View style={{ flexGrow: 1, flexBasis: 230, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={vista === 'mes' ? 'Mes anterior' : 'Semana anterior'} onPress={navAnterior}>
                <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 22 }}>◀</Text>
              </TouchableOpacity>
              <View style={{ alignItems: 'center' }}>
                <View>
                  <Text style={{ color: tema.texto, fontWeight: '700', fontSize: 14 }}>
                    {tituloCabecera}
                  </Text>
                </View>
                <TouchableOpacity onPress={irAHoyCabecera}>
                  <Text style={{ color: ayudaCabecera.activo ? (tema.acentoTexto ?? tema.acento) : tema.textoSecundario, fontSize: 11 }}>
                    {ayudaCabecera.texto}
                  </Text>
                </TouchableOpacity>
                {selectorVista}
                {/* Punto 86: ayuda de los atajos de teclado (escritorio) */}
                <Text style={{ color: tema.textoSecundario, fontSize: 10, marginTop: 2, opacity: 0.8 }}>
                  {vista === 'mes' ? '← → meses · Espacio hoy' : '← → semanas · Espacio hoy'}
                </Text>
              </View>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={vista === 'mes' ? 'Mes siguiente' : 'Semana siguiente'} onPress={navSiguiente}>
                <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 22 }}>▶</Text>
              </TouchableOpacity>
            </View>

            {/* Derecha: botones Datos y Filtrar */}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TouchableOpacity
                ref={ancla('datos-horario')}
                onPress={() => setModalDatos(true)}
                style={{ backgroundColor: tema.tarjeta, borderRadius: 8, borderWidth: 1, borderColor: tema.acentoLineas ?? tema.acento,
                  paddingHorizontal: 16, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={{ fontSize: 16 }}>📦</Text>
                <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 13, fontWeight: '600' }}>Datos</Text>
              </TouchableOpacity>
              <View>
                <TouchableOpacity
                  onPress={() => setModalFiltro(true)}
                  style={{ backgroundColor: tema.tarjeta, borderRadius: 8, borderWidth: 1,
                    borderColor: filtroActivo ? (tema.acentoLineas ?? tema.acento) : tema.borde,
                    paddingHorizontal: 16, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={{ fontSize: 16 }}>🔽</Text>
                  <Text style={{ color: filtroActivo ? (tema.acentoTexto ?? tema.acento) : tema.textoSecundario, fontSize: 13, fontWeight: '600' }}>Filtrar</Text>
                </TouchableOpacity>
                {filtroActivo && (
                  <View style={{ position: 'absolute', top: -4, right: -4, width: 10, height: 10,
                    borderRadius: 5, backgroundColor: tema.acentoFondo ?? tema.acento }} />
                )}
              </View>
            </View>
          </>
        ) : (
          <>
            {/* Móvil: layout original */}
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={vista === 'mes' ? 'Mes anterior' : 'Semana anterior'} onPress={navAnterior} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 22 }}>◀</Text>
            </TouchableOpacity>
            <View style={{ alignItems: 'center' }}>
              <View>
                <Text style={{ color: tema.texto, fontWeight: '700', fontSize: 14 }}>
                  {tituloCabecera}
                </Text>
              </View>
              <TouchableOpacity onPress={irAHoyCabecera}>
                <Text style={{ color: ayudaCabecera.activo ? (tema.acentoTexto ?? tema.acento) : tema.textoSecundario, fontSize: 11 }}>
                  {ayudaCabecera.texto}
                </Text>
              </TouchableOpacity>
              {selectorVista}
            </View>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={vista === 'mes' ? 'Mes siguiente' : 'Semana siguiente'} onPress={navSiguiente} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 22 }}>▶</Text>
            </TouchableOpacity>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <TouchableOpacity
                ref={ancla('datos-horario')}
                onPress={() => setModalDatos(true)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                style={{ backgroundColor: tema.tarjeta, paddingHorizontal: 10, paddingVertical: 5,
                  borderRadius: 8, borderWidth: 1, borderColor: tema.acentoLineas ?? tema.acento, alignItems: 'center' }}>
                <Text style={{ fontSize: 15 }}>📦</Text>
                <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 9, fontWeight: '600' }}>Datos</Text>
              </TouchableOpacity>
              <View>
                <TouchableOpacity
                  onPress={() => setModalFiltro(true)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  style={{ backgroundColor: tema.tarjeta, paddingHorizontal: 10, paddingVertical: 5,
                    borderRadius: 8, borderWidth: 1,
                    borderColor: filtroActivo ? (tema.acentoLineas ?? tema.acento) : tema.borde, alignItems: 'center' }}>
                  <Text style={{ fontSize: 15 }}>🔽</Text>
                  <Text style={{ color: filtroActivo ? (tema.acentoTexto ?? tema.acento) : tema.textoSecundario, fontSize: 9, fontWeight: '600' }}>Filtrar</Text>
                </TouchableOpacity>
                {filtroActivo && (
                  <View style={{ position: 'absolute', top: -3, right: -3, width: 8, height: 8,
                    borderRadius: 4, backgroundColor: tema.acentoFondo ?? tema.acento }} />
                )}
              </View>
            </View>
          </>
        )}
      </View>

      {vista === 'mes' && (
        <View ref={ancla('mes')} collapsable={false} style={{ flex: 1 }}>
        <VistaMesHorario
          materias={materias}
          config={config}
          tema={tema}
          mesIso={mesIso}
          diaSel={diaSelEfectivo}
          onSeleccionarDia={seleccionarDiaMes}
          onDobleToqueDia={dobleToqueDiaMes}
          mostrarPeriodos={mostrarPeriodos}
          onTogglePeriodos={() => setMostrarPeriodos(v => !v)}
          onAbrirMateria={(materiaId) => navigation.navigate('EditMateria', { materiaId })}
          materiasClases={materiasEnCurso}
        />
        </View>
      )}
      {/* La vista semana queda montada (oculta) en modo Mes para conservar sus medidas */}
      <View style={{ flex: vista === 'semana' ? 1 : 0, display: vista === 'semana' ? 'flex' : 'none' }}>
      {/* Cabecera con días y fechas — sincronizada con scroll horizontal de la grilla */}
      <View style={{ flexDirection: 'row', backgroundColor: surfaceBg, borderBottomWidth: 1, borderBottomColor: tema.borde }}>
        <View style={{ width: TIME_COL_W, paddingVertical: 4 }} />
        <ScrollView
          ref={headerHRef}
          horizontal
          scrollEnabled={false}
          showsHorizontalScrollIndicator={false}
          style={{ flex: 1 }}
          onLayout={(e) => setHeaderAvailW(e.nativeEvent.layout.width)}
        >
          <View style={{ width: Math.max(totalGridW, headerAvailW), flexDirection: 'row', paddingVertical: 4 }}>
            {fechasSemanaDisplay.map((fecha, i) => {
              const esHoy = fecha === hoyIso;
              return (
                <View key={fecha} style={{ width: dayColWidths[i], alignItems: 'center' }}>
                  <Text maxFontSizeMultiplier={1.4} style={{ color: esHoy ? (tema.acentoTexto ?? tema.acento) : tema.textoSecundario, fontSize: 10, fontWeight: '700' }}>
                    {Platform.OS === 'web' && dayColWidths[i] >= 60
                      ? DIAS_LARGO[new Date(fecha + 'T12:00:00').getDay()]
                      : DIAS_CORTO[new Date(fecha + 'T12:00:00').getDay()]}
                  </Text>
                  <Text maxFontSizeMultiplier={1.4} style={{
                    color: esHoy ? tema.sobreAcento : tema.textoSecundario, fontSize: 9,
                    backgroundColor: esHoy ? (tema.acentoFondo ?? tema.acento) : undefined,
                    borderRadius: 8, paddingHorizontal: 3,
                  }}>
                    {fmtFechaCorta(fecha)}
                  </Text>
                  {evaluacionesSinHora.filter(ev => ev.fecha === fecha).map(ev => {
                    const nombre = ev.nombre.trim() || ev.grupoNombre || 'Evaluación';
                    return (
                      <TouchableOpacity
                        key={ev.id}
                        onPress={() => navigation.navigate('EditMateria', { materiaId: ev.materia.id })}
                        accessibilityRole="button"
                        accessibilityLabel={`${nombre} de ${ev.materia.nombre}, sin hora`}
                        style={{ alignSelf: 'stretch', marginTop: 3, marginHorizontal: 2, paddingHorizontal: 3, paddingVertical: 2, borderRadius: 4, borderWidth: 1, borderColor: tema.acentoLineas ?? tema.acento }}
                      >
                        <Text numberOfLines={2} style={{ color: tema.texto, fontSize: 9, textAlign: 'center' }}>{nombre}</Text>
                        <Text numberOfLines={1} style={{ color: tema.textoSecundario, fontSize: 8, textAlign: 'center' }}>Sin hora</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              );
            })}
          </View>
        </ScrollView>
      </View>

      {/* Grilla horaria — columna horas fija + scroll horizontal + scroll vertical */}
      <View
        ref={n => { (gridAreaRef as React.MutableRefObject<View | null>).current = n; ancla('grilla')(n); }}
        onLayout={(e) => {
          // Medir gridW desde el View (más confiable que desde el ScrollView en Android)
          const w = e.nativeEvent.layout.width - TIME_COL_W;
          if (w > 0) setGridW(w);
          gridAreaRef.current?.measureInWindow((_, y) => {
            gridAreaTopRef.current = y;
          });
        }}
        style={{ flex: 1 }}
      >
        {/* Columna de horas — fija, posición absoluta para evitar errores de flex en Android */}
        <ScrollView
          ref={timeColRef}
          scrollEnabled={false}
          showsVerticalScrollIndicator={false}
          style={{
            position: 'absolute', left: 0, top: 0, bottom: 0,
            width: TIME_COL_W, zIndex: 1,
            backgroundColor: hasImgBg ? surfaceBg : tema.fondo,
          }}
          contentContainerStyle={{ height: TOTAL_HEIGHT }}
        >
          {horas.map(h => (
            <View key={h} style={{ height: HORA_PX, paddingTop: 2 }}>
              <Text maxFontSizeMultiplier={1.25} style={{ color: tema.textoSecundario, fontSize: 9, textAlign: 'right', paddingRight: 3 }}>
                {h}:00
              </Text>
            </View>
          ))}
        </ScrollView>

        {/* Área de días: scroll vertical + scroll horizontal */}
        <Animated.ScrollView
          style={{ flex: 1, marginLeft: TIME_COL_W }}
          onScroll={Animated.event(
            [{ nativeEvent: { contentOffset: { y: scrollAnim } } }],
            {
              useNativeDriver: true,
              listener: (e: any) => {
                const y = e.nativeEvent.contentOffset.y;
                vScrollOffRef.current = y;
                timeColRef.current?.scrollTo({ y, animated: false });
              },
            }
          )}
          scrollEventThrottle={16}
          onContentSizeChange={(_, h) => setContentHeight(h)}
        >
          <ScrollView
            ref={gridHRef}
            horizontal
            showsHorizontalScrollIndicator={totalGridW > gridW}
            scrollEventThrottle={16}
            onScroll={(e) => {
              const x = e.nativeEvent.contentOffset.x;
              hScrollOffRef.current = x;
              headerHRef.current?.scrollTo({ x, animated: false });
            }}
          >
            <View style={{ width: totalGridW, height: TOTAL_HEIGHT, flexDirection: 'row' }}>
              {fechasSemanaDisplay.map((fecha, diaIdx) => {
                const esHoy     = fecha === hoyIso;
                const colW      = dayColWidths[diaIdx];
                const layoutDia = layoutPorDia.get(fecha) ?? new Map<string, LayoutBloque>();

                return (
                  <View key={fecha} style={{
                    width: colW, height: TOTAL_HEIGHT, position: 'relative',
                    borderLeftWidth: 1,
                    borderLeftColor: esHoy ? (tema.acentoLineas ?? tema.acento) : tema.borde,
                    backgroundColor: esHoy ? `${tema.acentoFondo ?? tema.acento}0A` : undefined,
                  }}>
                    {/* Línea derecha del día actual */}
                    {esHoy && (
                      <View style={{
                        position: 'absolute', top: 0, right: 0,
                        width: 1, height: TOTAL_HEIGHT,
                        backgroundColor: tema.acentoLineas ?? tema.acento, zIndex: 1,
                      }} />
                    )}
                    {/* Línea de hora actual — solo en el día de hoy, y solo si cae dentro del rango horario visible de la semana */}
                    {esHoy && config.horarioMostrarLineaHoraActual && nowMinutes >= horaInicio && nowMinutes <= horaFin && (
                      <View style={{
                        position: 'absolute', top: (nowMinutes - horaInicio) * PX_POR_MIN - 1,
                        left: 0, right: 0, height: 2,
                        backgroundColor: tema.acentoLineas ?? tema.acento, zIndex: 2,
                      }}>
                        <View style={{
                          position: 'absolute', left: -4, top: -3,
                          width: 8, height: 8, borderRadius: 4,
                          backgroundColor: tema.acentoLineas ?? tema.acento,
                        }} />
                        {/* Punto 83: la hora al inicio de la línea */}
                        <View
                          pointerEvents="none"
                          accessibilityLabel={`Ahora: ${fmtHora(nowMinutes)}`}
                          style={{
                            position: 'absolute', left: 6, top: -8,
                            paddingHorizontal: 4, paddingVertical: 1, borderRadius: 4,
                            backgroundColor: tema.acentoFondo ?? tema.acento,
                          }}
                        >
                          <Text style={{ color: tema.sobreAcento, fontSize: 10, fontWeight: '700', lineHeight: 12 }}>
                            {fmtHora(nowMinutes)}
                          </Text>
                        </View>
                      </View>
                    )}
                    {/* Líneas de hora */}
                    {horas.map((_, i) => (
                      <View key={`hora-${i}`} style={{
                        position: 'absolute', top: i * HORA_PX,
                        left: 0, right: 0, height: 1,
                        backgroundColor: tema.borde, opacity: 0.5,
                      }} />
                    ))}
                    {/* Líneas de media hora */}
                    {horas.map((_, i) => (
                      <View key={`m${i}`} style={{
                        position: 'absolute', top: i * HORA_PX + HORA_PX / 2,
                        left: 0, right: 0, height: 1,
                        backgroundColor: tema.borde, opacity: 0.2,
                      }} />
                    ))}

                    {/* Zona de doble tap en espacio vacío — debe ir antes de los bloques para quedar detrás */}
                    <Pressable
                      // En la web se usa con doble clic: con Tab solo sería una parada sin nombre.
                      tabIndex={Platform.OS === 'web' ? -1 : undefined}
                      ref={(el) => { if (el) zonasVaciasRef.current.set(fecha, el as unknown as View); else zonasVaciasRef.current.delete(fecha); }}
                      style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
                      onPress={(e) => {
                        if (Platform.OS === 'web') return;
                        if (cardEnEdicion !== null || modalAbiertaRef.current || modalCrearAbiertaRef.current) return;
                        const now = Date.now();
                        const nev = e.nativeEvent as any;
                        const locationY = nev.locationY ?? nev.offsetY ?? 0;
                        if (lastTapRef.current?.fecha === fecha && now - lastTapRef.current.t < 400) {
                          const minsDesdeInicio = locationY / PX_POR_MIN;
                          const hiSnapped = Math.max(horaInicio, Math.min(snap30(horaInicio + minsDesdeInicio), horaFin - 60));
                          abrirCrearBloque(fecha, hiSnapped);
                          lastTapRef.current = null;
                        } else {
                          lastTapRef.current = { fecha, t: now };
                        }
                      }}
                    />

                    {/* Bloques de este día */}
                    {bloquesEstaSemana
                      .filter(b => b.fecha === fecha)
                      .map(b => {
                        const lyt        = layoutDia.get(b.id) ?? { subCol: 0, totalSubCols: 1 };
                        const subColW    = BASE_DAY_COL_W;
                        const bloqueDraft = cardEnEdicion === b.id && draftBloque ? draftBloque : b;
                        const effectiveSalon = salonOverride?.id === b.id ? salonOverride.salon : bloqueDraft.salon;
                        const top        = (bloqueDraft.horaInicio - horaInicio) * PX_POR_MIN;
                        const height     = Math.max((bloqueDraft.horaFin - bloqueDraft.horaInicio) * PX_POR_MIN, 36);
                        const left       = 1 + lyt.subCol * subColW;
                        const bWidth     = subColW - 2;
                        const { fondo, texto } = obtenerColorBloque(b.materia.id, b.tipo);
                        const enEdicion  = cardEnEdicion === b.id;

                        // ── Helpers reutilizados en ambas plataformas ──────────────
                        const calibrarOrigenBloque = (cx: number, cy: number) => {
                          ghostOriginRef.current = { x: cx, y: cy };
                          const blockTopInGrid = (b.horaInicio - horaInicioRef.current) * PX_POR_MIN;
                          const prevColsWidth = dayColWidthsRef.current
                            .slice(0, diaIdx)
                            .reduce((s, w) => s + w, 0);
                          const blockLeftInGrid = TIME_COL_W + prevColsWidth + 1 + lyt.subCol * subColW;
                          gridAreaTopRef.current = cy - blockTopInGrid + vScrollOffRef.current;
                          outerOriginRef.current = {
                            x: cx - blockLeftInGrid + hScrollOffRef.current,
                            y: outerOriginRef.current.y,
                          };
                        };

                        // ── Web: clic para editar + eventos nativos del DOM para drag/resize ──
                        if (Platform.OS === 'web') {
                          const enterEditWeb = () => {
                            if (cardEnEdicion !== null || evalEnDrag !== null) return;
                            setCardEnEdicion(b.id);
                            setDraftBloque({ ...b });
                            // NO measureInWindow: el useEffect calibra sincrónicamente
                            // con getBoundingClientRect al montarse el pointerdown handler.
                          };

                          return (
                            <View
                              key={b.id}
                              ref={(el) => { if (el) cardRefs.current.set(b.id, el as View); else cardRefs.current.delete(b.id); if (b.id === bloquesEstaSemana[0]?.id) ancla('bloque')(el); }}
                              style={{
                                position: 'absolute', top, height,
                                left, width: bWidth,
                                backgroundColor: fondo, borderRadius: 3,
                                overflow: 'hidden',
                                zIndex: enEdicion ? 100 : 1,
                                opacity: enEdicion && ghostPos ? 0.3 : 1,
                              }}
                            >
                              {enEdicion ? (
                                // El useEffect maneja todos los pointer events vía DOM nativo.
                                // Aquí solo mostramos la UI visual de los handles.
                                <>
                                  {/* Handle superior — zona de resize horaInicio */}
                                  <View style={{
                                    height: altoAsa(height, 'arriba'), alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
                                    borderTopWidth: Math.min(4, altoAsa(height, 'arriba')), borderTopColor: '#fff',
                                  }}>
                                    <View style={{ width: 24, height: 3, backgroundColor: '#fff', borderRadius: 2 }} />
                                  </View>

                                  {/* Zona central — drag para mover */}
                                  <View style={{ flex: 1, padding: 2 }}>
                                    <TextoBloqueVista
                                      texto={textoBloque(b.materia.nombre, [sigla(b.tipo), effectiveSalon])}
                                      color={texto}
                                      lineas={Math.max(1, Math.floor((height - 36) / BLOCK_LINE_H))}
                                      fuente={BLOCK_FONT}
                                    />
                                    <Text style={{ color: texto, fontSize: BLOCK_FONT - 1, opacity: 0.8 }}>
                                      {fmtHora(bloqueDraft.horaInicio)} – {fmtHora(bloqueDraft.horaFin)}
                                    </Text>
                                  </View>

                                  {/* Handle inferior — zona de resize horaFin */}
                                  <View style={{
                                    height: altoAsa(height, 'abajo'), alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
                                    borderBottomWidth: 4, borderBottomColor: '#fff',
                                  }}>
                                    <View style={{ width: 24, height: 3, backgroundColor: '#fff', borderRadius: 2 }} />
                                  </View>
                                </>
                              ) : (
                                <TouchableOpacity
                                  activeOpacity={0.85}
                                  onPress={enterEditWeb}
                                  style={{ flex: 1, padding: 2 }}
                                >
                                  <TextoBloqueVista
                                    texto={textoBloque(b.materia.nombre, [sigla(b.tipo), effectiveSalon])}
                                    color={texto}
                                    lineas={Math.max(1, Math.floor((height - 4) / BLOCK_LINE_H))}
                                    fuente={BLOCK_FONT}
                                  />
                                </TouchableOpacity>
                              )}
                            </View>
                          );
                        }

                        // ── Móvil: LongPress + PanGestureHandler (sin cambios) ──
                        return (
                          <LongPressGestureHandler
                            key={b.id}
                            minDurationMs={500}
                            enabled={cardEnEdicion === null}
                            onHandlerStateChange={(e: LongPressGestureHandlerStateChangeEvent) => {
                              if (e.nativeEvent.state === State.ACTIVE) {
                                setCardEnEdicion(b.id);
                                setDraftBloque({ ...b });
                                cardRefs.current.get(b.id)?.measureInWindow((cx, cy) => {
                                  calibrarOrigenBloque(cx, cy);
                                });
                              }
                            }}
                          >
                            <View
                              ref={(el) => { if (el) cardRefs.current.set(b.id, el as View); else cardRefs.current.delete(b.id); if (b.id === bloquesEstaSemana[0]?.id) ancla('bloque')(el); }}
                              style={{
                                position: 'absolute', top, height,
                                left, width: bWidth,
                                backgroundColor: fondo, borderRadius: 3,
                                overflow: 'hidden',
                                zIndex: enEdicion ? 100 : 1,
                                opacity: enEdicion && ghostPos ? 0.3 : 1,
                              }}
                            >
                              {enEdicion ? (
                                <>
                                  {/* Handle superior — resize horaInicio */}
                                  <PanGestureHandler
                                    onBegan={() => {
                                      resizeStartRef.current = { horaInicio: bloqueDraft.horaInicio, horaFin: bloqueDraft.horaFin };
                                    }}
                                    onGestureEvent={(e: PanGestureHandlerGestureEvent) => {
                                      if (!resizeStartRef.current) return;
                                      const deltaMin    = e.nativeEvent.translationY / PX_POR_MIN;
                                      const nuevoInicio = ajustarAPaso(resizeStartRef.current.horaInicio + deltaMin);
                                      const maxInicio   = resizeStartRef.current.horaFin - DURACION_MIN_BLOQUE;
                                      setDraftBloque(d => d ? { ...d, horaInicio: Math.max(horaInicio, Math.min(nuevoInicio, maxInicio)) } : d);
                                    }}
                                    onEnded={() => {
                                      if (draftBloqueRef.current) persistirBloque(draftBloqueRef.current);
                                    }}
                                  >
                                    <View style={{
                                      height: altoAsa(height, 'arriba'), alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
                                      borderTopWidth: Math.min(4, altoAsa(height, 'arriba')), borderTopColor: '#fff',
                                    }}>
                                      <View style={{ width: 24, height: 3, backgroundColor: '#fff', borderRadius: 2 }} />
                                    </View>
                                  </PanGestureHandler>

                                  {/* Zona central — drag para mover + doble tap edición rápida */}
                                  <TapGestureHandler
                                    numberOfTaps={2}
                                    onHandlerStateChange={(e: TapGestureHandlerStateChangeEvent) => {
                                      if (e.nativeEvent.state === State.ACTIVE) {
                                        setGhostPos(null); // limpiar ghost residual del onBegan del pan
                                        const [, mesStr, diaStr] = b.fecha.split('-');
                                        setModalEdicionRapida({ bloqueId: b.id, tipo: 'regular' });
                                        setModalFechaStr(`${diaStr.replace(/^0/, '')}/${mesStr.replace(/^0/, '')}`);
                                        setModalSalonStr(draftBloqueRef.current?.id === b.id ? (draftBloqueRef.current.salon ?? '') : (b.salon ?? ''));
                                      }
                                    }}
                                  >
                                  <PanGestureHandler
                                    activeOffsetX={[-10, 10]}
                                    activeOffsetY={[-10, 10]}
                                    onBegan={() => {
                                      if (!ghostOriginRef.current) return;
                                      const { x: cx, y: cy } = ghostOriginRef.current;
                                      const lyt = layoutDia.get(b.id) ?? { subCol: 0, totalSubCols: 1 };
                                      const subColW = BASE_DAY_COL_W;
                                      const bh = Math.max((bloqueDraft.horaFin - bloqueDraft.horaInicio) * PX_POR_MIN, 36);
                                      setGhostPos({
                                        x: cx - outerOriginRef.current.x,
                                        y: cy - outerOriginRef.current.y,
                                        w: subColW - 2,
                                        h: bh,
                                      });
                                    }}
                                    onGestureEvent={(e: PanGestureHandlerGestureEvent) => {
                                      const origin = ghostOriginRef.current;
                                      if (!origin) return;
                                      setGhostPos(prev => prev ? {
                                        x: origin.x - outerOriginRef.current.x + e.nativeEvent.translationX,
                                        y: origin.y - outerOriginRef.current.y + e.nativeEvent.translationY,
                                        w: prev.w,
                                        h: prev.h,
                                      } : prev);
                                    }}
                                    onEnded={(e) => {
                                      if (!draftBloqueRef.current) {
                                        setGhostPos(null);
                                        return;
                                      }
                                      const ne = e.nativeEvent as unknown as PanGestureHandlerEventPayload;
                                      const ghostTopY = ghostOriginRef.current!.y + ne.translationY;
                                      const draft = draftBloqueRef.current!;
                                      const duracion = draft.horaFin - draft.horaInicio;
                                      const { fecha, horaInicio: nuevoInicio } = calcularDestino(ne.absoluteX, ghostTopY, duracion);
                                      const bloqueActualizado: BloqueHorario = {
                                        ...draft,
                                        fecha,
                                        horaInicio: nuevoInicio,
                                        horaFin: nuevoInicio + duracion,
                                      };
                                      persistirBloque(bloqueActualizado);
                                      setDraftBloque(bloqueActualizado);
                                      setGhostPos(null);
                                      setCardEnEdicion(null);
                                    }}
                                    onFailed={() => setGhostPos(null)}
                                    onCancelled={() => setGhostPos(null)}
                                  >
                                    <View style={{ flex: 1, padding: 2 }}>
                                      <TextoBloqueVista
                                        texto={textoBloque(b.materia.nombre, [sigla(b.tipo), effectiveSalon])}
                                        color={texto}
                                        lineas={Math.max(1, Math.floor((height - 36) / BLOCK_LINE_H))}
                                        fuente={BLOCK_FONT}
                                      />
                                      <Text style={{ color: texto, fontSize: BLOCK_FONT - 1, opacity: 0.8 }}>
                                        {fmtHora(bloqueDraft.horaInicio)} – {fmtHora(bloqueDraft.horaFin)}
                                      </Text>
                                    </View>
                                  </PanGestureHandler>
                                  </TapGestureHandler>

                                  {/* Handle inferior — resize horaFin */}
                                  <PanGestureHandler
                                    onBegan={() => {
                                      resizeStartRef.current = { horaInicio: bloqueDraft.horaInicio, horaFin: bloqueDraft.horaFin };
                                    }}
                                    onGestureEvent={(e: PanGestureHandlerGestureEvent) => {
                                      if (!resizeStartRef.current) return;
                                      const deltaMin = e.nativeEvent.translationY / PX_POR_MIN;
                                      const nuevaFin = ajustarAPaso(resizeStartRef.current.horaFin + deltaMin);
                                      const minFin   = resizeStartRef.current.horaInicio + DURACION_MIN_BLOQUE;
                                      setDraftBloque(d => d ? { ...d, horaFin: Math.min(horaFin, Math.max(nuevaFin, minFin)) } : d);
                                    }}
                                    onEnded={() => {
                                      if (draftBloqueRef.current) persistirBloque(draftBloqueRef.current);
                                    }}
                                  >
                                    <View style={{
                                      height: altoAsa(height, 'abajo'), alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
                                      borderBottomWidth: 4, borderBottomColor: '#fff',
                                    }}>
                                      <View style={{ width: 24, height: 3, backgroundColor: '#fff', borderRadius: 2 }} />
                                    </View>
                                  </PanGestureHandler>
                                </>
                              ) : (
                                <TapGestureHandler
                                  numberOfTaps={2}
                                  onHandlerStateChange={(e: TapGestureHandlerStateChangeEvent) => {
                                    if (e.nativeEvent.state === State.ACTIVE) {
                                      const [, mesStr, diaStr] = b.fecha.split('-');
                                      setModalEdicionRapida({ bloqueId: b.id, tipo: 'regular' });
                                      setModalFechaStr(`${diaStr.replace(/^0/, '')}/${mesStr.replace(/^0/, '')}`);
                                      setModalSalonStr(b.salon ?? '');
                                    }
                                  }}
                                >
                                  <View style={{ padding: 2, flex: 1 }}>
                                    <TextoBloqueVista
                                      texto={textoBloque(b.materia.nombre, [sigla(b.tipo), effectiveSalon])}
                                      color={texto}
                                      lineas={Math.max(1, Math.floor((height - 4) / BLOCK_LINE_H))}
                                      fuente={BLOCK_FONT}
                                    />
                                  </View>
                                </TapGestureHandler>
                              )}
                            </View>
                          </LongPressGestureHandler>
                        );
                      })}

                    {/* Evaluaciones de este día */}
                    {evaluacionesEstaSemana
                      .filter(ev => ev.fecha === fecha)
                      .map(ev => {
                        const efectivoDraft = draftEval?.id === ev.id ? draftEval : null;
                        const horaI  = efectivoDraft?.horaI ?? ev.hora!;
                        const horaF  = efectivoDraft?.horaF ?? ev.horaFin ?? ev.hora! + 60;
                        const top    = (horaI - horaInicio) * PX_POR_MIN;
                        const height = Math.max((horaF - horaI) * PX_POR_MIN, 16);

                        // Colores: grupales por grupo.id, simples por eval.id
                        let fondoColor: string;
                        let textoColor: string;
                        if (ev.esGrupal) {
                          const grupoColor = config.coloresGruposEvaluacion?.[ev.grupoId];
                          fondoColor = grupoColor?.fondo ?? config.coloresEvaluacionesGrupales?.fondo ?? '#9C27B0';
                          textoColor = grupoColor?.texto ?? config.coloresEvaluacionesGrupales?.texto ?? '#fff';
                        } else {
                          const evalColor = config.coloresEvaluacionesSimples?.[ev.id];
                          fondoColor = evalColor?.fondo ?? config.coloresHorario?.[ev.materia.id]?.parcial?.fondo ?? '#FF9800';
                          textoColor = evalColor?.texto ?? config.coloresHorario?.[ev.materia.id]?.parcial?.texto ?? '#fff';
                        }

                        // Texto del bloque
                        const effectiveSalonEval = salonOverride?.id === ev.id ? salonOverride.salon : ev.salon;
                        // Punto 91: la materia primero y debajo "Parcial 1 · Aula 3" (o "Grupo / Sub · Aula")
                        const nombreEval = ev.esGrupal
                          ? [ev.grupoNombre, ev.nombre].filter(Boolean).join(' / ')
                          : ev.nombre;
                        const textoEval = textoBloque(ev.materia.nombre, [nombreEval, effectiveSalonEval]);
                        const labelBloque = textoEval.unaLinea;
                        // Punto 27: cuenta regresiva ("hoy", "mañana", "en N días"); null si ya pasó o está oculta
                        const cuentaEval = mostrarCuentaRegresiva(config, ev.ocultarCuentaRegresiva)
                          ? textoCuentaRegresiva(ev.fecha!)
                          : null;

                        // Persistencia al soltar una evaluación arrastrada
                        const persistirEval = (nuevoFecha: string, nuevaHora: number, nuevaHoraFin: number | undefined) => {
                          const { guardarMateria: gm, materias: actuales } = useStore.getState();
                          const materia = actuales.find(m => m.id === ev.materia.id);
                          if (!materia) return;
                          if (ev.esGrupal) {
                            // actualizar sub-evaluación dentro del grupo
                            const evals = materia.evaluaciones.map(e => {
                              if (e.tipo !== 'grupo') return e;
                              return {
                                ...e,
                                subEvaluaciones: e.subEvaluaciones.map(sub =>
                                  sub.id === ev.id
                                    ? { ...sub, fecha: nuevoFecha, hora: nuevaHora, horaFin: nuevaHoraFin }
                                    : sub
                                ),
                              };
                            });
                            gm({ ...materia, evaluaciones: evals });
                          } else {
                            // actualizar evaluación simple
                            const evals = materia.evaluaciones.map(e =>
                              e.tipo === 'simple' && e.id === ev.id
                                ? { ...e, fecha: nuevoFecha, hora: nuevaHora, horaFin: nuevaHoraFin }
                                : e
                            );
                            gm({ ...materia, evaluaciones: evals });
                          }
                        };

                        // Compartido web + móvil
                        const duracion  = horaF - horaI;
                        const esEnDrag  = evalEnDrag === ev.id;

                        // Mantener ref de persistencia fresca para el useEffect de web
                        if (esEnDrag) persistirEvalRef.current = persistirEval;

                        // Posición basada en layout (igual que bloques de horario)
                        const lytEval    = layoutDia.get(ev.id) ?? { subCol: 0, totalSubCols: 1 };
                        const evalSubColW = BASE_DAY_COL_W;
                        const evalLeft   = 1 + lytEval.subCol * evalSubColW;
                        const evalWidth  = evalSubColW - 2;

                        // ── Web: clic para editar + useEffect con listeners DOM (igual que bloques) ──
                        if (Platform.OS === 'web') {
                          const enterEditEvalWeb = () => {
                            if (cardEnEdicion !== null || evalEnDrag !== null) return;
                            evalDragDataRef.current = {
                              fondoColor, textoColor, labelBloque, height,
                              horaI, duracion, tieneHoraFin: ev.horaFin !== undefined, fecha: ev.fecha!,
                              salon: ev.salon, materiaId: ev.materia.id,
                            };
                            persistirEvalRef.current = persistirEval;
                            setEvalEnDrag(ev.id);
                          };
                          return (
                            <View
                              key={ev.id}
                              ref={(el) => { if (el) cardRefs.current.set(ev.id, el as View); else cardRefs.current.delete(ev.id); }}
                              style={{
                                position: 'absolute', top, height,
                                left: evalLeft, width: evalWidth,
                                backgroundColor: fondoColor,
                                borderRadius: 3,
                                borderWidth: esEnDrag ? 2 : 1.5,
                                borderColor: textoColor,
                                borderStyle: 'dashed',
                                overflow: 'hidden',
                                zIndex: esEnDrag ? 100 : 1,
                                opacity: esEnDrag && ghostPos ? 0.3 : 1,
                              }}
                            >
                              {esEnDrag ? (
                                // El useEffect de web maneja todos los pointer events
                                <>
                                  <View style={{ height: altoAsa(height, 'arriba'), alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderTopWidth: Math.min(4, altoAsa(height, 'arriba')), borderTopColor: textoColor }}>
                                    <View style={{ width: 24, height: 3, backgroundColor: textoColor, borderRadius: 2 }} />
                                  </View>
                                  <View style={{ flex: 1, padding: 2 }}>
                                    <TextoBloqueVista
                                      texto={textoEval} cuenta={cuentaEval}
                                      color={textoColor}
                                      lineas={Math.max(1, Math.floor((height - 36) / BLOCK_LINE_H))}
                                      fuente={BLOCK_FONT}
                                    />
                                  </View>
                                  <View style={{ height: altoAsa(height, 'abajo'), alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderBottomWidth: 4, borderBottomColor: textoColor }}>
                                    <View style={{ width: 24, height: 3, backgroundColor: textoColor, borderRadius: 2 }} />
                                  </View>
                                </>
                              ) : (
                                <TouchableOpacity
                                  activeOpacity={0.85}
                                  onPress={enterEditEvalWeb}
                                  style={{ flex: 1, padding: 2 }}
                                >
                                  <TextoBloqueVista
                                    texto={textoEval} cuenta={cuentaEval}
                                    color={textoColor}
                                    lineas={Math.max(1, Math.floor((height - 4) / BLOCK_LINE_H))}
                                    fuente={BLOCK_FONT}
                                  />
                                </TouchableOpacity>
                              )}
                            </View>
                          );
                        }

                        // ── Móvil: LongPress activa drag, PanGestureHandler va DENTRO del View ──
                        return (
                          <LongPressGestureHandler
                            key={ev.id}
                            minDurationMs={500}
                            enabled={evalEnDrag === null && cardEnEdicion === null}
                            onHandlerStateChange={(lpe: LongPressGestureHandlerStateChangeEvent) => {
                              if (lpe.nativeEvent.state === State.ACTIVE) {
                                setEvalEnDrag(ev.id);
                                cardRefs.current.get(ev.id)?.measureInWindow((cx, cy) => {
                                  ghostOriginRef.current = { x: cx, y: cy };
                                  const blockTopInGrid = (horaI - horaInicioRef.current) * PX_POR_MIN;
                                  const prevColsWidth = dayColWidthsRef.current
                                    .slice(0, diaIdx)
                                    .reduce((s, w) => s + w, 0);
                                  gridAreaTopRef.current = cy - blockTopInGrid + vScrollOffRef.current;
                                  outerOriginRef.current = {
                                    x: cx - (TIME_COL_W + prevColsWidth + 1) + hScrollOffRef.current,
                                    y: outerOriginRef.current.y,
                                  };
                                  evalDragDataRef.current = {
                                    fondoColor, textoColor, labelBloque, height,
                                    horaI, duracion, tieneHoraFin: ev.horaFin !== undefined, fecha: ev.fecha!,
                                    salon: ev.salon, materiaId: ev.materia.id,
                                  };
                                });
                              }
                            }}
                          >
                            <View
                              ref={(el) => { if (el) cardRefs.current.set(ev.id, el as View); else cardRefs.current.delete(ev.id); }}
                              style={{
                                position: 'absolute', top, height,
                                left: evalLeft, width: evalWidth,
                                backgroundColor: fondoColor,
                                borderRadius: 3,
                                borderWidth: esEnDrag ? 2 : 1.5,
                                borderColor: textoColor,
                                borderStyle: 'dashed',
                                overflow: 'hidden',
                                zIndex: esEnDrag ? 100 : 1,
                                opacity: esEnDrag && ghostPos ? 0.3 : 1,
                              }}>
                              {esEnDrag ? (
                                <>
                                  {/* Handle superior — resize horaI */}
                                  <PanGestureHandler
                                    onBegan={() => {
                                      resizeStartRef.current = { horaInicio: horaI, horaFin: horaF };
                                    }}
                                    onGestureEvent={(e: PanGestureHandlerGestureEvent) => {
                                      if (!resizeStartRef.current) return;
                                      const deltaMin    = e.nativeEvent.translationY / PX_POR_MIN;
                                      const nuevoInicio = ajustarAPaso(resizeStartRef.current.horaInicio + deltaMin);
                                      const maxInicio   = resizeStartRef.current.horaFin - DURACION_MIN_BLOQUE;
                                      setDraftEval({ id: ev.id, horaI: Math.max(horaInicioRef.current, Math.min(nuevoInicio, maxInicio)), horaF: resizeStartRef.current.horaFin });
                                    }}
                                    onEnded={() => {
                                      const draft = draftEvalRef.current;
                                      if (draft && draft.id === ev.id) persistirEval(ev.fecha!, draft.horaI, draft.horaF);
                                      setDraftEval(null);
                                      resizeStartRef.current = null;
                                    }}
                                    onFailed={() => { setDraftEval(null); resizeStartRef.current = null; }}
                                    onCancelled={() => { setDraftEval(null); resizeStartRef.current = null; }}
                                  >
                                    <View style={{ height: altoAsa(height, 'arriba'), alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderTopWidth: Math.min(4, altoAsa(height, 'arriba')), borderTopColor: textoColor }}>
                                      <View style={{ width: 24, height: 3, backgroundColor: textoColor, borderRadius: 2 }} />
                                    </View>
                                  </PanGestureHandler>

                                  {/* Zona central — drag para mover + doble tap edición rápida */}
                                  <TapGestureHandler
                                    numberOfTaps={2}
                                    onHandlerStateChange={(e: TapGestureHandlerStateChangeEvent) => {
                                      if (e.nativeEvent.state === State.ACTIVE) {
                                        setGhostPos(null); // limpiar ghost residual del onBegan del pan
                                        const fecha = ev.fecha ?? '';
                                        const [, mesStr, diaStr] = fecha.split('-');
                                        setModalEdicionRapida({ bloqueId: ev.id, tipo: 'eval', materiaId: ev.materia.id });
                                        setModalFechaStr(diaStr && mesStr ? `${diaStr.replace(/^0/, '')}/${mesStr.replace(/^0/, '')}` : '');
                                        setModalSalonStr(ev.salon ?? '');
                                      }
                                    }}
                                  >
                                  <PanGestureHandler
                                    activeOffsetX={[-10, 10]}
                                    activeOffsetY={[-10, 10]}
                                    onBegan={() => {
                                      if (!ghostOriginRef.current) return;
                                      setGhostPos({
                                        x: ghostOriginRef.current.x - outerOriginRef.current.x,
                                        y: ghostOriginRef.current.y - outerOriginRef.current.y,
                                        w: colW - 2,
                                        h: height,
                                      });
                                    }}
                                    onGestureEvent={(e: PanGestureHandlerGestureEvent) => {
                                      const origin = ghostOriginRef.current;
                                      if (!origin) return;
                                      setGhostPos(prev => prev ? {
                                        x: origin.x - outerOriginRef.current.x + e.nativeEvent.translationX,
                                        y: origin.y - outerOriginRef.current.y + e.nativeEvent.translationY,
                                        w: prev.w,
                                        h: prev.h,
                                      } : prev);
                                    }}
                                    onEnded={(e) => {
                                      const ne = e.nativeEvent as unknown as PanGestureHandlerEventPayload;
                                      const ghostTopY = (ghostOriginRef.current?.y ?? 0) + ne.translationY;
                                      const { fecha: destFecha, horaInicio: nuevoInicio } = calcularDestino(ne.absoluteX, ghostTopY, ev.horaFin !== undefined ? duracion : 0);
                                      persistirEval(destFecha, nuevoInicio, ev.horaFin !== undefined ? nuevoInicio + duracion : undefined);
                                      ghostOriginRef.current   = null;
                                      evalDragDataRef.current  = null;
                                      persistirEvalRef.current = null;
                                      requestAnimationFrame(() => {
                                        setEvalEnDrag(null);
                                        setGhostPos(null);
                                      });
                                    }}
                                    onFailed={() => { ghostOriginRef.current = null; evalDragDataRef.current = null; persistirEvalRef.current = null; requestAnimationFrame(() => { setEvalEnDrag(null); setGhostPos(null); }); }}
                                    onCancelled={() => { ghostOriginRef.current = null; evalDragDataRef.current = null; persistirEvalRef.current = null; requestAnimationFrame(() => { setEvalEnDrag(null); setGhostPos(null); }); }}
                                  >
                                    <View style={{ flex: 1, padding: 2 }}>
                                      <TextoBloqueVista
                                        texto={textoEval} cuenta={cuentaEval}
                                        color={textoColor}
                                        lineas={Math.max(1, Math.floor((height - 36) / BLOCK_LINE_H))}
                                        fuente={BLOCK_FONT}
                                      />
                                    </View>
                                  </PanGestureHandler>
                                  </TapGestureHandler>

                                  {/* Handle inferior — resize horaF */}
                                  <PanGestureHandler
                                    onBegan={() => {
                                      resizeStartRef.current = { horaInicio: horaI, horaFin: horaF };
                                    }}
                                    onGestureEvent={(e: PanGestureHandlerGestureEvent) => {
                                      if (!resizeStartRef.current) return;
                                      const deltaMin = e.nativeEvent.translationY / PX_POR_MIN;
                                      const nuevaFin = ajustarAPaso(resizeStartRef.current.horaFin + deltaMin);
                                      const minFin   = resizeStartRef.current.horaInicio + DURACION_MIN_BLOQUE;
                                      setDraftEval({ id: ev.id, horaI: resizeStartRef.current.horaInicio, horaF: Math.min(horaFinRef.current, Math.max(nuevaFin, minFin)) });
                                    }}
                                    onEnded={() => {
                                      const draft = draftEvalRef.current;
                                      if (draft && draft.id === ev.id) persistirEval(ev.fecha!, draft.horaI, draft.horaF);
                                      setDraftEval(null);
                                      resizeStartRef.current = null;
                                    }}
                                    onFailed={() => { setDraftEval(null); resizeStartRef.current = null; }}
                                    onCancelled={() => { setDraftEval(null); resizeStartRef.current = null; }}
                                  >
                                    <View style={{ height: altoAsa(height, 'abajo'), alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderBottomWidth: 4, borderBottomColor: textoColor }}>
                                      <View style={{ width: 24, height: 3, backgroundColor: textoColor, borderRadius: 2 }} />
                                    </View>
                                  </PanGestureHandler>
                                </>
                              ) : (
                                <TapGestureHandler
                                  numberOfTaps={2}
                                  onHandlerStateChange={(e: TapGestureHandlerStateChangeEvent) => {
                                    if (e.nativeEvent.state === State.ACTIVE) {
                                      const fecha = ev.fecha ?? '';
                                      const [, mesStr, diaStr] = fecha.split('-');
                                      setModalEdicionRapida({ bloqueId: ev.id, tipo: 'eval', materiaId: ev.materia.id });
                                      setModalFechaStr(diaStr && mesStr ? `${diaStr.replace(/^0/, '')}/${mesStr.replace(/^0/, '')}` : '');
                                      setModalSalonStr(ev.salon ?? '');
                                    }
                                  }}
                                >
                                  <View style={{ flex: 1, padding: 2 }}>
                                    <TextoBloqueVista
                                      texto={textoEval} cuenta={cuentaEval}
                                      color={textoColor}
                                      lineas={Math.max(1, Math.floor((height - 4) / BLOCK_LINE_H))}
                                      fuente={BLOCK_FONT}
                                    />
                                  </View>
                                </TapGestureHandler>
                              )}
                            </View>
                          </LongPressGestureHandler>
                        );
                      })}
                  </View>
                );
              })}
            </View>
          </ScrollView>
        </Animated.ScrollView>
      </View>
      </View>

      <Modal visible={modalExport} transparent animationType="fade" onRequestClose={() => cerrarModal()}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Cerrar" style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: Platform.OS === 'web' ? 'center' : 'flex-end', alignItems: Platform.OS === 'web' ? 'center' : 'stretch', padding: Platform.OS === 'web' ? 24 : 0 }} activeOpacity={1} onPress={() => cerrarModal()}>
          <TouchableOpacity activeOpacity={1} onPress={() => {}} style={{ backgroundColor: tema.superficie, borderRadius: Platform.OS === 'web' ? 16 : 0, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 16, paddingBottom: Platform.OS !== 'web' ? 16 + safeBottomModal : 16, maxHeight: '80%', width: Platform.OS === 'web' ? '100%' : undefined, maxWidth: Platform.OS === 'web' ? 520 : undefined }}>
            <Text style={{ color: tema.texto, fontWeight: '700', fontSize: 16, marginBottom: 4 }}>
              Exportar horarios
            </Text>
            <Text style={{ color: tema.textoSecundario, fontSize: 12, marginBottom: 12 }}>
              {formatoExport === 'ics' ? 'Seleccioná las materias a incluir en el calendario' : 'Seleccioná las materias a incluir en el JSON'}
            </Text>

            {/* Formato */}
            <View style={{ flexDirection: 'row', borderRadius: 8, borderWidth: 1, borderColor: tema.acentoLineas ?? tema.acento, overflow: 'hidden', marginBottom: 10 }}>
              {([['json', 'JSON'], ['ics', 'Calendario (.ics)']] as const).map(([f, etiqueta]) => {
                const activo = formatoExport === f;
                return (
                  <TouchableOpacity
                    key={f}
                    onPress={() => setFormatoExport(f)}
                    accessibilityRole="button"
                    {...estadoA11y({ selected: activo })}
                    style={{ flex: 1, paddingVertical: 8, alignItems: 'center', backgroundColor: activo ? (tema.acentoFondo ?? tema.acento) : 'transparent' }}
                  >
                    <Text style={{ fontSize: 13, fontWeight: '600', color: activo ? tema.sobreAcento : tema.textoSecundario }}>{etiqueta}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {formatoExport === 'ics' && (
              <View style={{ marginBottom: 12 }}>
                <TouchableOpacity
                  onPress={() => setIcsIncluirEvaluaciones(v => !v)}
                  accessibilityRole="switch"
                  {...estadoA11y({ checked: icsIncluirEvaluaciones })}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
                >
                  <View style={{
                    width: 34, height: 20, borderRadius: 10, padding: 2,
                    backgroundColor: icsIncluirEvaluaciones ? (tema.acentoFondo ?? tema.acento) : rielApagado(tema.borde),
                    alignItems: icsIncluirEvaluaciones ? 'flex-end' : 'flex-start',
                  }}>
                    <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: icsIncluirEvaluaciones ? textoSobre(tema.acentoFondo ?? tema.acento) : '#fff' }} />
                  </View>
                  <Text style={{ color: tema.texto, fontSize: 13 }}>Incluir evaluaciones</Text>
                </TouchableOpacity>
                <Text style={{ color: tema.textoSecundario, fontSize: 11, marginTop: 4 }}>
                  Para Google Calendar, Outlook o Apple Calendar.
                </Text>
              </View>
            )}

            {/* Seleccionar todas */}
            <TouchableOpacity
              onPress={toggleTodas}
              style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12, gap: 8 }}>
              <View style={{
                width: 20, height: 20, borderRadius: 4, borderWidth: 2, borderColor: tema.acentoLineas ?? tema.acento,
                backgroundColor: seleccionadas.size === materias.length ? (tema.acentoFondo ?? tema.acento) : undefined,
                alignItems: 'center', justifyContent: 'center',
              }}>
                {seleccionadas.size === materias.length && <Text style={{ color: tema.sobreAcento, fontSize: 12 }}>✓</Text>}
              </View>
              <Text style={{ color: tema.texto, fontWeight: '600' }}>
                {seleccionadas.size === materias.length ? 'Deseleccionar todas' : 'Seleccionar todas'}
              </Text>
            </TouchableOpacity>

            {/* Lista de materias */}
            <ScrollView style={{ maxHeight: 300 }}>
              {materias.map(m => (
                <TouchableOpacity
                  key={m.id}
                  onPress={() => toggleMateria(m.id)}
                  style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8,
                    borderBottomWidth: 1, borderBottomColor: tema.borde, gap: 10 }}>
                  <View style={{
                    width: 20, height: 20, borderRadius: 4, borderWidth: 2, borderColor: tema.acentoLineas ?? tema.acento,
                    backgroundColor: seleccionadas.has(m.id) ? (tema.acentoFondo ?? tema.acento) : undefined,
                    alignItems: 'center', justifyContent: 'center',
                  }}>
                    {seleccionadas.has(m.id) && <Text style={{ color: tema.sobreAcento, fontSize: 12 }}>✓</Text>}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: tema.texto, fontSize: 13 }}>{m.nombre}</Text>
                    <Text style={{ color: tema.textoSecundario, fontSize: 10 }}>
                      {contar((m.bloques ?? []).length, 'bloque', 'bloques')}
                    </Text>
                  </View>
                </TouchableOpacity>
              ))}
            </ScrollView>

            {/* Preview JSON */}
            {seleccionadas.size > 0 && (
              <ScrollView horizontal style={{ marginTop: 10, backgroundColor: tema.tarjeta, borderRadius: 6, padding: 8, maxHeight: 80 }}>
                <Text style={{ color: tema.textoSecundario, fontSize: 9, fontFamily: 'monospace' }} numberOfLines={5}>
                  {(() => {
                    const elegidas = materias.filter(m => seleccionadas.has(m.id));
                    const j = formatoExport === 'ics'
                      ? generarICS(elegidas, { incluirEvaluaciones: icsIncluirEvaluaciones, nombresTipo: nombresTipoDe(config), perfil: useStore.getState().perfilActivoId })
                      : exportarJSONMultiMateria(elegidas);
                    return j.length > 300 ? j.slice(0, 300) + '…' : j;
                  })()}
                </Text>
              </ScrollView>
            )}

            {/* Botones */}
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
              <TouchableOpacity
                onPress={() => cerrarModal()}
                style={{ flex: 1, padding: 10, backgroundColor: tema.tarjeta, borderRadius: 8, alignItems: 'center' }}>
                <Text style={{ color: tema.textoSecundario }}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={copiarSeleccionadas}
                disabled={seleccionadas.size === 0}
                style={{ flex: 1, padding: 10,
                  backgroundColor: seleccionadas.size > 0 ? tema.tarjeta : tema.tarjeta,
                  borderRadius: 8, alignItems: 'center',
                  borderWidth: 1, borderColor: seleccionadas.size > 0 ? (tema.acentoLineas ?? tema.acento) : tema.borde }}>
                <Text style={{ color: seleccionadas.size > 0 ? (tema.acentoTexto ?? tema.acento) : tema.textoSecundario, fontWeight: '600' }}>
                  📋 Copiar
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={exportarSeleccionadas}
                disabled={seleccionadas.size === 0}
                style={{ flex: 1, padding: 10, backgroundColor: seleccionadas.size > 0 ? (tema.acentoFondo ?? tema.acento) : tema.tarjeta,
                  borderRadius: 8, alignItems: 'center' }}>
                <Text style={{ color: tema.sobreAcento, fontWeight: '700' }}>
                  ↑ Exportar
                </Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Modal Datos — punto de entrada unificado para Importar/Exportar */}
      <Modal visible={modalDatos} transparent animationType="fade" onRequestClose={() => setModalDatos(false)}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Cerrar" style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: Platform.OS === 'web' ? 'center' : 'flex-end', alignItems: Platform.OS === 'web' ? 'center' : 'stretch', padding: Platform.OS === 'web' ? 24 : 0 }} activeOpacity={1} onPress={() => setModalDatos(false)}>
          <TouchableOpacity activeOpacity={1} onPress={() => {}} style={{ backgroundColor: tema.superficie, borderRadius: Platform.OS === 'web' ? 16 : 0, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 20, paddingBottom: Platform.OS !== 'web' ? 20 + safeBottomModal : 20, width: Platform.OS === 'web' ? '100%' : undefined, maxWidth: Platform.OS === 'web' ? 400 : undefined }}>
            <Text style={{ color: tema.texto, fontWeight: '700', fontSize: 16, marginBottom: 16 }}>
              Datos de horario
            </Text>
            <TouchableOpacity
              onPress={() => { setModalDatos(false); if (sinMateriasAviso()) return; resetImport(); setModalImport(true); }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14,
                backgroundColor: tema.tarjeta, borderRadius: 10, marginBottom: 10 }}>
              <Text style={{ fontSize: 22 }}>📥</Text>
              <View>
                <Text style={{ color: tema.texto, fontWeight: '600', fontSize: 14 }}>Importar</Text>
                <Text style={{ color: tema.textoSecundario, fontSize: 11 }}>Texto, CSV, JSON o ICS</Text>
              </View>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => { setModalDatos(false); if (sinMateriasAviso()) return; setSeleccionadas(new Set(materias.map(m => m.id))); setModalExport(true); }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14,
                backgroundColor: tema.tarjeta, borderRadius: 10, marginBottom: 10 }}>
              <Text style={{ fontSize: 22 }}>📤</Text>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ color: tema.texto, fontWeight: '600', fontSize: 14 }}>Exportar</Text>
                <Text style={{ color: tema.textoSecundario, fontSize: 11 }}>Como archivo JSON o para tu calendario (.ics)</Text>
              </View>
            </TouchableOpacity>
            <TouchableOpacity
              ref={ancla('compartir-horario')}
              onPress={abrirImagen}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14,
                backgroundColor: tema.tarjeta, borderRadius: 10, marginBottom: 16 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: tema.texto, fontWeight: '600', fontSize: 14 }}>Compartir como imagen</Text>
                <Text style={{ color: tema.textoSecundario, fontSize: 11 }}>{tituloSemana(fechasImagen)}</Text>
              </View>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setModalDatos(false)}
              style={{ padding: 12, backgroundColor: tema.tarjeta, borderRadius: 8, alignItems: 'center' }}>
              <Text style={{ color: tema.textoSecundario }}>Cancelar</Text>
            </TouchableOpacity>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {semanaImagen && datosImagen && (
        <CompartirImagenModal
          visible
          titulo="Compartir horario"
          nombreArchivo={`horario-${semanaImagen[0]}`}
          ancho={ANCHO_IMAGEN}
          alto={datosImagen.alto}
          descripcion={`Horario. ${tituloSemana(semanaImagen)}`}
          dibujo={<ImagenHorario datos={datosImagen} subtitulo={tituloSemana(semanaImagen)} tema={tema} />}
          onCerrar={() => setSemanaImagen(null)}
        />
      )}

      {/* Modal importar — multi-formato */}
      <Modal visible={modalImport} transparent animationType="fade" onRequestClose={() => { setModalImport(false); resetImport(); }}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Cerrar" style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)',
          justifyContent: Platform.OS === 'web' ? 'center' : 'flex-end',
          alignItems: Platform.OS === 'web' ? 'center' : 'stretch',
          padding: Platform.OS === 'web' ? 24 : 0 }} activeOpacity={1} onPress={() => { setModalImport(false); resetImport(); }}>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ flexGrow: 1, justifyContent: Platform.OS === 'web' ? 'center' : 'flex-end' }}
          >
            <TouchableOpacity activeOpacity={1} onPress={() => {}} style={{ backgroundColor: tema.superficie, borderRadius: Platform.OS === 'web' ? 16 : 0,
              borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 20,
              paddingBottom: Platform.OS !== 'web' ? 20 + safeBottomModal : 20,
              width: Platform.OS === 'web' ? '100%' : undefined,
              maxWidth: Platform.OS === 'web' ? 540 : undefined }}>

              {/* ── Menú principal: elegir formato ── */}
              {modoImportHorario === 'menu' && (
                <>
                  <Text style={{ color: tema.texto, fontWeight: '700', fontSize: 16, marginBottom: 12 }}>
                    Importar horarios
                  </Text>
                  {([
                    { key: 'texto' as const, emoji: '📋', label: 'Pegar texto',   desc: 'Tabla separada por tab, coma o punto y coma' },
                    { key: 'csv'   as const, emoji: '📄', label: 'Archivo CSV',   desc: 'Columnas: fecha, inicio, fin, tipo' },
                    { key: 'json'  as const, emoji: '{ }', label: 'Archivo JSON', desc: 'JSON de materia(s) exportado desde Cursus' },
                    { key: 'ics'   as const, emoji: '📅', label: 'Archivo ICS',   desc: 'Google Calendar, Outlook, etc.' },
                  ] as const).map(({ key, emoji, label, desc }) => (
                    <TouchableOpacity key={key} onPress={() => setModoImportHorario(key)}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14,
                        backgroundColor: tema.tarjeta, borderRadius: 10, marginBottom: 10 }}>
                      <Text style={{ color: tema.texto, fontSize: 20, width: 28, textAlign: 'center' }}>{emoji}</Text>
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: tema.texto, fontWeight: '600', fontSize: 14 }}>{label}</Text>
                        <Text style={{ color: tema.textoSecundario, fontSize: 11 }}>{desc}</Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                  <TouchableOpacity
                    onPress={() => { setModalImport(false); resetImport(); }}
                    style={{ padding: 12, backgroundColor: tema.tarjeta, borderRadius: 8, alignItems: 'center', marginTop: 4 }}>
                    <Text style={{ color: tema.textoSecundario }}>Cancelar</Text>
                  </TouchableOpacity>
                </>
              )}

              {/* ── JSON: multi-materia (comportamiento original) ── */}
              {modoImportHorario === 'json' && (
                <>
                  <Text style={{ color: tema.texto, fontWeight: '700', fontSize: 16, marginBottom: 8 }}>
                    Importar JSON multi-materia
                  </Text>
                  <Text style={{ color: tema.textoSecundario, fontSize: 13, marginBottom: 16 }}>
                    Seleccioná un archivo .json con el formato{' '}
                    <Text style={{ color: tema.texto }}>{'{ "materias": [...] }'}</Text>.
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <TouchableOpacity onPress={() => setModoImportHorario('menu')}
                      style={{ flex: 1, padding: 12, backgroundColor: tema.tarjeta, borderRadius: 8, alignItems: 'center' }}>
                      <Text style={{ color: tema.textoSecundario }}>← Volver</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={async () => {
                        try {
                          const texto = await leerArchivo(['application/json', '*/*']);
                          if (!texto) return;
                          const importadas = parsearJSONMultiMateria(texto);
                          const { guardarMateria: gm, materias: mats } = useStore.getState();
                          const { cambiadas, encontradas, sinMateria } = repartirHorarios(mats, importadas);
                          cambiadas.forEach(gm);
                          setModalImport(false); resetImport();
                          const falta = avisoSinCursar(sinCursarDe(cambiadas.map(m => m.id)), getLabel('cursando'));
                          const hechas = `Se importó el horario de ${encontradas} materia${encontradas !== 1 ? 's' : ''}.${falta && `\n\n${falta}`}`;
                          if (sinMateria.length === 0 && cambiadas.length === 0) showAviso('No hay nada nuevo', 'Esas clases ya estaban en el horario.');
                          else if (sinMateria.length === 0) falta ? showAlert('Importado', hechas) : showAviso('Importado', hechas);
                          else showAlert(
                            encontradas > 0 ? 'Importado en parte' : 'No se importó nada',
                            `${encontradas > 0 ? `${hechas}\n\n` : ''}No están en tu carrera con ese nombre: ${sinMateria.join(', ')}.`,
                          );
                        } catch (e: any) { showAlert('Error al importar', e.message); }
                      }}
                      style={{ flex: 2, padding: 12, backgroundColor: tema.acentoFondo ?? tema.acento, borderRadius: 8, alignItems: 'center' }}>
                      <Text style={{ color: tema.sobreAcento, fontWeight: '700' }}>📂 Abrir archivo</Text>
                    </TouchableOpacity>
                  </View>
                </>
              )}

              {/* ── Selector de materia(s) — para texto / csv / ics ── */}
              {(modoImportHorario === 'texto' || modoImportHorario === 'csv' || modoImportHorario === 'ics') && !importMateriaConfirmada && (
                <>
                  <Text style={{ color: tema.texto, fontWeight: '700', fontSize: 16, marginBottom: 4 }}>
                    ¿A qué materia(s) importar?
                  </Text>
                  <Text style={{ color: tema.textoSecundario, fontSize: 12, marginBottom: 12 }}>
                    Los bloques se agregarán a las materias seleccionadas
                  </Text>
                  <ScrollView style={{ maxHeight: 240, marginBottom: 12 }} nestedScrollEnabled>
                    {materias.map(m => (
                      <TouchableOpacity key={m.id}
                        onPress={() => setImportMateriasSelec(prev => {
                          const s = new Set(prev);
                          s.has(m.id) ? s.delete(m.id) : s.add(m.id);
                          return s;
                        })}
                        style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10,
                          borderBottomWidth: 1, borderBottomColor: tema.borde, gap: 10 }}>
                        <View style={{ width: 20, height: 20, borderRadius: 4, borderWidth: 2,
                          borderColor: importMateriasSelec.has(m.id) ? (tema.acentoLineas ?? tema.acento) : tema.borde,
                          backgroundColor: importMateriasSelec.has(m.id) ? (tema.acentoFondo ?? tema.acento) : 'transparent',
                          alignItems: 'center', justifyContent: 'center' }}>
                          {importMateriasSelec.has(m.id) && <Text style={{ color: tema.sobreAcento, fontSize: 12 }}>✓</Text>}
                        </View>
                        <Text style={{ color: tema.texto, fontSize: 14 }}>{m.nombre}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <TouchableOpacity onPress={() => setModoImportHorario('menu')}
                      style={{ flex: 1, padding: 12, backgroundColor: tema.tarjeta, borderRadius: 8, alignItems: 'center' }}>
                      <Text style={{ color: tema.textoSecundario }}>← Volver</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => {
                        if (importMateriasSelec.size === 0) {
                          showAviso('Sin materias', 'Seleccioná al menos una materia.');
                          return;
                        }
                        setImportMateriaConfirmada(true);
                      }}
                      disabled={importMateriasSelec.size === 0}
                      style={{ flex: 2, padding: 12,
                        backgroundColor: importMateriasSelec.size > 0 ? (tema.acentoFondo ?? tema.acento) : tema.tarjeta,
                        borderRadius: 8, alignItems: 'center' }}>
                      <Text style={{ color: tema.sobreAcento, fontWeight: '700' }}>
                        Continuar ({importMateriasSelec.size})
                      </Text>
                    </TouchableOpacity>
                  </View>
                </>
              )}

              {/* ── Panel: texto ── */}
              {modoImportHorario === 'texto' && importMateriaConfirmada && (
                <>
                  <Text style={{ color: tema.texto, fontWeight: '700', fontSize: 16, marginBottom: 8 }}>
                    Pegar texto — {materiasTxt(importMateriasSelec.size)}
                  </Text>
                  <TouchableOpacity
                    onPress={() => setImportAcordeon(v => !v)}
                    style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
                      backgroundColor: tema.tarjeta, borderRadius: 6, padding: 8, marginBottom: 8 }}>
                    <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 12 }}>¿Cómo formatear?</Text>
                    <Text style={{ color: tema.acentoTexto ?? tema.acento }}>{importAcordeon ? '▲' : '▼'}</Text>
                  </TouchableOpacity>
                  {importAcordeon && (
                    <View style={{ backgroundColor: tema.tarjeta, borderRadius: 6, padding: 10, marginBottom: 8 }}>
                      <Text style={{ color: tema.textoSecundario, fontSize: 10 }}>
                        Columnas separadas por tab, coma o punto y coma:{'\n'}
                        fecha · hora_inicio · hora_fin · tipo (opcional)
                      </Text>
                      <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                        <TouchableOpacity
                          onPress={async () => {
                            try { await compartirArchivo('ejemplo.csv', generarEjemploTexto(), 'text/csv'); }
                            catch (e: any) { showAlert('Error', e.message); }
                          }}
                          style={{ flex: 1, backgroundColor: tema.acentoFondo ?? tema.acento, borderRadius: 6, padding: 7, alignItems: 'center' }}>
                          <Text style={{ color: tema.sobreAcento, fontSize: 11 }}>⬇ Descargar</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => copiarConAviso(generarEjemploTexto())}
                          style={{ flex: 1, backgroundColor: tema.fondo, borderRadius: 6, padding: 7, alignItems: 'center',
                            borderWidth: 1, borderColor: tema.acentoLineas ?? tema.acento }}>
                          <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 11 }}>📋 Copiar</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}
                  <TextInput
                    accessibilityLabel="Horarios para importar"
                    style={{ backgroundColor: tema.tarjeta, color: tema.texto, borderRadius: 8,
                      padding: 10, height: 120, textAlignVertical: 'top', fontSize: 11,
                      fontFamily: 'monospace', marginBottom: 10 }}
                    multiline
                    placeholder={'fecha\tinicio\tfin\ttipo\n15/03/2026\t08:00\t10:00\tTeorica'}
                    placeholderTextColor={tema.textoSecundario}
                    value={importTexto}
                    onChangeText={v => {
                      setImportTexto(v);
                      if (v.trim()) setImportFilas(parsearCSV(v));
                      else setImportFilas([]);
                    }}
                  />
                  {importFilas.length > 0 && (
                    <View style={{ marginBottom: 8 }}>
                      {filasDeVistaPrevia(importFilas).map((f, i) => (
                        <Text key={i} style={{ color: f.error ? '#F44336' : tema.textoSecundario, fontSize: 10 }}>
                          {f.error ? `❌ ${f.error}` : `✅ ${fmtFechaCorta(f.fecha!)} ${Math.floor(f.horaInicio!/60)}:${String(f.horaInicio!%60).padStart(2,'0')}–${Math.floor(f.horaFin!/60)}:${String(f.horaFin!%60).padStart(2,'0')} · ${labelDeTipo(f.tipo!)}`}
                        </Text>
                      ))}
                      {importFilas.length > filasDeVistaPrevia(importFilas).length && <Text style={{ color: tema.textoSecundario, fontSize: 10 }}>...y {importFilas.length - filasDeVistaPrevia(importFilas).length} más</Text>}
                    </View>
                  )}
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <TouchableOpacity onPress={() => { setImportMateriaConfirmada(false); setImportTexto(''); setImportFilas([]); }}
                      style={{ flex: 1, padding: 12, backgroundColor: tema.tarjeta, borderRadius: 8, alignItems: 'center' }}>
                      <Text style={{ color: tema.textoSecundario }}>← Volver</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => {
                        if (importFilas.every(f => f.error)) { showAviso('Sin datos', 'Pegá texto con al menos una fila válida.'); return; }
                        const bloques = bloquesDeFilas(importFilas);
                        const total = aplicarBloquesAMaterias(bloques, [...importMateriasSelec]);
                        setModalImport(false); resetImport();
                        avisarImportados(total, importFilas.filter(f => f.error).length, [...importMateriasSelec]);
                      }}
                      disabled={importFilas.filter(f => !f.error).length === 0}
                      style={{ flex: 2, padding: 12,
                        backgroundColor: importFilas.filter(f=>!f.error).length > 0 ? (tema.acentoFondo ?? tema.acento) : tema.tarjeta,
                        borderRadius: 8, alignItems: 'center' }}>
                      <Text style={{ color: tema.sobreAcento, fontWeight: '700' }}>
                        Importar {contar(importFilas.filter(f=>!f.error).length, 'válido', 'válidos')}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </>
              )}

              {/* ── Panel: CSV ── */}
              {modoImportHorario === 'csv' && importMateriaConfirmada && (
                <>
                  <Text style={{ color: tema.texto, fontWeight: '700', fontSize: 16, marginBottom: 8 }}>
                    Importar CSV — {materiasTxt(importMateriasSelec.size)}
                  </Text>
                  <TouchableOpacity
                    onPress={() => setImportAcordeon(v => !v)}
                    style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
                      backgroundColor: tema.tarjeta, borderRadius: 6, padding: 8, marginBottom: 8 }}>
                    <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 12 }}>¿Cómo armar el CSV?</Text>
                    <Text style={{ color: tema.acentoTexto ?? tema.acento }}>{importAcordeon ? '▲' : '▼'}</Text>
                  </TouchableOpacity>
                  {importAcordeon && (
                    <View style={{ backgroundColor: tema.tarjeta, borderRadius: 6, padding: 10, marginBottom: 8 }}>
                      <Text style={{ color: tema.textoSecundario, fontSize: 10 }}>
                        Columnas: fecha · hora_inicio · hora_fin · tipo (opcional){'\n'}
                        Separadores: coma, punto y coma o tab
                      </Text>
                      <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                        <TouchableOpacity
                          onPress={async () => { try { await compartirArchivo('ejemplo.csv', generarEjemploCSV(), 'text/csv'); } catch (e: any) { showAlert('Error', e.message); } }}
                          style={{ flex: 1, backgroundColor: tema.acentoFondo ?? tema.acento, borderRadius: 6, padding: 7, alignItems: 'center' }}>
                          <Text style={{ color: tema.sobreAcento, fontSize: 11 }}>⬇ Descargar</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => copiarConAviso(generarEjemploCSV())}
                          style={{ flex: 1, backgroundColor: tema.fondo, borderRadius: 6, padding: 7, alignItems: 'center',
                            borderWidth: 1, borderColor: tema.acentoLineas ?? tema.acento }}>
                          <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 11 }}>📋 Copiar</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}
                  {importFilas.length > 0 && (
                    <View style={{ marginBottom: 8 }}>
                      {filasDeVistaPrevia(importFilas).map((f, i) => (
                        <Text key={i} style={{ color: f.error ? '#F44336' : tema.textoSecundario, fontSize: 10 }}>
                          {f.error ? `❌ ${f.error}` : `✅ ${fmtFechaCorta(f.fecha!)} ${Math.floor(f.horaInicio!/60)}:${String(f.horaInicio!%60).padStart(2,'0')}–${Math.floor(f.horaFin!/60)}:${String(f.horaFin!%60).padStart(2,'0')} · ${labelDeTipo(f.tipo!)}`}
                        </Text>
                      ))}
                      {importFilas.length > filasDeVistaPrevia(importFilas).length && <Text style={{ color: tema.textoSecundario, fontSize: 10 }}>...y {importFilas.length - filasDeVistaPrevia(importFilas).length} más</Text>}
                    </View>
                  )}
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <TouchableOpacity onPress={() => { setImportMateriaConfirmada(false); setImportFilas([]); setImportAcordeon(false); }}
                      style={{ flex: 1, padding: 12, backgroundColor: tema.tarjeta, borderRadius: 8, alignItems: 'center' }}>
                      <Text style={{ color: tema.textoSecundario }}>← Volver</Text>
                    </TouchableOpacity>
                    {importFilas.length === 0 ? (
                      <TouchableOpacity
                        onPress={async () => {
                          try {
                            const texto = await leerArchivo(['text/csv', 'text/plain', '*/*']);
                            if (!texto) return;
                            setImportFilas(parsearCSV(texto));
                          } catch (e: any) { showAlert('Error', e.message); }
                        }}
                        style={{ flex: 2, padding: 12, backgroundColor: tema.acentoFondo ?? tema.acento, borderRadius: 8, alignItems: 'center' }}>
                        <Text style={{ color: tema.sobreAcento, fontWeight: '700' }}>📂 Abrir CSV</Text>
                      </TouchableOpacity>
                    ) : (
                      <TouchableOpacity
                        onPress={() => {
                          const bloques = bloquesDeFilas(importFilas);
                          const total = aplicarBloquesAMaterias(bloques, [...importMateriasSelec]);
                          setModalImport(false); resetImport();
                          avisarImportados(total, importFilas.filter(f => f.error).length, [...importMateriasSelec]);
                        }}
                        disabled={importFilas.filter(f => !f.error).length === 0}
                        style={{ flex: 2, padding: 12,
                          backgroundColor: importFilas.filter(f=>!f.error).length > 0 ? (tema.acentoFondo ?? tema.acento) : tema.tarjeta,
                          borderRadius: 8, alignItems: 'center' }}>
                        <Text style={{ color: tema.sobreAcento, fontWeight: '700' }}>
                          Importar {contar(importFilas.filter(f=>!f.error).length, 'válido', 'válidos')}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </>
              )}

              {/* ── Panel: ICS ── */}
              {modoImportHorario === 'ics' && importMateriaConfirmada && (
                <>
                  <Text style={{ color: tema.texto, fontWeight: '700', fontSize: 16, marginBottom: 8 }}>
                    Importar ICS — {materiasTxt(importMateriasSelec.size)}
                  </Text>
                  {importEventosICS.length === 0 ? (
                    <>
                      <Text style={{ color: tema.textoSecundario, fontSize: 13, marginBottom: 12 }}>
                        Importá un archivo .ics (Google Calendar, Outlook, etc.).{'\n'}
                        Los eventos que se repiten se agregan por N semanas, o hasta donde diga el calendario.
                      </Text>
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <TouchableOpacity onPress={() => { setImportMateriaConfirmada(false); }}
                          style={{ flex: 1, padding: 12, backgroundColor: tema.tarjeta, borderRadius: 8, alignItems: 'center' }}>
                          <Text style={{ color: tema.textoSecundario }}>← Volver</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={async () => {
                            try {
                              const texto = await leerArchivo(['text/calendar', '*/*']);
                              if (!texto) return;
                              const { eventos, avisos } = leerICS(texto);
                              if (eventos.length === 0) { showAlert('Sin clases', avisos.join('\n\n') || 'No se encontraron eventos en el archivo ICS.'); return; }
                              if (avisos.length > 0) showAlert('Revisá el calendario', avisos.join('\n\n'));
                              setImportEventosICS(eventos);
                            } catch (e: any) { showAlert('Error', e.message); }
                          }}
                          style={{ flex: 2, padding: 12, backgroundColor: tema.acentoFondo ?? tema.acento, borderRadius: 8, alignItems: 'center' }}>
                          <Text style={{ color: tema.sobreAcento, fontWeight: '700' }}>📂 Abrir ICS</Text>
                        </TouchableOpacity>
                      </View>
                    </>
                  ) : (
                    <>
                      <Text style={{ color: tema.texto, fontSize: 14, marginBottom: 12 }}>
                        {contar(importEventosICS.length, 'evento', 'eventos')} — {contar(importEventosICS.filter(e => e.esRecurrente).length, 'recurrente', 'recurrentes')}
                      </Text>
                      <Text style={{ color: tema.textoSecundario, fontSize: 12, marginBottom: 4 }}>Expandir recurrentes en semanas:</Text>
                      <TextInput
                        accessibilityLabel="Cuántas semanas expandir"
                        style={{ backgroundColor: tema.tarjeta, color: tema.texto, padding: 10, borderRadius: 8,
                          width: 80, marginBottom: 12 }}
                        keyboardType="numeric"
                        value={importSemanasICS}
                        onChangeText={setImportSemanasICS}
                      />
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <TouchableOpacity onPress={() => setImportEventosICS([])}
                          style={{ flex: 1, padding: 12, backgroundColor: tema.tarjeta, borderRadius: 8, alignItems: 'center' }}>
                          <Text style={{ color: tema.textoSecundario }}>← Volver</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => {
                            const semanas = parseInt(importSemanasICS, 10);
                            if (isNaN(semanas) || semanas < 1) { showAviso('Semanas inválidas', 'Ingresá un número mayor a 0.'); return; }
                            if (semanas > 52) { showAviso('Máximo 52 semanas permitidas'); return; }
                            const bloques = expandirEventosICS(importEventosICS, semanas, nombresTipoDe(config));
                            const total = aplicarBloquesAMaterias(bloques, [...importMateriasSelec]);
                            setModalImport(false); resetImport();
                            avisarImportados(total, importFilas.filter(f => f.error).length, [...importMateriasSelec]);
                          }}
                          style={{ flex: 2, padding: 12, backgroundColor: tema.acentoFondo ?? tema.acento, borderRadius: 8, alignItems: 'center' }}>
                          <Text style={{ color: tema.sobreAcento, fontWeight: '700' }}>Importar</Text>
                        </TouchableOpacity>
                      </View>
                    </>
                  )}
                </>
              )}

            </TouchableOpacity>
          </ScrollView>
        </TouchableOpacity>
      </Modal>

      {/* Modal Filtro de bloques */}
      <Modal visible={modalFiltro} transparent animationType="fade" onRequestClose={() => setModalFiltro(false)}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Cerrar" style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: Platform.OS === 'web' ? 'center' : 'flex-end', alignItems: Platform.OS === 'web' ? 'center' : 'stretch', padding: Platform.OS === 'web' ? 24 : 0 }} activeOpacity={1} onPress={() => setModalFiltro(false)}>
          <TouchableOpacity activeOpacity={1} onPress={() => {}} style={{ backgroundColor: tema.superficie, borderRadius: Platform.OS === 'web' ? 16 : 0, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 20, paddingBottom: Platform.OS !== 'web' ? 20 + safeBottomModal : 20, width: Platform.OS === 'web' ? '100%' : undefined, maxWidth: Platform.OS === 'web' ? 400 : undefined }}>
            <Text style={{ color: tema.texto, fontWeight: '700', fontSize: 16, marginBottom: 4 }}>
              Mostrar en horario
            </Text>
            <Text style={{ color: tema.textoSecundario, fontSize: 12, marginBottom: 16 }}>
              Solo aparecen los tipos que tenés cargados
            </Text>

            {tiposPresentes.length === 0 && (
              <Text style={{ color: tema.textoSecundario, fontSize: 13, textAlign: 'center', marginBottom: 16 }}>
                No hay bloques cargados en ninguna materia cursando.
              </Text>
            )}

            {tiposPresentes.map(tipo => {
              const oculto = (config.horarioFiltroOcultos ?? []).includes(tipo);
              return (
                <TouchableOpacity
                  key={tipo}
                  onPress={() => {
                    const actuales = config.horarioFiltroOcultos ?? [];
                    actualizarConfig({
                      horarioFiltroOcultos: oculto
                        ? actuales.filter(t => t !== tipo)
                        : [...actuales, tipo],
                    });
                  }}
                  style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12,
                    borderBottomWidth: 1, borderBottomColor: tema.borde, gap: 12 }}>
                  <View style={{
                    width: 22, height: 22, borderRadius: 4, borderWidth: 2, borderColor: tema.acentoLineas ?? tema.acento,
                    backgroundColor: !oculto ? (tema.acentoFondo ?? tema.acento) : undefined,
                    alignItems: 'center', justifyContent: 'center',
                  }}>
                    {!oculto && <Text style={{ color: tema.sobreAcento, fontSize: 13 }}>✓</Text>}
                  </View>
                  <Text style={{ color: tema.texto, fontSize: 14 }}>{labelDeTipo(tipo)}</Text>
                </TouchableOpacity>
              );
            })}

            {(config.horarioFiltroOcultarEvaluaciones || (config.horarioMostrarEvaluaciones && (evaluacionesConFecha.length > 0 || vista === 'mes'))) && (
              <>
                <View style={{ height: 1, backgroundColor: tema.borde, marginVertical: 8 }} />
                <TouchableOpacity
                  onPress={() => actualizarConfig({ horarioFiltroOcultarEvaluaciones: !config.horarioFiltroOcultarEvaluaciones })}
                  style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12, gap: 12 }}>
                  <View style={{
                    width: 22, height: 22, borderRadius: 4, borderWidth: 2, borderColor: tema.acentoLineas ?? tema.acento,
                    backgroundColor: !config.horarioFiltroOcultarEvaluaciones ? (tema.acentoFondo ?? tema.acento) : undefined,
                    alignItems: 'center', justifyContent: 'center',
                  }}>
                    {!config.horarioFiltroOcultarEvaluaciones && <Text style={{ color: tema.sobreAcento, fontSize: 13 }}>✓</Text>}
                  </View>
                  <Text style={{ color: tema.texto, fontSize: 14 }}>Evaluaciones</Text>
                </TouchableOpacity>
              </>
            )}

            <TouchableOpacity
              onPress={() => setModalFiltro(false)}
              style={{ marginTop: 16, padding: 12, backgroundColor: tema.acentoFondo ?? tema.acento, borderRadius: 8, alignItems: 'center' }}>
              <Text style={{ color: tema.sobreAcento, fontWeight: '700' }}>Listo</Text>
            </TouchableOpacity>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </View>
  );

  return (
    <>
    <View
      ref={outerViewRef}
      onLayout={() => {
        outerViewRef.current?.measureInWindow((x, y) => {
          outerOriginRef.current = { x, y };
        });
      }}
      style={{ flex: 1, backgroundColor: tema.fondo, ...fondoStyle }}
    >
      {hasImgBg && (
        <Animated.View
          style={{
            position: 'absolute', top: 0, left: 0,
            width: width, height: bgHeight,
            transform: [{ translateY: bgTranslateY }],
          }}
        >
          <TiledBackground uri={fondoPantalla!.valor} width={width} height={bgHeight} />
        </Animated.View>
      )}
      {innerContent}

      {/* Overlay tap-fuera: cancela modo edición bloques — solo móvil.
          En web el useEffect (pointerdown capture en document) maneja el clic fuera.
          El overlay con zIndex:50 bloquea los pointerdown del bloque en edición en web. */}
      {cardEnEdicion !== null && Platform.OS !== 'web' && (
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Cancelar edición del bloque"
          activeOpacity={1}
          onPress={() => {
            setCardEnEdicion(null);
            setDraftBloque(null);
            setGhostPos(null);
          }}
          style={{
            position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
            zIndex: 50,
          }}
        />
      )}

      {/* Overlay tap-fuera: cancela modo drag de evaluaciones — solo móvil */}
      {evalEnDrag !== null && Platform.OS !== 'web' && (
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Cancelar movimiento de la evaluación"
          activeOpacity={1}
          onPress={() => {
            setEvalEnDrag(null);
            setGhostPos(null);
            ghostOriginRef.current  = null;
            evalDragDataRef.current = null;
            persistirEvalRef.current = null;
          }}
          style={{
            position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
            zIndex: 50,
          }}
        />
      )}

      {/* Ghost card durante drag de evaluación */}
      {ghostPos && evalEnDrag && !cardEnEdicion && evalDragDataRef.current && (() => {
        const { fondoColor, textoColor, labelBloque } = evalDragDataRef.current!;
        return (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: ghostPos.y, left: ghostPos.x,
              width: ghostPos.w, height: ghostPos.h,
              zIndex: 999, opacity: 0.85,
              backgroundColor: fondoColor,
              borderRadius: 3,
              borderWidth: 1.5, borderColor: textoColor, borderStyle: 'dashed',
              padding: 2, overflow: 'hidden',
            }}
          >
            <Text style={{ color: textoColor, fontSize: 8, fontWeight: '700' }}>{labelBloque}</Text>
          </View>
        );
      })()}

      {/* Ghost card durante drag central */}
      {ghostPos && draftBloque && cardEnEdicion && (() => {
        const bloqueVis = draftBloque;
        const materia   = materiasEnCurso.find(m => m.bloques?.some(b => b.id === bloqueVis.id));
        if (!materia) return null;
        const { fondo, texto } = obtenerColorBloque(materia.id, bloqueVis.tipo);
        return (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top:  ghostPos.y,
              left: ghostPos.x,
              width:  ghostPos.w,
              height: ghostPos.h,
              zIndex: 999,
              opacity: 0.85,
              backgroundColor: fondo,
              borderRadius: 3,
              borderWidth: 2,
              borderColor: '#fff',
              padding: 2,
              overflow: 'hidden',
            }}
          >
            <Text style={{ color: texto, fontSize: 8, fontWeight: '700' }}>
              {textoBloque(materia.nombre, [sigla(bloqueVis.tipo), bloqueVis.salon]).unaLinea}
            </Text>
          </View>
        );
      })()}
    </View>

    {/* ── Modal de edición rápida (doble tap en móvil / clic derecho en escritorio) ── */}
    <Modal
      visible={modalEdicionRapida !== null}
      transparent
      animationType="fade"
      onRequestClose={() => setModalEdicionRapida(null)}
    >
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Cerrar"
        style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center' }}
        activeOpacity={1}
        onPress={() => setModalEdicionRapida(null)}
      >
        <Pressable onPress={() => {}}>
          <View ref={ancla('edicion-rapida')} collapsable={false} style={{ backgroundColor: tema.tarjeta, borderRadius: 12, width: 300, maxHeight: height - 24 }}>
          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ padding: 20 }} keyboardShouldPersistTaps="handled">
            <Text style={{ color: tema.texto, fontWeight: '700', fontSize: 15, marginBottom: 2 }}>
              Edición rápida
            </Text>
            <Text style={{ color: tema.textoSecundario, fontSize: 12, marginBottom: 12 }} numberOfLines={1}>
              {subtituloEdicionRapida}
            </Text>

            <View style={{ flexDirection: 'row', gap: 4, marginBottom: 12 }}>
              {(modalEdicionRapida?.tipo === 'regular'
                ? [{ id: 'descripcion', label: 'Descripción' }, { id: 'edicion', label: 'Edición' }]
                : [{ id: 'edicion', label: 'Edición' }, { id: 'nota', label: 'Nota' }]
              ).map(t => (
                <TouchableOpacity
                  accessibilityRole="button" {...estadoA11y({ selected: modalTab === t.id })}
                  key={t.id}
                  onPress={() => setModalTab(t.id as typeof modalTab)}
                  style={{
                    flex: 1, paddingVertical: 7, borderRadius: 8, alignItems: 'center',
                    backgroundColor: modalTab === t.id ? (tema.acentoFondo ?? tema.acento) : tema.fondo,
                  }}
                >
                  <Text style={{ color: modalTab === t.id ? tema.sobreAcento : tema.textoSecundario, fontSize: 13, fontWeight: '600' }}>
                    {t.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {modalEdicionRapida?.tipo === 'regular' && modalTab === 'descripcion' && (
              <>
                <Text style={{ color: tema.textoSecundario, fontSize: 12, marginBottom: 4 }}>Descripción (máx. 150)</Text>
                <TextInput
                  accessibilityLabel="Descripción"
                  style={{ backgroundColor: tema.fondo, color: tema.texto, padding: 8, borderRadius: 6, fontSize: 14, minHeight: 96, textAlignVertical: 'top' }}
                  value={modalDescStr}
                  onChangeText={setModalDescStr}
                  multiline
                  maxLength={150}
                  placeholder="Ej: Repaso del tema 3"
                  placeholderTextColor={tema.textoSecundario}
                />
                <Text style={{ color: tema.textoSecundario, fontSize: 11, textAlign: 'right', marginTop: 2 }}>
                  {modalDescStr.length} / 150
                </Text>
              </>
            )}

            {modalTab === 'edicion' && (
              <>
                <Text style={{ color: tema.textoSecundario, fontSize: 12, marginBottom: 4 }}>Día (DD/MM)</Text>
                <TextInput
                  accessibilityLabel="Día (DD/MM)"
                  style={{ backgroundColor: tema.fondo, color: tema.texto, padding: 8, borderRadius: 6, marginBottom: 12, fontSize: 14 }}
                  value={modalFechaStr}
                  onChangeText={v => {
                    setModalFechaStr(escribirFechaFiltro(v).slice(0, 5));
                  }}
                  placeholder="ej: 15/06"
                  placeholderTextColor={tema.textoSecundario}
                  keyboardType="numeric"
                  maxLength={5}
                />

                <Text style={{ color: tema.textoSecundario, fontSize: 12, marginBottom: 4 }}>Salón (opcional)</Text>
                <CampoSalon
                  style={{ backgroundColor: tema.fondo, color: tema.texto, padding: 8, borderRadius: 6, marginBottom: 12, fontSize: 14 }}
                  value={modalSalonStr}
                  onChangeText={setModalSalonStr}
                  placeholder="Ej: Aula 3"
                  placeholderTextColor={tema.textoSecundario}
                />

                {modalHora && (() => {
                  const item = modalEdicionRapida?.tipo === 'regular'
                    ? bloquesEstaSemana.find(x => x.id === modalEdicionRapida?.bloqueId)
                    : evaluacionesEstaSemana.find(x => x.id === modalEdicionRapida?.bloqueId);
                  const materiaItem = item?.materia;
                  return (
                    <View style={{ marginBottom: modalEdicionRapida?.tipo === 'regular' ? 12 : 4 }}>
                      <Text style={{ color: tema.textoSecundario, fontSize: 12, marginBottom: 4 }}>Horario</Text>
                      <SelectorHorario
                        plegado
                        inicio={modalHora.inicio}
                        fin={modalHora.fin}
                        onCambiar={setModalHora}
                        sugeridos={horariosSugeridos(
                          materiasEnCurso.find(m => m.id === materiaItem?.id)?.bloques ?? [],
                          t => sigla(t),
                        )}
                        ocupados={item?.fecha ? horariosOcupados(materias, item.fecha, modalEdicionRapida?.bloqueId) : []}
                        permiteSinFin={modalEdicionRapida?.tipo !== 'regular'}
                      />
                    </View>
                  );
                })()}

                {modalEdicionRapida?.tipo === 'regular' && (
                  <>
                    <Text style={{ color: tema.textoSecundario, fontSize: 12, marginBottom: 6 }}>Tipo de bloque</Text>
                    <View style={{ flexDirection: 'row', gap: 6, marginBottom: 4 }}>
                      {(['teorica', 'practica', 'otro'] as TipoBloque[]).map(t => (
                        <TouchableOpacity
                          accessibilityRole="button" {...estadoA11y({ selected: modalTipoBloque === t })}
                          key={t}
                          onPress={() => setModalTipoBloque(t)}
                          style={{
                            flex: 1, paddingVertical: 7, borderRadius: 6, alignItems: 'center',
                            backgroundColor: modalTipoBloque === t ? (tema.acentoFondo ?? tema.acento) : tema.fondo,
                          }}
                        >
                          <Text style={{ color: modalTipoBloque === t ? tema.sobreAcento : tema.textoSecundario, fontSize: 12, fontWeight: '600' }} numberOfLines={1}>
                            {labelDeTipo(t)}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </>
                )}
              </>
            )}

            {modalEdicionRapida?.tipo === 'eval' && modalTab === 'nota' && (
              <>
                <View style={{ flexDirection: 'row', gap: 6, marginBottom: 10 }}>
                  {(['numero', 'porcentaje'] as TipoNota[]).map(t => (
                    <TouchableOpacity
                      accessibilityRole="button" {...estadoA11y({ selected: modalTipoNota === t })}
                      key={t}
                      onPress={() => cambiarTipoNotaModal(t)}
                      style={{
                        flex: 1, paddingVertical: 7, borderRadius: 6, alignItems: 'center',
                        backgroundColor: modalTipoNota === t ? (tema.acentoFondo ?? tema.acento) : tema.fondo,
                      }}
                    >
                      <Text style={{ color: modalTipoNota === t ? tema.sobreAcento : tema.textoSecundario, fontSize: 12, fontWeight: '600' }}>
                        {t === 'numero' ? 'Número' : 'Porcentaje'}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                  <Text style={{ color: tema.textoSecundario, fontSize: 12 }}>Nota</Text>
                  <TextInput
                    accessibilityLabel="Nota"
                    style={{ backgroundColor: tema.fondo, color: tema.texto, padding: 8, borderRadius: 6, fontSize: 14, width: 70 }}
                    value={modalNotaStr}
                    onChangeText={v => setModalNotaStr(textoEditableDecimal(v, 4))}
                    keyboardType="decimal-pad"
                    placeholder="—"
                    placeholderTextColor={tema.textoSecundario}
                  />
                  {modalTipoNota === 'numero' ? (
                    <>
                      <Text style={{ color: tema.textoSecundario, fontSize: 12 }}>/ Máx</Text>
                      <TextInput
                        accessibilityLabel="Nota máxima"
                        style={{ backgroundColor: tema.fondo, color: tema.texto, padding: 8, borderRadius: 6, fontSize: 14, width: 70 }}
                        value={modalNotaMaxStr}
                        onChangeText={v => setModalNotaMaxStr(textoEditableDecimal(v, 4))}
                        keyboardType="decimal-pad"
                      />
                    </>
                  ) : (
                    <Text style={{ color: tema.textoSecundario, fontSize: 12 }}>%</Text>
                  )}
                </View>
                {notaAGuardar !== null && notaPrevia !== null && notaPrevia > notaAGuardar && (
                  <Text style={{ color: naranjaAviso(tema.superficie), fontSize: 12, marginBottom: 4 }}>
                    Pasa del máximo: se guarda {formatearDecimal(notaAGuardar, 4)}.
                  </Text>
                )}
                {aportePrevio !== null && evalEdicionRapida && (
                  <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 12 }}>
                    → Contribuye {formatearDecimal(aportePrevio, 2, 2)} de {formatearDecimal(evalEdicionRapida.peso, 2)}% a la nota final
                  </Text>
                )}
              </>
            )}

            <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
              <TouchableOpacity
                style={{ flex: 1, padding: 10, backgroundColor: tema.fondo, borderRadius: 8, alignItems: 'center' }}
                onPress={() => setModalEdicionRapida(null)}
              >
                <Text style={{ color: tema.textoSecundario }}>
                  Cancelar{Platform.OS === 'web' ? <Text style={{ fontSize: 11, opacity: 0.7 }}> · Esc</Text> : null}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={{ flex: 1, padding: 10, backgroundColor: tema.acentoFondo ?? tema.acento, borderRadius: 8, alignItems: 'center' }}
                onPress={guardarEdicionRapida}
              >
                <Text style={{ color: tema.sobreAcento, fontWeight: '600' }}>
                  Guardar{Platform.OS === 'web' ? <Text style={{ fontSize: 11, opacity: 0.8, fontWeight: '400' }}> · Enter</Text> : null}
                </Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity
              style={{ marginTop: 8, padding: 10, backgroundColor: '#F4433622', borderRadius: 8, alignItems: 'center', borderWidth: 1, borderColor: '#F44336' }}
              onPress={() => {
                if (!modalEdicionRapida) return;
                const { materias: mats } = useStore.getState();
                const { bloqueId } = modalEdicionRapida;
                setModalEdicionRapida(null);
                if (modalEdicionRapida.tipo === 'regular') {
                  const materia = mats.find(mat => mat.bloques?.some(bl => bl.id === bloqueId));
                  if (!materia) return;
                  setCardEnEdicion(null);
                  setDraftBloque(null);
                  borrarEnMateria(materia, borradoBloque(materia, bloqueId), `${materia.nombre}: horario borrado`);
                } else {
                  const materia = mats.find(m2 => m2.id === modalEdicionRapida.materiaId);
                  if (!materia) return;
                  const borrado = borradoEvaluacion(materia, bloqueId);
                  borrarEnMateria(materia, borrado, textoEvaluacionBorrada(borrado));
                }
              }}
            >
              <Text style={{ color: '#F44336', fontWeight: '600' }}>Eliminar bloque</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={{ marginTop: 8, padding: 10, borderRadius: 8, alignItems: 'center', borderWidth: 1, borderColor: tema.acentoLineas ?? tema.acento }}
              onPress={() => {
                if (!materiaEdicionRapida) return;
                const materiaId = materiaEdicionRapida.id;
                setModalEdicionRapida(null);
                setCardEnEdicion(null);
                setDraftBloque(null);
                navigation.navigate('EditMateria', { materiaId });
              }}
            >
              <Text style={{ color: tema.acentoTexto ?? tema.acento, fontWeight: '600' }}>Ir a editar materia</Text>
            </TouchableOpacity>
          </ScrollView>
          </View>
        </Pressable>
      </TouchableOpacity>
    </Modal>

    {/* ── Modal crear nuevo bloque — bottom sheet 2 páginas ── */}
    <Modal
      visible={modalCrearBloque !== null}
      transparent
      animationType={Platform.OS === 'web' ? 'fade' : 'slide'}
      onRequestClose={() => setModalCrearBloque(null)}
    >
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Cerrar"
        style={{
          flex: 1, backgroundColor: 'rgba(0,0,0,0.5)',
          justifyContent: Platform.OS === 'web' ? 'center' : 'flex-end',
          alignItems: Platform.OS === 'web' ? 'center' : 'stretch',
        }}
        activeOpacity={1}
        onPress={() => setModalCrearBloque(null)}
      >
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Pressable
            ref={ancla('crear-bloque')}
            onPress={() => {}}
            style={{
              backgroundColor: tema.tarjeta,
              borderTopLeftRadius: 16, borderTopRightRadius: 16,
              ...(Platform.OS === 'web' ? { borderRadius: 16, width: Math.min(420, width - 32) } : {}),
              overflow: 'hidden',
            }}
          >
            {/* Handle bar — solo móvil */}
            {Platform.OS !== 'web' && (
              <View style={{ alignItems: 'center', paddingTop: 10, paddingBottom: 2 }}>
                <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: tema.acentoLineas ?? '#888' }} />
              </View>
            )}

            {/* ── Header ── */}
            <View style={{
              flexDirection: 'row', alignItems: 'center',
              paddingHorizontal: 20, paddingTop: Platform.OS === 'web' ? 16 : 10, paddingBottom: 12,
              borderBottomWidth: 1, borderBottomColor: tema.fondo,
            }}>
              {cmbPaso === 2 ? (
                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Volver al paso anterior" onPress={() => setCmbPaso(1)} style={{ marginRight: 10, padding: 2 }}>
                  <Text style={{ color: tema.acento, fontSize: 22, lineHeight: 24 }}>←</Text>
                </TouchableOpacity>
              ) : (
                <View style={{ width: 34 }} />
              )}
              <View style={{ flex: 1 }}>
                <Text style={{ color: tema.texto, fontWeight: '700', fontSize: 16 }}>
                  {cmbPaso === 1 ? 'Nuevo bloque' : cmbTipoBloque === 'horario' ? 'Configurar horario' : 'Configurar evaluación'}
                </Text>
                {modalCrearBloque && (
                  <Text style={{ color: tema.textoSecundario, fontSize: 12, marginTop: 1 }}>
                    {cmbPaso === 2 && cmbMateriaId
                      ? `${materiasEnCurso.find(m => m.id === cmbMateriaId)?.nombre ?? ''} · `
                      : ''}
                    {(() => { const [, mo, d] = modalCrearBloque.fecha.split('-'); return `${d}/${mo}`; })()} · {fmtHora(modalCrearBloque.horaInicio)}{modalCrearBloque.horaFin !== null ? `–${fmtHora(modalCrearBloque.horaFin)}` : ''}
                  </Text>
                )}
              </View>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Cerrar" onPress={() => setModalCrearBloque(null)} style={{ padding: 4 }}>
                <Text style={{ color: tema.textoSecundario, fontSize: 22, lineHeight: 24 }}>✕</Text>
              </TouchableOpacity>
            </View>

            {/* ── Página 1: Materia + Tipo de bloque ── */}
            {cmbPaso === 1 && (
              <>
                <ScrollView
                  style={{ maxHeight: Platform.OS === 'web' ? 440 : 400 }}
                  contentContainerStyle={{ padding: 20 }}
                  keyboardShouldPersistTaps="handled"
                >
                  <Text style={{ color: tema.textoSecundario, fontSize: 11, fontWeight: '700', letterSpacing: 0.5, marginBottom: 10 }}>MATERIA</Text>
                  {materiasEnCurso.length === 0 ? (
                    <Text style={{ color: tema.textoSecundario, fontSize: 13, fontStyle: 'italic', marginBottom: 16 }}>
                      No hay materias en curso
                    </Text>
                  ) : (
                    materiasEnCurso.map(m => {
                      const sel = cmbMateriaId === m.id;
                      const ac = tema.acentoFondo ?? tema.acento;
                      return (
                        <TouchableOpacity
                          accessibilityRole="button" {...estadoA11y({ selected: sel })}
                          key={m.id}
                          onPress={() => { setCmbMateriaId(m.id); setCmbEsGrupal(null); setCmbGrupoId(null); }}
                          style={{
                            flexDirection: 'row', alignItems: 'center',
                            padding: 12, borderRadius: 10, marginBottom: 6,
                            backgroundColor: sel ? ac + '18' : tema.fondo,
                            borderWidth: 1.5, borderColor: sel ? ac : 'transparent',
                          }}
                        >
                          <View style={{
                            width: 20, height: 20, borderRadius: 10, borderWidth: 2,
                            borderColor: sel ? ac : tema.textoSecundario,
                            marginRight: 10, alignItems: 'center', justifyContent: 'center',
                          }}>
                            {sel && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: ac }} />}
                          </View>
                          <Text style={{ color: sel ? ac : tema.texto, fontSize: 14, fontWeight: sel ? '600' : '400', flex: 1 }}>
                            {m.nombre}
                          </Text>
                        </TouchableOpacity>
                      );
                    })
                  )}

                  <Text style={{ color: tema.textoSecundario, fontSize: 11, fontWeight: '700', letterSpacing: 0.5, marginTop: 18, marginBottom: 10 }}>TIPO DE BLOQUE</Text>
                  <View style={{ flexDirection: 'row', gap: 12 }}>
                    {(['horario', 'evaluacion'] as const).map(tipo => {
                      const sel = cmbTipoBloque === tipo;
                      const ac = tema.acentoFondo ?? tema.acento;
                      return (
                        <TouchableOpacity
                          accessibilityRole="button" {...estadoA11y({ selected: sel })}
                          key={tipo}
                          onPress={() => { setCmbTipoBloque(tipo); setCmbEsGrupal(null); setCmbGrupoId(null); }}
                          style={{
                            flex: 1, paddingVertical: 18, borderRadius: 14, alignItems: 'center', gap: 8,
                            backgroundColor: sel ? ac : tema.fondo,
                            borderWidth: 1.5, borderColor: sel ? ac : 'transparent',
                          }}
                        >
                          <Text style={{ fontSize: 30 }}>{tipo === 'horario' ? '📅' : '📝'}</Text>
                          <Text style={{ color: sel ? tema.sobreAcento : tema.texto, fontWeight: '600', fontSize: 14 }}>
                            {tipo === 'horario' ? 'Horario' : 'Evaluación'}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </ScrollView>

                {/* Footer P1 */}
                <View style={{ padding: 16, paddingBottom: 16 + safeBottomModal, borderTopWidth: 1, borderTopColor: tema.fondo }}>
                  {(() => {
                    const habilitado = cmbMateriaId !== '' && cmbTipoBloque !== null;
                    const ac = tema.acentoFondo ?? tema.acento;
                    return (
                      <TouchableOpacity
                        disabled={!habilitado}
                        onPress={() => setCmbPaso(2)}
                        style={{
                          padding: 14, borderRadius: 12, alignItems: 'center',
                          backgroundColor: habilitado ? ac : tema.fondo,
                        }}
                      >
                        <Text style={{ color: habilitado ? tema.sobreAcento : tema.textoSecundario, fontWeight: '700', fontSize: 15 }}>
                          Siguiente →
                        </Text>
                      </TouchableOpacity>
                    );
                  })()}
                </View>
              </>
            )}

            {/* ── Página 2: Ajustes ── */}
            {cmbPaso === 2 && (
              <>
                <ScrollView
                  style={{ maxHeight: Platform.OS === 'web' ? 440 : 400 }}
                  contentContainerStyle={{ padding: 20 }}
                  keyboardShouldPersistTaps="handled"
                >
                  {/* Selector de hora D: la hora sale de donde se tocó y se puede ajustar */}
                  {modalCrearBloque && (
                    <View style={{ marginBottom: 18 }}>
                      <Text style={{ color: tema.textoSecundario, fontSize: 11, fontWeight: '700', letterSpacing: 0.5, marginBottom: 8 }}>HORARIO</Text>
                      <SelectorHorario
                        inicio={modalCrearBloque.horaInicio}
                        fin={modalCrearBloque.horaFin}
                        onCambiar={v => setModalCrearBloque(m => m ? { ...m, horaInicio: v.inicio, horaFin: v.fin } : m)}
                        sugeridos={horariosSugeridos(
                          materiasEnCurso.find(m => m.id === cmbMateriaId)?.bloques ?? [],
                          t => sigla(t),
                        )}
                        ocupados={horariosOcupados(materias, modalCrearBloque.fecha)}
                        permiteSinFin={cmbTipoBloque === 'evaluacion'}
                      />
                    </View>
                  )}

                  {/* Config Horario */}
                  {cmbTipoBloque === 'horario' && (
                    <>
                      <Text style={{ color: tema.textoSecundario, fontSize: 11, fontWeight: '700', letterSpacing: 0.5, marginBottom: 10 }}>TIPO DE CLASE</Text>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 22 }}>
                        {(['teorica', 'practica', 'otro'] as TipoBloque[]).map(t => {
                          const sel = cmbSubTipo === t;
                          const ac = tema.acentoFondo ?? tema.acento;
                          return (
                            <TouchableOpacity
                              accessibilityRole="button" {...estadoA11y({ selected: sel })}
                              key={t}
                              onPress={() => setCmbSubTipo(t)}
                              style={{
                                paddingHorizontal: 18, paddingVertical: 10, borderRadius: 10,
                                backgroundColor: sel ? ac : tema.fondo,
                                borderWidth: 1.5, borderColor: sel ? ac : 'transparent',
                              }}
                            >
                              <Text style={{ color: sel ? tema.sobreAcento : tema.texto, fontSize: 14, fontWeight: sel ? '600' : '400' }}>
                                {t === 'teorica' ? (config.labelTeorica || 'Teórica') :
                                 t === 'practica' ? (config.labelPractica || 'Práctica') :
                                 (config.labelOtro || 'Otro')}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                      <Text style={{ color: tema.textoSecundario, fontSize: 11, fontWeight: '700', letterSpacing: 0.5, marginBottom: 10 }}>SALÓN / AULA</Text>
                      <CampoSalon
                        style={{ backgroundColor: tema.fondo, color: tema.texto, padding: 12, borderRadius: 10, fontSize: 14, marginBottom: 22 }}
                        value={cmbSalon}
                        onChangeText={setCmbSalon}
                        placeholder="Ej: Aula 3 (opcional)"
                        placeholderTextColor={tema.textoSecundario}
                      />
                      <Text style={{ color: tema.textoSecundario, fontSize: 11, fontWeight: '700', letterSpacing: 0.5, marginBottom: 10 }}>DESCRIPCIÓN (OPCIONAL)</Text>
                      <TextInput
                        accessibilityLabel="Descripción (opcional)"
                        style={{ backgroundColor: tema.fondo, color: tema.texto, padding: 12, borderRadius: 10, fontSize: 14, minHeight: 72, textAlignVertical: 'top' }}
                        value={cmbDescripcion}
                        onChangeText={setCmbDescripcion}
                        multiline
                        maxLength={150}
                        placeholder="Ej: Repaso del tema 3"
                        placeholderTextColor={tema.textoSecundario}
                      />
                      <Text style={{ color: tema.textoSecundario, fontSize: 11, textAlign: 'right', marginTop: 4 }}>
                        {cmbDescripcion.length} / 150
                      </Text>
                    </>
                  )}

                  {/* Config Evaluación */}
                  {cmbTipoBloque === 'evaluacion' && (
                    <>
                      <Text style={{ color: tema.textoSecundario, fontSize: 11, fontWeight: '700', letterSpacing: 0.5, marginBottom: 10 }}>MODALIDAD</Text>
                      <View style={{ flexDirection: 'row', gap: 12, marginBottom: 22 }}>
                        {([false, true] as const).map(esGrupal => {
                          const sel = cmbEsGrupal === esGrupal;
                          const ac = tema.acentoFondo ?? tema.acento;
                          return (
                            <TouchableOpacity
                              accessibilityRole="button" {...estadoA11y({ selected: sel })}
                              key={String(esGrupal)}
                              onPress={() => { setCmbEsGrupal(esGrupal); setCmbGrupoId(null); setCmbError(null); }}
                              style={{
                                flex: 1, paddingVertical: 16, borderRadius: 14, alignItems: 'center', gap: 6,
                                backgroundColor: sel ? ac : tema.fondo,
                                borderWidth: 1.5, borderColor: sel ? ac : 'transparent',
                              }}
                            >
                              <Text style={{ fontSize: 26 }}>{esGrupal ? '👥' : '👤'}</Text>
                              <Text style={{ color: sel ? tema.sobreAcento : tema.texto, fontWeight: '600', fontSize: 14 }}>
                                {esGrupal ? 'Grupal' : 'Individual'}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>

                      {/* Individual */}
                      {cmbEsGrupal === false && (
                        <>
                          <Text style={{ color: tema.textoSecundario, fontSize: 11, fontWeight: '700', letterSpacing: 0.5, marginBottom: 10 }}>NOMBRE (opcional)</Text>
                          <TextInput
                            accessibilityLabel="Nombre (opcional)"
                            style={{ backgroundColor: tema.fondo, color: tema.texto, padding: 12, borderRadius: 10, fontSize: 14, marginBottom: 18 }}
                            value={cmbNombreEval}
                            onChangeText={setCmbNombreEval}
                            placeholder="Ej: Parcial 1"
                            placeholderTextColor={tema.textoSecundario}
                          />
                          <Text style={{ color: tema.textoSecundario, fontSize: 11, fontWeight: '700', letterSpacing: 0.5, marginBottom: 10 }}>PESO EN % (obligatorio)</Text>
                          <TextInput
                            accessibilityLabel="Peso en %"
                            style={{ backgroundColor: tema.fondo, color: tema.texto, padding: 12, borderRadius: 10, fontSize: 14 }}
                            value={cmbPesoEval}
                            onChangeText={v => setCmbPesoEval(textoConTope(v, 4, 100))}
                            placeholder="Ej: 40"
                            placeholderTextColor={tema.textoSecundario}
                            keyboardType="numeric"
                          />
                        </>
                      )}

                      {/* Grupal */}
                      {cmbEsGrupal === true && (() => {
                        const matSelec = materiasEnCurso.find(m => m.id === cmbMateriaId);
                        const grupos = (matSelec?.evaluaciones ?? []).filter((ev): ev is GrupoEvaluacion => ev.tipo === 'grupo');
                        const ac = tema.acentoFondo ?? tema.acento;
                        return (
                          <>
                            {grupos.length > 0 && (
                              <>
                                <Text style={{ color: tema.textoSecundario, fontSize: 11, fontWeight: '700', letterSpacing: 0.5, marginBottom: 10 }}>GRUPO DE EVALUACIÓN</Text>
                                {grupos.map(g => {
                                  const sel = cmbGrupoId === g.id;
                                  return (
                                    <TouchableOpacity
                                      accessibilityRole="button" {...estadoA11y({ selected: sel })}
                                      key={g.id}
                                      onPress={() => setCmbGrupoId(g.id)}
                                      style={{
                                        flexDirection: 'row', alignItems: 'center',
                                        padding: 12, borderRadius: 10, marginBottom: 6,
                                        backgroundColor: sel ? ac + '18' : tema.fondo,
                                        borderWidth: 1.5, borderColor: sel ? ac : 'transparent',
                                      }}
                                    >
                                      <View style={{
                                        width: 20, height: 20, borderRadius: 10, borderWidth: 2,
                                        borderColor: sel ? ac : tema.textoSecundario,
                                        marginRight: 10, alignItems: 'center', justifyContent: 'center',
                                      }}>
                                        {sel && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: ac }} />}
                                      </View>
                                      <Text style={{ color: sel ? ac : tema.texto, fontSize: 14, flex: 1 }}>
                                        {g.nombre || '(sin nombre)'} · {g.pesoEnMateria}%
                                      </Text>
                                    </TouchableOpacity>
                                  );
                                })}
                                <TouchableOpacity
                                  accessibilityRole="button" {...estadoA11y({ selected: cmbGrupoId === 'nuevo' })}
                                  onPress={() => setCmbGrupoId('nuevo')}
                                  style={{
                                    flexDirection: 'row', alignItems: 'center',
                                    padding: 12, borderRadius: 10, marginBottom: 18,
                                    backgroundColor: cmbGrupoId === 'nuevo' ? ac + '18' : tema.fondo,
                                    borderWidth: 1.5, borderColor: cmbGrupoId === 'nuevo' ? ac : 'transparent',
                                  }}
                                >
                                  <Text style={{ color: ac, fontWeight: '600', fontSize: 14, marginLeft: 30 }}>
                                    + Crear nuevo grupo
                                  </Text>
                                </TouchableOpacity>
                              </>
                            )}

                            {/* Datos de la prueba en un grupo que ya existe */}
                            {grupos.some(g => g.id === cmbGrupoId) && (
                              <>
                                <Text style={{ color: tema.textoSecundario, fontSize: 11, fontWeight: '700', letterSpacing: 0.5, marginBottom: 10 }}>NOMBRE (opcional)</Text>
                                <TextInput
                                  accessibilityLabel="Nombre (opcional)"
                                  style={{ backgroundColor: tema.fondo, color: tema.texto, padding: 12, borderRadius: 10, fontSize: 14, marginBottom: 18 }}
                                  value={cmbNombreEval}
                                  onChangeText={setCmbNombreEval}
                                  placeholder="Ej: TP 2"
                                  placeholderTextColor={tema.textoSecundario}
                                />
                                {grupos.find(g => g.id === cmbGrupoId)?.reparto === 'individual' && (
                                  <>
                                    <Text style={{ color: tema.textoSecundario, fontSize: 11, fontWeight: '700', letterSpacing: 0.5, marginBottom: 10 }}>PESO EN % (obligatorio)</Text>
                                    <TextInput
                                      accessibilityLabel="Peso en %"
                                      style={{ backgroundColor: tema.fondo, color: tema.texto, padding: 12, borderRadius: 10, fontSize: 14 }}
                                      value={cmbPesoEval}
                                      onChangeText={v => setCmbPesoEval(textoConTope(v, 4, 100))}
                                      placeholder="Ej: 10"
                                      placeholderTextColor={tema.textoSecundario}
                                      keyboardType="numeric"
                                    />
                                  </>
                                )}
                              </>
                            )}

                            {/* Formulario grupo nuevo */}
                            {(cmbGrupoId === 'nuevo' || grupos.length === 0) && (
                              <>
                                <Text style={{ color: tema.textoSecundario, fontSize: 11, fontWeight: '700', letterSpacing: 0.5, marginBottom: 10 }}>NOMBRE DEL GRUPO</Text>
                                <TextInput
                                  accessibilityLabel="Nombre del grupo"
                                  style={{ backgroundColor: tema.fondo, color: tema.texto, padding: 12, borderRadius: 10, fontSize: 14, marginBottom: 18 }}
                                  value={cmbNombreGrupo}
                                  onChangeText={setCmbNombreGrupo}
                                  placeholder="Ej: Trabajos prácticos"
                                  placeholderTextColor={tema.textoSecundario}
                                />
                                <Text style={{ color: tema.textoSecundario, fontSize: 11, fontWeight: '700', letterSpacing: 0.5, marginBottom: 10 }}>PESO TOTAL DEL GRUPO EN %</Text>
                                <TextInput
                                  accessibilityLabel="Peso total del grupo en %"
                                  style={{ backgroundColor: tema.fondo, color: tema.texto, padding: 12, borderRadius: 10, fontSize: 14, marginBottom: 18 }}
                                  value={cmbPesoGrupo}
                                  onChangeText={v => setCmbPesoGrupo(textoConTope(v, 4, 100))}
                                  placeholder="Ej: 30"
                                  placeholderTextColor={tema.textoSecundario}
                                  keyboardType="numeric"
                                />
                                <Text style={{ color: tema.textoSecundario, fontSize: 11, fontWeight: '700', letterSpacing: 0.5, marginBottom: 10 }}>NOMBRE DE LA PRIMERA EVALUACIÓN</Text>
                                <TextInput
                                  accessibilityLabel="Nombre de la primera evaluación"
                                  style={{ backgroundColor: tema.fondo, color: tema.texto, padding: 12, borderRadius: 10, fontSize: 14 }}
                                  value={cmbNombrePrimeraSubEval}
                                  onChangeText={setCmbNombrePrimeraSubEval}
                                  placeholder="Ej: TP 1"
                                  placeholderTextColor={tema.textoSecundario}
                                />
                              </>
                            )}
                          </>
                        );
                      })()}
                    </>
                  )}
                </ScrollView>

                {/* Footer P2 */}
                <View style={{ padding: 16, paddingBottom: 16 + safeBottomModal, borderTopWidth: 1, borderTopColor: tema.fondo }}>
                  {cmbError && (
                    <Text style={{ color: '#F44336', fontSize: 13, marginBottom: 10 }} accessibilityLiveRegion="polite">{cmbError}</Text>
                  )}
                  <TouchableOpacity
                    style={{ padding: 14, borderRadius: 12, alignItems: 'center', backgroundColor: tema.acentoFondo ?? tema.acento }}
                    onPress={() => {
                      setCmbError(null);
                      if (!modalCrearBloque || !cmbMateriaId || !cmbTipoBloque) return;
                      const { guardarMateria } = useStore.getState();
                      const materia = materiasEnCurso.find(m => m.id === cmbMateriaId);
                      if (!materia) return;
                      const newId = () => `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

                      if (cmbTipoBloque === 'horario') {
                        const nuevoBloque: BloqueHorario = {
                          id: newId(), fecha: modalCrearBloque.fecha,
                          horaInicio: modalCrearBloque.horaInicio, horaFin: modalCrearBloque.horaFin ?? modalCrearBloque.horaInicio + 60,
                          tipo: cmbSubTipo,
                          ...(cmbSalon.trim() ? { salon: cmbSalon.trim() } : {}),
                          ...(cmbDescripcion.trim() ? { descripcion: cmbDescripcion.trim() } : {}),
                        };
                        guardarMateria({ ...materia, bloques: [...(materia.bloques ?? []), nuevoBloque] });
                      } else if (cmbEsGrupal === false) {
                        if (!parsearDecimal(cmbPesoEval)) return setCmbError('Falta el peso de la evaluación.');
                        const nuevaEval: EvaluacionSimple = {
                          id: newId(), tipo: 'simple', nombre: cmbNombreEval.trim(),
                          pesoEnMateria: parsearDecimal(cmbPesoEval) ?? 0,
                          tipoNota: 'numero', nota: null, notaMaxima: config.notaMaxima,
                          fecha: modalCrearBloque.fecha, hora: modalCrearBloque.horaInicio, horaFin: modalCrearBloque.horaFin ?? undefined,
                        };
                        guardarMateria({ ...materia, evaluaciones: [...materia.evaluaciones, nuevaEval] });
                      } else if (cmbEsGrupal === true) {
                        const grupos = materia.evaluaciones.filter((ev): ev is GrupoEvaluacion => ev.tipo === 'grupo');
                        if (cmbGrupoId && cmbGrupoId !== 'nuevo') {
                          const grupo = grupos.find(g => g.id === cmbGrupoId);
                          if (!grupo) return;
                          const individual = grupo.reparto === 'individual';
                          const peso = parsearDecimal(cmbPesoEval) ?? 0;
                          if (grupo.subEvaluaciones.length >= 50) return setCmbError('Máximo 50 pruebas por grupo.');
                          if (individual && !peso) return setCmbError('Falta el peso de la prueba: en este grupo cada una tiene el suyo.');
                          if (individual && asignadoGrupo(grupo).asignado + peso > grupo.pesoEnMateria + 0.01) {
                            const libre = Math.max(0, grupo.pesoEnMateria - asignadoGrupo(grupo).asignado);
                            return setCmbError(libre > 0
                              ? `Al grupo solo le queda ${fmtNum(libre)}% para repartir.`
                              : 'El grupo ya tiene repartido todo su %. Cambialo en Editar materia.');
                          }
                          const nuevoSub: SubEvaluacion = {
                            id: newId(), nombre: cmbNombreEval.trim(), tipoNota: 'numero', nota: null,
                            ...(individual ? { peso } : {}),
                            notaMaxima: config.notaMaxima,
                            fecha: modalCrearBloque.fecha, hora: modalCrearBloque.horaInicio, horaFin: modalCrearBloque.horaFin ?? undefined,
                          };
                          guardarMateria({
                            ...materia,
                            evaluaciones: materia.evaluaciones.map(ev =>
                              ev.tipo === 'grupo' && ev.id === cmbGrupoId
                                ? { ...ev, subEvaluaciones: [...ev.subEvaluaciones, nuevoSub] }
                                : ev
                            ),
                          });
                        } else if (cmbGrupoId === 'nuevo' || grupos.length === 0) {
                          if (!cmbNombreGrupo.trim()) return setCmbError('Falta el nombre del grupo.');
                          if (!parsearDecimal(cmbPesoGrupo)) return setCmbError('Falta el peso del grupo.');
                          if (!cmbNombrePrimeraSubEval.trim()) return setCmbError('Falta el nombre de la primera evaluación.');
                          const primeraSub: SubEvaluacion = {
                            id: newId(), nombre: cmbNombrePrimeraSubEval.trim(),
                            tipoNota: 'numero', nota: null, notaMaxima: config.notaMaxima,
                            fecha: modalCrearBloque.fecha, hora: modalCrearBloque.horaInicio, horaFin: modalCrearBloque.horaFin ?? undefined,
                          };
                          const nuevoGrupo: GrupoEvaluacion = {
                            id: newId(), tipo: 'grupo', nombre: cmbNombreGrupo.trim(),
                            pesoEnMateria: parsearDecimal(cmbPesoGrupo) ?? 0,
                            subEvaluaciones: [primeraSub],
                          };
                          guardarMateria({ ...materia, evaluaciones: [...materia.evaluaciones, nuevoGrupo] });
                        } else return setCmbError('Elegí un grupo o creá uno nuevo.');
                      } else return setCmbError('Elegí si es individual o grupal.');

                      setModalCrearBloque(null);
                      const guardada = useStore.getState().materias.find(m => m.id === materia.id);
                      const sobra = cmbTipoBloque === 'evaluacion' && guardada ? avisoPeso(guardada.evaluaciones) : null;
                      if (sobra?.startsWith('Sobran')) {
                        showAviso('Revisá los porcentajes', `Se guardó, pero las evaluaciones de "${materia.nombre}" pasan del 100%. ${sobra}.`);
                      }
                    }}
                  >
                    <Text style={{ color: tema.sobreAcento, fontWeight: '700', fontSize: 15 }}>Guardar</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </Pressable>
        </KeyboardAvoidingView>
      </TouchableOpacity>
    </Modal>
    </>
  );
}
