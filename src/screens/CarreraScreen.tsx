import React, { useState, useEffect } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Pressable, Platform, Animated, useWindowDimensions, TextInput } from 'react-native';
import { textoSobre } from '../theme/contraste';
import { ancla, avisarTutorial, desplazable } from '../tutorial/anclas';
import { Modal } from '../components/ModalApp';
import { useNavigation, useIsFocused } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../store/useStore';
import { SemestreSection } from '../components/SemestreSection';
import { MateriaCard } from '../components/MateriaCard';
import { FabSpeedDial } from '../components/FabSpeedDial';
import { QrShareModal } from '../components/QrShareModal';
import { QrScannerModal } from '../components/QrScannerModal';
import { PerfilSheet } from '../components/PerfilSheet';
import { ConfirmModal } from '../components/ConfirmModal';
import { AvisoRequisitosModal } from '../components/AvisoRequisitosModal';
import { requisitosFaltantes, faltanRequisitos, previasCumplidas, RequisitosFaltantes } from '../utils/previas';
import { AgregarMateriaModal } from '../components/AgregarMateriaModal';
import TiledBackground from '../components/TiledBackground';
import { useFondoPantalla, useTemaPantalla, hexOpacity, useColoresSemestres } from '../utils/useFondoPantalla';
import { creditosPorTipo, minimosCumplidos } from '../utils/minimosTipo';
import { sinRuido } from '../utils/decimal';
import { creditosAcumulados, cuentaComoObtenida, materiasDisponibles, numerosCumplidos, numerosCursados, calcularEstadoFinal, agruparPorTipo, renumerarMaterias } from '../utils/calculos';
import { useCopiaPrevia } from '../hooks/useCopiaPrevia';
import { showAviso } from '../utils/avisos';
import { CifrasCarrera } from '../components/CifrasCarrera';
import { importarCarreraJson, combinarTipos } from '../utils/importExport';
import { importarCarrera, CarreraImportada } from '../utils/importExportNative';
import { EstadoMateria, Materia, VistaMapa } from '../types';
import { FelicitacionAnimada } from '../components/FelicitacionAnimada';
import { avisoFaltasAnteriores, empezarACursar, dejarDeCursar } from '../utils/cursando';
import { Avance, actualizarLogros, anioDe, avanceDe, logrosDeshechos, logrosGanados } from '../utils/logros';
import { contarMateriasPorTipo } from '../utils/formulario';
import { normalizarTipo } from '../utils/minimosTipo';
import { hoyIso } from '../utils/calendario';
import { useAlert } from '../contexts/AlertContext';
import { useEstadoEstilo } from '../hooks/useEstadoEstilo';
import {
  elegirFrase, elegirFraseAnio,
  FRASE_UN_ANIO_RESTANTE, FRASE_DOS_SEMESTRES_RESTANTES,
  FRASE_UN_SEMESTRE_RESTANTE, FRASE_CARRERA_COMPLETA,
} from '../utils/frases';
import { hayVentanaAbierta } from '../utils/teclado';
import { Mostrar, coincideMateria, placeholderBusqueda } from '../utils/busqueda';
import { FiltrosBusqueda } from '../components/FiltrosBusqueda';
import { alternarEnLista, contarPorEstado, pasaFiltrosVista, materiasRelacionadas, estadoCuentaComoDisponible, RelacionPrevias } from '../utils/busquedaFiltros';
import { creditosSugeridos } from '../utils/numerosNotas';
import { MapaCompleto } from '../components/mapa/MapaCompleto';
import { CadenaPrevias } from '../components/mapa/CadenaPrevias';
import { CaminoMateria } from '../components/mapa/CaminoMateria';
import { cadenaDe } from '../utils/mapaPrevias';
import { periodosTerminadosPendientes, textoDescuento, vecesADescontar } from '../utils/periodosExamen';
import { fmtNum } from '../utils/ayudas';
import { estadoA11y } from '../utils/estadoA11y';
import { creditosTxt } from '../utils/cantidad';
import { Interruptor } from '../components/Interruptor';
import { COLUMNA_LISTA, HOJA, useAltoTeclado } from '../utils/anchoPantalla';

type Vista = 'carrera' | 'mapa' | 'busqueda';
const VISTA_LABELS: Record<Vista, string> = {
  carrera: 'Carrera', mapa: 'Mapa', busqueda: 'Búsqueda',
};
const VISTA_MAPA_LABELS: Record<VistaMapa, string> = {
  semestre: 'Semestre', completo: 'Completo', cadena: 'Cadena', camino: 'Camino',
};

export function CarreraScreen() {
  const { materias, config, decrementarPeriodoExamen, actualizarConfig, guardarMateria, reemplazarMaterias, perfiles, perfilActivoId } = useStore();
  const [mostrarPerfilSheet, setMostrarPerfilSheet] = useState(false);
  const [mostrarAgregar, setMostrarAgregar] = useState(false);
  const tema = useTemaPantalla('carrera');
  const navigation = useNavigation<any>();
  const isFocused = useIsFocused();
  const [vista, setVista] = useState<Vista>('carrera');
  const [semestreElegido, setSemestreActual] = useState(1);
  const [estadosElegidos, setFiltroEstados] = useState<EstadoMateria[]>([]);
  // Con el estado apagado no hay casilla para destildarlo: deja de filtrar.
  const filtroEstados = estadosElegidos.filter(e => e !== 'aprobado' || config.usarEstadoAprobado);
  const [tiposElegidos, setFiltroTipos] = useState<string[]>([]);
  // Un tipo que se renombró o se borró ya no se puede destildar: deja de filtrar.
  const filtroTipos = tiposElegidos.filter(t => materias.some(m => normalizarTipo(m.tipoFormacion ?? '') === normalizarTipo(t)));
  const [mostrar, setMostrar] = useState<Mostrar>('todas');
  const [textoBusqueda, setTextoBusqueda] = useState('');
  const [relacionPrevias, setRelacionPrevias] = useState<RelacionPrevias>('previa_de');
  const [tooltipExpandir, setTooltipExpandir] = useState(false);
  const chipsSemRef = React.useRef<ScrollView>(null);
  const chipsSemLayout = React.useRef<Record<number, { x: number; w: number }>>({});
  const [chipsSemAncho, setChipsSemAncho] = useState(0);
  const [materiaPinned, setMateriaPinned] = useState<typeof materias[0] | null>(null);
  // Lo elegido en Búsqueda es de este perfil: en otro, los números y los tipos son de otras materias.
  useEffect(() => { setMateriaPinned(null); setTextoBusqueda(''); setFiltroTipos([]); setFiltroEstados([]); }, [perfilActivoId]);
  const { getColor, getLabel, getLabelSingular, getIcono, estadosConExamen } = useEstadoEstilo();
  const [mostrarQrShare, setMostrarQrShare] = useState(false);
  const [mostrarQrScanner, setMostrarQrScanner] = useState(false);
  const [confirmImportar, setConfirmImportar] = useState<{ datos: CarreraImportada; nuevas: number; avisos: string[] } | null>(null);
  const [showConfirmPeriodo, setShowConfirmPeriodo] = useState(false);
  const [modalCreditos, setModalCreditos] = useState(false);
  const [modalExoneradas, setModalExoneradas] = useState(false);
  const [modalDisponibles, setModalDisponibles] = useState(false);
  const [modalFiltro, setModalFiltro] = useState(false);
  const { bottom: bottomInset } = useSafeAreaInsets();
  const safeBottomModal = Math.max(bottomInset, Platform.OS === 'android' ? 24 : 0);
  const { showAlert } = useAlert();
  const hacerCopiaPrevia = useCopiaPrevia();

  const [colaFelicitaciones, setColaFelicitaciones] = useState<{ titulo: string; frase: string }[]>([]);
  const avanceRef = React.useRef<Avance | null>(null);
  const reglasRef = React.useRef('');

  const scrollAnim = React.useRef(new Animated.Value(0)).current;
  const scrollRef = React.useRef<any>(null);
  desplazable('Carrera', scrollRef);
  const scrollPositions = React.useRef<Record<string, number>>({});
  const [contentHeight, setContentHeight] = useState(0);

  // ── Pestaña Mapa: la última vista se recuerda; la materia elegida se comparte entre Completo, Cadena y Camino ──
  const vistaMapa: VistaMapa = config.vistaMapa ?? 'semestre';
  const enSemestre = vista === 'mapa' && vistaMapa === 'semestre';
  const claveScroll = vista === 'mapa' ? `mapa_${vistaMapa}` : vista;
  const mapaY = React.useRef(0);
  const [materiaMapa, setMateriaMapa] = useState<{ id: string; perfil: string } | null>(null);
  const elegidaMapa = materiaMapa?.perfil === perfilActivoId ? materias.find(m => m.id === materiaMapa.id) ?? null : null;
  const elegirEnMapa = (id: string | null) => setMateriaMapa(id ? { id, perfil: perfilActivoId } : null);
  const cambiarVistaMapa = (v: VistaMapa) => { if (v !== vistaMapa) actualizarConfig({ vistaMapa: v }); };
  const abrirMapa = (m: Materia, v: VistaMapa) => {
    elegirEnMapa(m.id);
    scrollPositions.current[`mapa_${v}`] = 0;
    cambiarVistaMapa(v);
    setVista('mapa');
  };
  // En Cadena y Camino, elegir otra materia cambia toda la lista: se vuelve arriba
  const irEnMapa = (id: string) => {
    elegirEnMapa(id);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  };
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();

  const isWeb = Platform.OS === 'web';
  const altoTeclado = useAltoTeclado();
  // Tablet acostada con el teclado abierto: la cabecera se esconde o los resultados quedan tapados.
  const cabeceraOculta = altoTeclado > 0 && screenWidth > screenHeight && vista !== 'carrera';
  // En una ventana angosta el nombre se partía en tres renglones.
  const dosColumnas = isWeb && screenWidth >= 480;
  const fondoPantalla = useFondoPantalla('carrera');
  const creditosIncluirAprobado = config.creditosModalIncluirAprobado ?? false;
  const agruparCreditos = config.creditosModalAgruparTipo ?? false;
  const dispIncluirAprobado = config.disponiblesModalIncluirAprobado ?? false;
  const dispIncluirRecursar = config.disponiblesModalIncluirRecursar ?? false;
  const dispIncluirPorCursar = config.disponiblesModalIncluirPorCursar ?? true;
  const opcionesDisponibles = {
    porCursar: dispIncluirPorCursar,
    recursar: dispIncluirRecursar,
    aprobado: dispIncluirAprobado,
    usarEstadoAprobado: !!config.usarEstadoAprobado,
  };

  // Lista + total de "Créditos obtenidos"
  const listaCreditosMostrados = materias
    .filter(m => cuentaComoObtenida(calcularEstadoFinal(m, config), config))
    .sort((a, b) => a.semestre !== b.semestre ? a.semestre - b.semestre : a.numero - b.numero);
  const creditos = sinRuido(listaCreditosMostrados.reduce((acc, m) => acc + m.creditosQueDA, 0));

  const exoneradas = materias.filter(m => calcularEstadoFinal(m, config) === 'exonerado').length;

  // Gating real (créditos/previas para poder cursar)
  const creditosParaHabilitar = creditosAcumulados(materias, config);
  const aprobadasParaHabilitar = numerosCumplidos(materias, config);
  const cursadasParaHabilitar = numerosCursados(materias, config);
  const creditosPorTipoParaHabilitar = creditosPorTipo(materias, m => calcularEstadoFinal(m, config));
  // Lista + total de "Materias disponibles"
  const listaDisponiblesMostradas = materias
    .filter(m => {
      const previasOk = previasCumplidas(m, p => aprobadasParaHabilitar.has(p), p => cursadasParaHabilitar.has(p));
      const creditosOk = creditosParaHabilitar >= m.creditosNecesarios
        && minimosCumplidos(m.creditosPorTipo, creditosPorTipoParaHabilitar);
      if (!previasOk || !creditosOk) return false;
      return estadoCuentaComoDisponible(calcularEstadoFinal(m, config), opcionesDisponibles);
    })
    .sort((a, b) => a.semestre !== b.semestre ? a.semestre - b.semestre : a.numero - b.numero);
  const disponibles = listaDisponiblesMostradas.length;
  const sinEstadosDisponibles = !dispIncluirPorCursar && !dispIncluirRecursar && !(config.usarEstadoAprobado && dispIncluirAprobado);

  // Renderiza lista de materias en grid 2 cols (web) o lista simple (móvil)
  const renderMateriasList = (lista: Materia[], opciones?: { resaltar?: string; fijable?: boolean }) => {
    const tarjeta = (m: Materia) => (
      <MateriaCard
        materia={m}
        todasLasMaterias={materias}
        config={config}
        onEditar={() => irAEditar(m)}
        onVerCadena={() => abrirMapa(m, 'cadena')}
        mostrarToggleCursando={config.tarjetaMostrarToggleCursando ?? true}
        onToggleCursando={(v) => handleToggleCursandoCard(m, v)}
        resaltar={opciones?.resaltar}
        {...(opciones?.fijable ? {
          onMarcar: () => { setMateriaPinned(prev => prev?.id === m.id ? null : m); avisarTutorial('marcada'); },
          pinned: materiaPinned?.id === m.id,
        } : {})}
      />
    );
    if (!dosColumnas) {
      return lista.map((m, idx) => <React.Fragment key={`${m.id}_${idx}`}>{tarjeta(m)}</React.Fragment>);
    }
    return (
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {lista.map((m, idx) => (
          <View key={`${m.id}_${idx}`} style={{ width: '50%', paddingHorizontal: 4 }}>
            {tarjeta(m)}
          </View>
        ))}
      </View>
    );
  };

  const semestres = [...new Set(materias.map(m => m.semestre))].sort((a, b) => a - b);
  const coloresSem = useColoresSemestres(semestres);
  // El elegido puede no existir: otro perfil, o se borraron sus materias.
  const semestreActual = semestres.length === 0 || semestres.includes(semestreElegido) ? semestreElegido : semestres[0];

  // Ref para que el keydown siempre vea el array actualizado sin recrear el listener
  const semestresRef = React.useRef(semestres);
  const semestreActualRef = React.useRef(semestreActual);
  React.useEffect(() => { semestresRef.current = semestres; semestreActualRef.current = semestreActual; }, [semestres, semestreActual]);

  // ← → / A D para navegar entre semestres cuando el panel semestre está activo (escritorio)
  useEffect(() => {
    if (Platform.OS !== 'web' || !isFocused || !enSemestre) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (document.activeElement as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || hayVentanaAbierta()) return;
      const sems = semestresRef.current;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        const idx = sems.indexOf(semestreActualRef.current);
        if (idx > 0) setSemestreActual(sems[idx - 1]);
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        const idx = sems.indexOf(semestreActualRef.current);
        if (idx < sems.length - 1) setSemestreActual(sems[idx + 1]);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isFocused, enSemestre]);

  // Tipos de formación configurados (más los que usen las materias, por si quedaron sueltos)
  const tiposFormacion = [...(config.tiposFormacion ?? []), ...materias.map(m => m.tipoFormacion)]
    .filter((t): t is string => !!t?.trim())
    .filter((t, i, todos) => todos.findIndex(x => normalizarTipo(x) === normalizarTipo(t)) === i);

  // ── Pestaña Semestre: chips desplazables, centrados en el semestre actual ──
  const centrarChipSem = React.useCallback((sem: number, animated = true) => {
    const l = chipsSemLayout.current[sem];
    if (!l || !chipsSemRef.current || !chipsSemAncho) return;
    chipsSemRef.current.scrollTo({ x: Math.max(0, l.x + l.w / 2 - chipsSemAncho / 2), animated });
  }, [chipsSemAncho]);
  useEffect(() => {
    if (enSemestre) centrarChipSem(semestreActual);
  }, [semestreActual, enSemestre, centrarChipSem]);

  // ── Pestaña Búsqueda: subpestañas + chips a la vista, texto y materia marcada ──
  const hayTextoBusqueda = textoBusqueda.length > 0;
  const filtrosVistaActivos = mostrar !== 'todas' || filtroEstados.length > 0 || filtroTipos.length > 0;
  const limpiarFiltrosBusqueda = () => {
    setMostrar('todas');
    setFiltroEstados([]);
    setFiltroTipos([]);
    setMateriaPinned(null);
  };
  const etiquetaMostrar: Record<Mostrar, string> = {
    todas: 'Todas', cursando: getLabel('cursando'), para_cursar: 'Cursar', para_examen: 'Examen',
  };
  const etiquetaRelacion: Record<RelacionPrevias, string> = { previa_de: 'Previa de', sus_previas: 'Sus previas' };
  const pinnedActual = materiaPinned ? materias.find(x => x.id === materiaPinned.id) ?? null : null;

  type SeccionBusqueda = { titulo?: string; lista: Materia[] };
  const resultadoBusqueda = ((): { secciones: SeccionBusqueda[]; total: number; vacio: string; resumen?: string; avisoRelacion?: string } => {
    if (vista !== 'busqueda') return { secciones: [], total: 0, vacio: '' };
    if (pinnedActual) {
      const rel = materiasRelacionadas(materias, pinnedActual, relacionPrevias);
      return {
        secciones: [
          { titulo: 'Materia marcada', lista: [pinnedActual] },
          { titulo: etiquetaRelacion[relacionPrevias], lista: rel },
        ].filter(sec => sec.lista.length > 0),
        total: 1 + rel.length,
        vacio: '',
        avisoRelacion: rel.length === 0
          ? (relacionPrevias === 'previa_de'
            ? 'Esta materia no es requisito directo de ninguna otra.'
            : 'Esta materia no tiene previas requeridas.')
          : undefined,
      };
    }
    const numerosDisp = new Set(materiasDisponibles(materias, config));
    const filtros = { mostrar, estados: filtroEstados as string[], tipos: filtroTipos };
    let lista = materias.filter(m =>
      pasaFiltrosVista(m, calcularEstadoFinal(m, config), filtros, numerosDisp, !!config.usarEstadoAprobado)
    );
    if (hayTextoBusqueda) {
      lista = lista.filter(m => coincideMateria(m, textoBusqueda));
      return {
        secciones: [{ lista }],
        total: lista.length,
        vacio: filtrosVistaActivos ? 'No hay materias con ese nombre o número en esta vista.' : 'No hay materias con ese nombre o número.',
      };
    }
    if (mostrar === 'para_cursar') {
      const primerSem = lista.filter(m => m.semestre % 2 === 1);
      const segundoSem = lista.filter(m => m.semestre % 2 === 0);
      return {
        secciones: [
          { titulo: '1° semestre del año', lista: primerSem },
          { titulo: '2° semestre del año', lista: segundoSem },
        ].filter(sec => sec.lista.length > 0),
        total: lista.length,
        vacio: 'No hay materias disponibles para cursar.',
      };
    }
    if (mostrar === 'para_examen') {
      return {
        secciones: [{ lista }],
        total: lista.length,
        vacio: 'No tenés materias pendientes de examen.',
        resumen: `${lista.length} materia${lista.length !== 1 ? 's' : ''} pendiente${lista.length !== 1 ? 's' : ''} de examen`,
      };
    }
    return {
      secciones: [{ lista }],
      total: lista.length,
      vacio: materias.length === 0
        ? 'Todavía no cargaste materias.'
        : mostrar === 'cursando' ? `No hay materias en estado ${getLabel('cursando')}.` : 'Ninguna materia cumple estos filtros.',
    };
  })();

  const ORDEN_ESTADOS_FILTRO: EstadoMateria[] = ['exonerado', 'aprobado', 'cursando', 'reprobado', 'recursar', 'por_cursar'];
  const estadosOcultos = (config.carreraFiltroEstadosOcultos ?? []).filter(e => e !== 'aprobado' || config.usarEstadoAprobado);
  const filtroActivo = estadosOcultos.length > 0;
  const materiaVisible = (m: Materia) => !estadosOcultos.includes(calcularEstadoFinal(m, config));
  const estadosEnUso = new Set(materias.map(m => calcularEstadoFinal(m, config)));
  const estadosListados = ORDEN_ESTADOS_FILTRO.filter(e =>
    (e !== 'aprobado' || config.usarEstadoAprobado) && (estadosEnUso.has(e) || estadosOcultos.includes(e))
  );
  const toggleEstadoFiltro = (e: EstadoMateria) => actualizarConfig({
    carreraFiltroEstadosOcultos: estadosOcultos.includes(e) ? estadosOcultos.filter(x => x !== e) : [...estadosOcultos, e],
  });
  const limpiarFiltro = () => actualizarConfig({ carreraFiltroEstadosOcultos: [] });
  const semestresVisibles = semestres.filter(sem => materias.some(m => m.semestre === sem && materiaVisible(m)));

  const mapaExpandido = config.semestreExpandidoMap ?? {};
  const isExpandido = (sem: number) => mapaExpandido[String(sem)] !== undefined ? mapaExpandido[String(sem)] : true;
  const toggleSemestre = (sem: number) => actualizarConfig({ semestreExpandidoMap: { ...mapaExpandido, [String(sem)]: !isExpandido(sem) } });
  const todosExpandidos = semestresVisibles.every(s => isExpandido(s));
  const toggleTodos = () => {
    const nuevo = !todosExpandidos;
    actualizarConfig({
      semestreExpandidoMap: { ...mapaExpandido, ...Object.fromEntries(semestresVisibles.map(s => [String(s), nuevo])) },
    });
  };

  const irAEditar = (m: Materia) => navigation.navigate('EditMateria', { materiaId: m.id });

  // Punto 17: aviso con las previas faltantes y opción de marcar igual
  const [avisoRequisitos, setAvisoRequisitos] = useState<{ materia: Materia; faltantes: RequisitosFaltantes } | null>(null);
  const marcarCursandoCard = (materia: Materia) => {
    const nueva = empezarACursar(
      materia, config.oportunidadesExamenDefault, calcularEstadoFinal(materia, config) === 'por_cursar',
    );
    guardarMateria(nueva);
    const aviso = avisoFaltasAnteriores(nueva);
    if (aviso) showAviso('Empezás sin faltas', aviso);
  };

  const handleToggleCursandoCard = (materia: Materia, v: boolean) => {
    if (!v) {
      guardarMateria(dejarDeCursar(materia));
      return;
    }
    const r = requisitosFaltantes(
      materia,
      materias.filter(m => m.id !== materia.id),
      m => calcularEstadoFinal(m, config),
      creditosAcumulados(materias, config),
      config.aprobadoHabilitaPrevias,
    );
    if (!faltanRequisitos(r)) {
      marcarCursandoCard(materia);
      return;
    }
    setAvisoRequisitos({ materia, faltantes: r });
  };

  useEffect(() => {
    if (config.modoExamen !== 'automatico') return;
    const hoy = hoyIso();
    const pendientes = periodosTerminadosPendientes(config, hoy);
    if (pendientes.length === 0) {
      if (config.examenRevisadoHasta !== hoy) actualizarConfig({ examenRevisadoHasta: hoy });
      return;
    }
    const antes = useStore.getState().materias;
    const sinOportunidades = decrementarPeriodoExamen(vecesADescontar(config, pendientes));
    const aviso = textoDescuento(antes, useStore.getState().materias);
    if (aviso) showAviso('Terminó un período de examen', aviso);
    actualizarConfig({ fechasEjecutadas: [...config.fechasEjecutadas, ...pendientes], examenRevisadoHasta: hoy });
    if (sinOportunidades.length > 0) {
      const nombres = sinOportunidades.map(m => m.nombre).join(', ');
      showAlert('Materias sin oportunidades', `Las siguientes materias pasaron a ${getLabel('recursar')}:\n\n${nombres}`);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- corre una sola vez al montar para verificar períodos de examen pendientes
  }, []);

  // Al cambiar de perfil (o eliminar el activo) los refs quedan con datos del
  // perfil anterior. Resetearlos aquí, antes del useEffect de felicitaciones,
  // garantiza que ese efecto solo inicialice en lugar de disparar modales falsos.
  useEffect(() => {
    avanceRef.current = null;
  }, [perfilActivoId]);

  useEffect(() => {
    if (materias.length === 0) return;
    const ahora = avanceDe(materias.map(m => ({
      id: m.id, semestre: m.semestre, exonerada: calcularEstadoFinal(m, config) === 'exonerado',
    })));
    const antes = avanceRef.current;
    avanceRef.current = ahora;
    // Cambiar las reglas (umbrales) no es exonerar ni dejar de exonerar una materia.
    const reglas = [config.umbralExoneracion, config.umbralAprobacion, config.umbralPorExamen, config.umbralExamenExoneracion].join('|');
    const mismasReglas = reglasRef.current === reglas;
    reglasRef.current = reglas;
    // Primera vez: solo queda anotado, no se muestra nada
    if (!antes || !mismasReglas) return;

    const ganados = logrosGanados(antes, ahora);
    const deshechos = logrosDeshechos(antes, ahora);
    if (ganados.length === 0 && deshechos.length === 0) return;

    // Los logros se registran siempre; los ajustes de felicitaciones solo deciden si aparece el cartel.
    const logrosActuales = useStore.getState().config.logros ?? [];
    const logros = actualizarLogros(logrosActuales, ganados, deshechos, hoyIso());
    if (logros.length !== logrosActuales.length) actualizarConfig({ logros });

    const conSemestre = config.mostrarFelicitaciones !== false;
    const conAnio = config.mostrarFelicitacionesAnio !== false;
    if (ganados.some(g => g.tipo === 'carrera')) {
      if (conSemestre || conAnio) {
        setColaFelicitaciones(q => [...q, { titulo: '🏆 ¡Carrera completa!', frase: FRASE_CARRERA_COMPLETA }]);
      }
      return;
    }

    const mensajes: { titulo: string; frase: string }[] = [];
    const sem = ganados.find(g => g.tipo === 'semestre')?.numero;
    if (conSemestre && sem !== undefined) {
      const semsRestantes = new Set(materias.map(m => m.semestre)).size - ahora.semestres.size;
      if (semsRestantes === 1) {
        mensajes.push({ titulo: `🎯 ¡${sem}° semestre completo!`, frase: FRASE_UN_SEMESTRE_RESTANTE });
      } else if (semsRestantes === 2) {
        mensajes.push({ titulo: `🎯 ¡${sem}° semestre completo!`, frase: FRASE_DOS_SEMESTRES_RESTANTES });
      } else {
        const { frase, nuevasUsadas } = elegirFrase(config.frasesUsadas ?? []);
        actualizarConfig({ frasesUsadas: nuevasUsadas });
        mensajes.push({ titulo: `🎉 ¡${sem}° semestre completo!`, frase });
      }
    }
    const anio = ganados.find(g => g.tipo === 'anio')?.numero;
    if (conAnio && anio !== undefined) {
      const aniosRestantes = new Set(materias.map(m => anioDe(m.semestre))).size - ahora.anios.size;
      if (aniosRestantes === 1) {
        mensajes.push({ titulo: `🎯 ¡Año ${anio}° completo!`, frase: FRASE_UN_ANIO_RESTANTE });
      } else {
        const { frase, nuevasUsadas } = elegirFraseAnio(config.frasesAnioUsadas ?? []);
        actualizarConfig({ frasesAnioUsadas: nuevasUsadas });
        mensajes.push({ titulo: `🎉 ¡Año ${anio}° completo!`, frase });
      }
    }
    if (mensajes.length > 0) setColaFelicitaciones(q => [...q, ...mensajes]);
  }, [materias, config]);

  /** Suma las materias del archivo que no están en la carrera; las que ya están no se tocan. */
  const agregarImportadas = (datos: CarreraImportada) => {
    if (datos.materias.length > 500) throw new Error('El máximo es 500 materias por importación.');
    const { materias: actuales, config: cfg } = useStore.getState();
    return importarCarreraJson(actuales, datos.materias, 'solo_nuevas', cfg.oportunidadesExamenDefault);
  };

  const handleImportar = async () => {
    let datos: Awaited<ReturnType<typeof importarCarrera>>;
    try {
      datos = await importarCarrera();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Error al leer el archivo';
      showAlert('Error al importar', msg);
      return;
    }
    if (!datos) return;
    try {
      const { materias: lista, avisos } = agregarImportadas(datos);
      const nuevas = lista.length - materias.length;
      if (nuevas === 0) showAviso('No hay materias nuevas', 'Todas las del archivo ya están en tu carrera.');
      else setConfirmImportar({ datos, nuevas, avisos });
    } catch (e) {
      showAlert('No se puede importar', e instanceof Error ? e.message : 'El archivo no tiene el formato esperado.');
    }
  };

  const doImportar = async (datos: CarreraImportada) => {
    if (!(await hacerCopiaPrevia('importar'))) return;
    // Resetear refs para que el useEffect de felicitaciones no dispare modales
    // al detectar semestres/años "nuevos" que venían ya exonerados en el import.
    avanceRef.current = null;
    const { materias: lista } = agregarImportadas(datos);
    const combinados = combinarTipos(config.tiposFormacion, datos.tipos, datos.materias);
    if (combinados.length !== config.tiposFormacion.length) {
      actualizarConfig({ tiposFormacion: combinados });
    }
    // Quedan numeradas por semestre, igual que al agregarlas a mano.
    reemplazarMaterias(renumerarMaterias(lista, lista[0]));
  };

  const handlePeriodoExamen = () => setShowConfirmPeriodo(true);

  const doDecrementar = () => {
    const sinOportunidades = decrementarPeriodoExamen();
    if (sinOportunidades.length > 0) {
      const nombres = sinOportunidades.map(m => m.nombre).join(', ');
      showAlert('Materias sin oportunidades', `Las siguientes materias pasaron a ${getLabel('recursar')}:\n\n${nombres}`);
    }
  };


  const hasImgBg = fondoPantalla?.tipo === 'imagen' && !!fondoPantalla.valor;
  const opacidadPct = useStore(s => s.config.temaPersonalizado?.opacidadSuperficie ?? 85);
  const surfaceBg = hasImgBg ? tema.superficie + hexOpacity(opacidadPct) : tema.superficie;
  const fondoStyle = fondoPantalla?.tipo === 'color' ? { backgroundColor: fondoPantalla.valor } : {};
  const isMovible = hasImgBg && !!fondoPantalla?.movible;
  const bgHeight = contentHeight + screenHeight;
  const bgTranslateY = React.useMemo(
    () => (isMovible ? Animated.multiply(scrollAnim, -1) : new Animated.Value(0)),
    [isMovible, scrollAnim],
  );

  React.useEffect(() => {
    const savedY = scrollPositions.current[claveScroll] ?? 0;
    setTimeout(() => {
      scrollRef.current?.scrollTo({ y: savedY, animated: false });
    }, 0);
  }, [claveScroll]);

  const contenido = (
    <View style={{ flex: 1, backgroundColor: fondoPantalla ? 'transparent' : tema.fondo }}>
      {/* Selector de perfil */}
      {cabeceraOculta ? null : isWeb ? (
        <View style={{ backgroundColor: surfaceBg, paddingHorizontal: 20, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: tema.borde, flexDirection: 'row', alignItems: 'center' }}>
          <TouchableOpacity
            ref={ancla('perfil')}
            onPress={() => setMostrarPerfilSheet(true)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: tema.tarjeta,
              borderWidth: 1,
              borderColor: tema.borde,
              borderRadius: 8,
              paddingHorizontal: 12,
              paddingVertical: 7,
              gap: 6,
            }}
          >
            <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 13 }}>⚡</Text>
            <Text style={{ color: tema.texto, fontSize: 13, fontWeight: '600', maxWidth: 220 }} numberOfLines={1}>
              {perfiles.find(p => p.id === perfilActivoId)?.nombre ?? 'Perfil'}
            </Text>
            <Text style={{ color: tema.textoSecundario, fontSize: 11 }}>▼</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <TouchableOpacity
          ref={ancla('perfil')}
          onPress={() => setMostrarPerfilSheet(true)}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 16,
            paddingTop: 12,
            paddingBottom: 4,
            backgroundColor: surfaceBg,
          }}
        >
          <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 13, fontWeight: '700' }}>⚡</Text>
          <Text
            style={{
              color: tema.texto,
              fontSize: 13,
              fontWeight: '600',
              marginLeft: 4,
              maxWidth: 200,
            }}
            numberOfLines={1}
          >
            {perfiles.find(p => p.id === perfilActivoId)?.nombre ?? 'Perfil'}
          </Text>
          <Text style={{ color: tema.textoSecundario, fontSize: 11, marginLeft: 4 }}>▼</Text>
        </TouchableOpacity>
      )}

      {/* Resumen */}
      {!cabeceraOculta && (() => {
        const metaCreditos = sinRuido(materias.reduce((acc, m) => acc + m.creditosQueDA, 0));
        return (
          <CifrasCarrera
            estilo={config.carreraCifrasEstilo ?? 'simple'}
            fondo={surfaceBg}
            cifras={[
              { valor: creditos, meta: metaCreditos, etiqueta: 'Créditos', onPress: () => setModalCreditos(true) },
              { valor: exoneradas, meta: materias.length, etiqueta: getLabel('exonerado'), onPress: () => setModalExoneradas(true) },
              { valor: disponibles, etiqueta: 'Disponibles', onPress: () => setModalDisponibles(true) },
            ]}
          />
        );
      })()}

      {/* Pestañas */}
      {!cabeceraOculta && <View style={{ flexDirection: 'row', backgroundColor: surfaceBg, borderBottomWidth: 1, borderBottomColor: tema.borde }}>
        {(Object.keys(VISTA_LABELS) as Vista[]).map(v => (
          <TouchableOpacity
            accessibilityRole="button" {...estadoA11y({ selected: vista === v })}
            key={v}
            ref={ancla(`vista-${v}`)}
            onPress={() => setVista(v)}
            style={{ flex: 1, padding: 10, alignItems: 'center', borderBottomWidth: 2, borderBottomColor: vista === v ? (tema.acentoLineas ?? tema.acento) : 'transparent' }}
          >
            <Text numberOfLines={1} maxFontSizeMultiplier={1.4} style={{ color: vista === v ? (tema.acentoTexto ?? tema.acento) : tema.textoSecundario, fontWeight: '600' }}>{VISTA_LABELS[v]}</Text>
          </TouchableOpacity>
        ))}
      </View>}

      {/* Mapa: selector de vista y, en Completo, la materia elegida siempre a la vista */}
      {vista === 'mapa' && (
        <View style={{ backgroundColor: surfaceBg, borderBottomWidth: 1, borderBottomColor: tema.borde }}>
          <View style={{ flexDirection: 'row' }}>
            {(Object.keys(VISTA_MAPA_LABELS) as VistaMapa[]).map(v => (
              <TouchableOpacity
                key={v}
                ref={ancla(`mapa-${v}`)}
                onPress={() => cambiarVistaMapa(v)}
                accessibilityRole="button"
                {...estadoA11y({ selected: vistaMapa === v })}
                style={{ flex: 1, paddingVertical: 10, paddingHorizontal: 4, alignItems: 'center', borderBottomWidth: 2, borderBottomColor: vistaMapa === v ? (tema.acentoLineas ?? tema.acento) : 'transparent' }}
              >
                <Text numberOfLines={1} style={{ color: vistaMapa === v ? (tema.acentoTexto ?? tema.acento) : tema.textoSecundario, fontWeight: '600', fontSize: 13 }}>
                  {VISTA_MAPA_LABELS[v]}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          {vistaMapa === 'completo' && materias.length > 0 && (() => {
            const c = elegidaMapa ? cadenaDe(materias, elegidaMapa.id) : null;
            return (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 60, paddingHorizontal: 14, paddingVertical: 8 }}>
                {elegidaMapa && c ? (
                  <>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text numberOfLines={1} style={{ color: tema.texto, fontSize: 14, fontWeight: '700' }}>{elegidaMapa.numero} · {elegidaMapa.nombre}</Text>
                      <Text style={{ color: tema.textoSecundario, fontSize: 12, marginTop: 2 }}>
                        {getLabelSingular(calcularEstadoFinal(elegidaMapa, config))} · necesita {c.previas.length + (c.opciones?.length ?? 0) + c.previasIndirectas.length} antes · abre {c.habilita.length + c.habilitaIndirectas.length} después
                      </Text>
                    </View>
                    <TouchableOpacity
                      ref={ancla('ver-cadena')}
                      onPress={() => abrirMapa(elegidaMapa, 'cadena')}
                      accessibilityRole="button"
                      hitSlop={6}
                      style={{ paddingHorizontal: 12, paddingVertical: 9, borderRadius: 9, backgroundColor: tema.acentoFondo ?? tema.acento }}
                    >
                      <Text style={{ color: tema.sobreAcento, fontSize: 13, fontWeight: '600' }}>Ver cadena</Text>
                    </TouchableOpacity>
                  </>
                ) : (
                  <Text style={{ color: tema.textoSecundario, fontSize: 13, flex: 1 }}>Tocá una materia para ver qué necesita antes y qué abre después.</Text>
                )}
              </View>
            );
          })()}
        </View>
      )}

      {/* Búsqueda: subpestañas + chips de filtros a la vista */}
      {vista === 'busqueda' && (() => {
        const estadosChips = ORDEN_ESTADOS_FILTRO.filter(e => e !== 'aprobado' || config.usarEstadoAprobado);
        const conteoEstados = contarPorEstado(materias.map(m => calcularEstadoFinal(m, config)));
        const conteoTipos = contarMateriasPorTipo(materias);
        return (
          <View style={{ backgroundColor: surfaceBg, borderBottomWidth: 1, borderBottomColor: tema.borde }}>
            <View style={{ flexDirection: 'row' }}>
              {(Object.keys(etiquetaMostrar) as Mostrar[]).map(k => (
                <TouchableOpacity
                  key={k}
                  onPress={() => { setMostrar(k); setMateriaPinned(null); }}
                  accessibilityRole="button"
                  {...estadoA11y({ selected: mostrar === k })}
                  style={{ flex: 1, paddingVertical: 8, paddingHorizontal: 4, alignItems: 'center', borderBottomWidth: 2, borderBottomColor: mostrar === k ? (tema.acentoLineas ?? tema.acento) : 'transparent' }}
                >
                  <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ color: mostrar === k ? (tema.acentoTexto ?? tema.acento) : tema.textoSecundario, fontWeight: '600', fontSize: 13 }}>
                    {etiquetaMostrar[k]}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <FiltrosBusqueda
              claveCierre={mostrar}
              mostrarEstados={mostrar === 'todas' && estadosChips.length > 0}
              opcionesEstado={estadosChips.map(e => ({ clave: e, etiqueta: getLabel(e), icono: getIcono(e), color: getColor(e), cantidad: conteoEstados[e] ?? 0 }))}
              opcionesTipo={tiposFormacion.map(t => ({ clave: t, etiqueta: t, cantidad: conteoTipos[normalizarTipo(t)] ?? 0 }))}
              estadosSel={filtroEstados}
              tiposSel={filtroTipos}
              onAlternarEstado={e => { setFiltroEstados(prev => alternarEnLista(prev, e as EstadoMateria)); setMateriaPinned(null); }}
              onAlternarTipo={t => { setFiltroTipos(prev => alternarEnLista(prev, t)); setMateriaPinned(null); }}
              onVaciarEstados={() => { setFiltroEstados([]); setMateriaPinned(null); }}
              onVaciarTipos={() => { setFiltroTipos([]); setMateriaPinned(null); }}
              onLimpiar={() => { setFiltroEstados([]); setFiltroTipos([]); setMateriaPinned(null); }}
            />
          </View>
        );
      })()}

      <Animated.ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 12, paddingBottom: 100 + altoTeclado, ...COLUMNA_LISTA }}
        // Con el teclado abierto, tocar un resultado lo elige de una; sin esto el primer toque solo cierra el teclado.
        keyboardShouldPersistTaps="handled"
        onScroll={Animated.event(
          [{ nativeEvent: { contentOffset: { y: scrollAnim } } }],
          {
            useNativeDriver: true,
            listener: (e: any) => {
              scrollPositions.current[claveScroll] = e.nativeEvent.contentOffset.y;
            },
          },
        )}
        scrollEventThrottle={16}
        onContentSizeChange={(_, h) => setContentHeight(h)}
      >
        {/* VISTA CARRERA */}
        {vista === 'carrera' && (
          <>
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginBottom: 8 }}>
              <View>
                <TouchableOpacity
                  onPress={() => setModalFiltro(true)}
                  style={{
                    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, backgroundColor: tema.tarjeta,
                    borderWidth: 1, borderColor: filtroActivo ? (tema.acentoLineas ?? tema.acento) : 'transparent',
                  }}
                >
                  <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 13, fontWeight: '600' }}>Filtrar</Text>
                </TouchableOpacity>
                {filtroActivo && (
                  <View style={{
                    position: 'absolute', top: -3, right: -3, width: 10, height: 10,
                    borderRadius: 5, backgroundColor: tema.acentoFondo ?? tema.acento,
                  }} />
                )}
              </View>
              <View>
                <Pressable
                  onPress={toggleTodos}
                  onHoverIn={() => setTooltipExpandir(true)}
                  onHoverOut={() => setTooltipExpandir(false)}
                  accessibilityRole="button"
                  accessibilityLabel={todosExpandidos ? 'Colapsar todos los semestres' : 'Expandir todos los semestres'}
                  style={({ pressed }) => ({
                    paddingHorizontal: 12, paddingVertical: 4, borderRadius: 14, backgroundColor: tema.tarjeta,
                    opacity: pressed ? 0.7 : 1,
                  })}
                >
                  <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 16, fontWeight: '700' }}>⇕</Text>
                </Pressable>
                {tooltipExpandir && (
                  <View pointerEvents="none" style={{
                    position: 'absolute', top: '100%', right: 0, marginTop: 4, zIndex: 10,
                    backgroundColor: tema.superficie, borderRadius: 6, borderWidth: 1, borderColor: tema.borde,
                    paddingHorizontal: 8, paddingVertical: 4,
                  }}>
                    <Text style={{ color: tema.texto, fontSize: 12 }} numberOfLines={1}>
                      {todosExpandidos ? 'Colapsar todo' : 'Expandir todo'}
                    </Text>
                  </View>
                )}
              </View>
            </View>
            {semestresVisibles.map(sem => {
              const i = semestres.indexOf(sem);
              return (
                <SemestreSection
                  key={sem}
                  semestre={sem}
                  materias={materias.filter(m => m.semestre === sem && materiaVisible(m))}
                  totalMaterias={materias.filter(m => m.semestre === sem).length}
                  todasLasMaterias={materias}
                  config={config}
                  colorAcento={coloresSem[i] ?? coloresSem[i % coloresSem.length]}
                  onEditar={irAEditar}
                  onVerCadena={m => abrirMapa(m, 'cadena')}
                  expandidoExterno={isExpandido(sem)}
                  onToggle={() => toggleSemestre(sem)}
                  webGrid={dosColumnas}
                  onToggleCursando={handleToggleCursandoCard}
                  onAgregar={semestre => navigation.navigate('CrearMateria', {
                    // Punto 48: semestre y créditos necesarios precargados (editables)
                    semestre,
                    creditosNecesarios: creditosSugeridos(materias, semestre),
                  })}
                />
              );
            })}
            {filtroActivo && semestresVisibles.length === 0 && (
              <View style={{ alignItems: 'center', paddingVertical: 32, gap: 12 }}>
                <Text style={{ color: tema.textoSecundario, fontSize: 14, textAlign: 'center' }}>
                  El filtro oculta todas las materias.
                </Text>
                <TouchableOpacity
                  onPress={limpiarFiltro}
                  style={{ paddingHorizontal: 16, paddingVertical: 8, borderRadius: 14, backgroundColor: tema.acentoFondo ?? tema.acento }}
                >
                  <Text style={{ color: tema.sobreAcento, fontWeight: '600' }}>Mostrar todos</Text>
                </TouchableOpacity>
              </View>
            )}
          </>
        )}

        {/* VISTA MAPA */}
        {vista === 'mapa' && vistaMapa === 'completo' && (
          <View ref={ancla('mapa')} collapsable={false} onLayout={e => { mapaY.current = e.nativeEvent.layout.y; }}>
            {materias.length === 0 ? (
              <Text style={{ color: tema.textoSecundario, fontSize: 14, textAlign: 'center', paddingVertical: 32 }}>Todavía no cargaste materias.</Text>
            ) : (
              <MapaCompleto
                key={perfilActivoId}
                materias={materias}
                config={config}
                elegidaId={elegidaMapa?.id ?? null}
                onElegir={id => { elegirEnMapa(id); if (id) avisarTutorial('elegidaMapa'); }}
                onPosicion={y => scrollRef.current?.scrollTo({ y: Math.max(0, mapaY.current + y - 120), animated: true })}
                fondo={tema.superficie}
              />
            )}
          </View>
        )}
        {vista === 'mapa' && vistaMapa === 'cadena' && (
          <View ref={ancla('cadena')} collapsable={false}>
            <CadenaPrevias key={perfilActivoId} materias={materias} config={config} elegidaId={elegidaMapa?.id ?? null} onElegir={irEnMapa} />
          </View>
        )}
        {vista === 'mapa' && vistaMapa === 'camino' && (
          <View ref={ancla('camino')} collapsable={false}>
            <CaminoMateria key={perfilActivoId} materias={materias} config={config} elegidaId={elegidaMapa?.id ?? null} onElegir={irEnMapa} />
          </View>
        )}
        {enSemestre && (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}>
              <TouchableOpacity accessibilityRole="button"
                onPress={() => setSemestreActual(s => { const i = semestres.indexOf(s); return i > 0 ? semestres[i - 1] : Math.max(1, s - 1); })}
                accessibilityLabel="Semestre anterior"
                style={{ paddingHorizontal: 4 }}
              >
                <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 20 }}>◀</Text>
              </TouchableOpacity>
              <ScrollView
                ref={chipsSemRef}
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ flex: 1 }}
                contentContainerStyle={{ gap: 6, paddingVertical: 2 }}
                onLayout={e => setChipsSemAncho(e.nativeEvent.layout.width)}
              >
                {semestres.map((sem, i) => {
                  const activo = sem === semestreActual;
                  const colorSem = coloresSem[i] ?? tema.acentoFondo ?? tema.acento;
                  return (
                    <TouchableOpacity
                      key={sem}
                      onPress={() => setSemestreActual(sem)}
                      onLayout={e => {
                        const { x, width } = e.nativeEvent.layout;
                        chipsSemLayout.current[sem] = { x, w: width };
                        if (activo) centrarChipSem(sem, false);
                      }}
                      accessibilityRole="button"
                      {...estadoA11y({ selected: activo })}
                      accessibilityLabel={`${sem}° semestre`}
                      style={{
                        minWidth: 40, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, alignItems: 'center',
                        borderWidth: 1, borderColor: activo ? colorSem : tema.borde,
                        backgroundColor: activo ? colorSem : tema.tarjeta,
                      }}
                    >
                      <Text style={{ color: activo ? textoSobre(colorSem) : tema.textoSecundario, fontSize: 13, fontWeight: activo ? '700' : '500' }}>
                        {sem}°
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
              <TouchableOpacity accessibilityRole="button"
                onPress={() => setSemestreActual(s => { const i = semestres.indexOf(s); return i >= 0 && i < semestres.length - 1 ? semestres[i + 1] : Math.min(s + 1, semestres.length > 0 ? semestres[semestres.length - 1] : s); })}
                accessibilityLabel="Semestre siguiente"
                style={{ paddingHorizontal: 4 }}
              >
                <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 20 }}>▶</Text>
              </TouchableOpacity>
            </View>
            {(() => {
              const delSem = materias.filter(m => m.semestre === semestreActual);
              return (
                <>
                  <Text style={{ color: tema.texto, fontSize: 16, fontWeight: '700', marginBottom: 8, textAlign: 'center' }}>
                    {semestreActual}° Semestre
                    <Text style={{ color: tema.textoSecundario, fontSize: 13, fontWeight: '400' }}>
                      {'  ·  '}{delSem.length} materia{delSem.length !== 1 ? 's' : ''}
                    </Text>
                  </Text>
                  {renderMateriasList(delSem)}
                </>
              );
            })()}
          </>
        )}

        {/* VISTA BÚSQUEDA */}
        {vista === 'busqueda' && (
          <>
            {/* Buscador + botón "Previa de / Sus previas" (con una materia marcada) */}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', backgroundColor: tema.tarjeta, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, gap: 8 }}>
                <Text style={{ color: tema.textoSecundario, fontSize: 16 }}>🔍</Text>
                <TextInput
                  accessibilityLabel="Buscar materia"
                  style={{ flex: 1, minWidth: 0, color: tema.texto, fontSize: 14 }}
                  placeholder={placeholderBusqueda('nombre', materias)}
                  placeholderTextColor={tema.textoSecundario}
                  value={textoBusqueda}
                  onChangeText={v => {
                    setTextoBusqueda(v);
                    setMateriaPinned(null);
                  }}
                  autoCorrect={false}
                />
                {textoBusqueda.length > 0 && (
                  <TouchableOpacity accessibilityRole="button" onPress={() => { setTextoBusqueda(''); setMateriaPinned(null); }} accessibilityLabel="Borrar búsqueda">
                    <Text style={{ color: tema.textoSecundario, fontSize: 18, lineHeight: 20 }}>✕</Text>
                  </TouchableOpacity>
                )}
              </View>
              {pinnedActual && (
                <TouchableOpacity
                  onPress={() => setRelacionPrevias(r => r === 'previa_de' ? 'sus_previas' : 'previa_de')}
                  accessibilityRole="button"
                  accessibilityLabel={`Mostrar: ${etiquetaRelacion[relacionPrevias]}. Tocar para cambiar`}
                  style={{
                    paddingHorizontal: 12, paddingVertical: 9, borderRadius: 16,
                    borderWidth: 1, borderColor: tema.acentoLineas ?? tema.acento,
                    backgroundColor: tema.acentoFondo ?? tema.acento,
                  }}
                >
                  <Text style={{ color: tema.sobreAcento, fontSize: 13, fontWeight: '600' }}>{etiquetaRelacion[relacionPrevias]}</Text>
                </TouchableOpacity>
              )}
            </View>

            {pinnedActual ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 12, flex: 1 }}>
                  📌 Marcada: {pinnedActual.nombre}
                </Text>
                <TouchableOpacity
                  ref={ancla('ver-mapa')}
                  onPress={() => abrirMapa(pinnedActual, 'completo')}
                  accessibilityRole="button"
                  accessibilityLabel={`Ver ${pinnedActual.nombre} en el mapa`}
                  hitSlop={6}
                  style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, borderWidth: 1, borderColor: tema.acentoLineas ?? tema.acento }}
                >
                  <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 13, fontWeight: '600' }}>Ver en el mapa</Text>
                </TouchableOpacity>
              </View>
            ) : !hayTextoBusqueda && resultadoBusqueda.total > 0 ? (
              <Text style={{ color: tema.textoSecundario, marginBottom: 6, fontSize: 11 }}>
                {isWeb ? 'Hacé clic derecho en una materia' : 'Mantené apretada una materia'} para marcarla y ver sus previas.
              </Text>
            ) : null}

            {resultadoBusqueda.total === 0 ? (
              /* Sin resultados */
              <View style={{ alignItems: 'center', paddingVertical: 32, gap: 8 }}>
                <Text style={{ fontSize: 28 }}>🔎</Text>
                <Text style={{ color: tema.texto, fontSize: 15, fontWeight: '700', textAlign: 'center' }}>
                  {hayTextoBusqueda ? `Sin resultados para "${textoBusqueda.trim()}"` : 'Sin resultados'}
                </Text>
                <Text style={{ color: tema.textoSecundario, fontSize: 13, textAlign: 'center' }}>
                  {resultadoBusqueda.vacio}
                </Text>
                {(filtrosVistaActivos || hayTextoBusqueda) && (
                  <TouchableOpacity
                    onPress={() => {
                      if (filtrosVistaActivos) limpiarFiltrosBusqueda();
                      else { setTextoBusqueda(''); setMateriaPinned(null); }
                    }}
                    style={{ marginTop: 6, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 14, backgroundColor: tema.acentoFondo ?? tema.acento }}
                  >
                    <Text style={{ color: tema.sobreAcento, fontWeight: '600' }}>
                      {filtrosVistaActivos ? 'Limpiar filtros' : 'Borrar búsqueda'}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            ) : (
              <>
                {resultadoBusqueda.resumen && (
                  <Text style={{ color: tema.textoSecundario, fontSize: 12, marginBottom: 10 }}>{resultadoBusqueda.resumen}</Text>
                )}
                {resultadoBusqueda.secciones.map((sec, i) => (
                  <React.Fragment key={sec.titulo ?? i}>
                    {sec.titulo && (
                      <Text style={{ color: tema.acentoTexto ?? tema.acento, fontWeight: '700', fontSize: 13, marginBottom: 8, marginTop: i > 0 ? 12 : 0 }}>
                        {sec.titulo}
                      </Text>
                    )}
                    <View ref={i === 0 ? ancla('busqueda-lista') : undefined} collapsable={false}>
                    {renderMateriasList(sec.lista, {
                      resaltar: hayTextoBusqueda ? textoBusqueda : undefined,
                      fijable: true,
                    })}
                    </View>
                  </React.Fragment>
                ))}
                {resultadoBusqueda.avisoRelacion && (
                  <Text style={{ color: tema.textoSecundario, fontSize: 13, textAlign: 'center', paddingVertical: 16 }}>
                    {resultadoBusqueda.avisoRelacion}
                  </Text>
                )}
              </>
            )}
          </>
        )}
      </Animated.ScrollView>

      <FabSpeedDial
        acciones={[
          { icono: '✏️', label: 'Agregar Materia/s', onPress: () => setMostrarAgregar(true) },
          { icono: '📤', label: 'Compartir Carrera por QR', onPress: () => setMostrarQrShare(true) },
          ...(!isWeb ? [{ icono: '📷', label: 'Escanear QR de Carrera', onPress: () => setMostrarQrScanner(true) }] : []),
          ...(config.modoExamen === 'manual'
            ? [{ icono: '📅', label: 'Período de examen', onPress: handlePeriodoExamen }]
            : []),
        ]}
      />

      <QrShareModal
        visible={mostrarQrShare}
        materias={materias}
        tipos={config.tiposFormacion}
        onCerrar={() => setMostrarQrShare(false)}
      />

      <QrScannerModal
        visible={mostrarQrScanner}
        onCerrar={() => setMostrarQrScanner(false)}
      />

      <PerfilSheet
        visible={mostrarPerfilSheet}
        onCerrar={() => setMostrarPerfilSheet(false)}
      />

      <AgregarMateriaModal
        visible={mostrarAgregar}
        onCerrar={() => setMostrarAgregar(false)}
        onManual={() => navigation.navigate('CrearMateria' as never, {} as never)}
        onImportar={handleImportar}
        onEscanear={!isWeb ? () => setMostrarQrScanner(true) : undefined}
        onIA={() => navigation.navigate('PromptsIA')}
      />

      <AvisoRequisitosModal
        faltantes={avisoRequisitos?.faltantes ?? null}
        labelCursando={getLabel('cursando')}
        onCancelar={() => setAvisoRequisitos(null)}
        onMarcarIgual={() => { if (avisoRequisitos) marcarCursandoCard(avisoRequisitos.materia); setAvisoRequisitos(null); }}
        onVer={m => { setAvisoRequisitos(null); irAEditar(m); }}
      />
      <ConfirmModal
        visible={!!confirmImportar}
        titulo="Importar carrera"
        mensaje={[`Materias nuevas que se agregan: ${confirmImportar?.nuevas ?? 0}. Las que ya tenés no cambian.`, ...(confirmImportar?.avisos ?? [])].join('\n\n')}
        labelConfirmar="Importar"
        onConfirmar={() => { doImportar(confirmImportar!.datos); setConfirmImportar(null); }}
        onCancelar={() => setConfirmImportar(null)}
      />

      <ConfirmModal
        visible={showConfirmPeriodo}
        titulo="Período de examen"
        mensaje={`¿Pasó un período de examen? Se descontará 1 oportunidad a las materias en estado ${estadosConExamen}.`}
        labelConfirmar="Confirmar"
        onConfirmar={() => { setShowConfirmPeriodo(false); doDecrementar(); }}
        onCancelar={() => setShowConfirmPeriodo(false)}
      />

      <FelicitacionAnimada
        visible={colaFelicitaciones.length > 0}
        titulo={colaFelicitaciones[0]?.titulo ?? ''}
        mensaje={colaFelicitaciones[0]?.frase ?? ''}
        onCerrar={() => setColaFelicitaciones(q => q.slice(1))}
      />

      {/* ── Modal: Créditos obtenidos ── */}
      <Modal
        visible={modalCreditos}
        transparent
        animationType="fade"
        onRequestClose={() => setModalCreditos(false)}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 32 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Cerrar"
            style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
            onPress={() => setModalCreditos(false)}
          />
          <View style={{ backgroundColor: tema.tarjeta, borderRadius: 14, padding: 20, width: '100%', maxWidth: 360 }}>
            <Text style={{ color: tema.texto, fontWeight: '700', fontSize: 16, marginBottom: 2 }}>
              Créditos obtenidos
            </Text>
            <Text style={{ color: tema.textoSecundario, fontSize: 13, marginBottom: 10 }}>
              {listaCreditosMostrados.length} materia{listaCreditosMostrados.length !== 1 ? 's' : ''} · {creditosTxt(creditos)}
            </Text>

            {config.usarEstadoAprobado && (
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <Text style={{ color: tema.textoSecundario, fontSize: 13, flex: 1 }}>
                  Incluir {getLabel('aprobado')}
                </Text>
                <Interruptor
                  color={tema.acentoFondo ?? tema.acento}
                  accessibilityLabel={`Incluir ${getLabel('aprobado')}`}
                  value={creditosIncluirAprobado}
                  onValueChange={v => actualizarConfig({ creditosModalIncluirAprobado: v })}
                />
              </View>
            )}

            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <Text style={{ color: tema.textoSecundario, fontSize: 13, flex: 1 }}>Agrupar por tipo</Text>
              <Interruptor
                color={tema.acentoFondo ?? tema.acento}
                accessibilityLabel="Agrupar por tipo"
                value={agruparCreditos}
                onValueChange={v => actualizarConfig({ creditosModalAgruparTipo: v })}
              />
            </View>

            <ScrollView style={{ maxHeight: 320 }} showsVerticalScrollIndicator persistentScrollbar>
              {listaCreditosMostrados.length === 0 ? (
                <Text style={{ color: tema.textoSecundario, textAlign: 'center', paddingVertical: 16, fontSize: 13 }}>
                  Sin créditos obtenidos aún
                </Text>
              ) : (
                (() => {
                  const filaCredito = (mat: Materia, idx: number, total: number) => {
                  const semIdx = semestres.indexOf(mat.semestre);
                  const color = coloresSem[semIdx] ?? coloresSem[semIdx % coloresSem.length];
                  return (
                    <View
                      key={mat.id}
                      style={{
                        flexDirection: 'row', alignItems: 'center', gap: 10,
                        paddingVertical: 9,
                        borderBottomWidth: idx < total - 1 ? 1 : 0,
                        borderBottomColor: tema.borde,
                      }}
                    >
                      <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color, flexShrink: 0 }} />
                      <Text style={{ color: tema.texto, fontSize: 13, flex: 1 }}>
                        {mat.nombre}
                      </Text>
                      <Text style={{ color: tema.textoSecundario, fontSize: 12 }}>
                        {fmtNum(mat.creditosQueDA)} cr
                      </Text>
                    </View>
                  );
                  };
                  if (!agruparCreditos) return listaCreditosMostrados.map((mat, idx) => filaCredito(mat, idx, listaCreditosMostrados.length));
                  return agruparPorTipo(listaCreditosMostrados).map((g, gi) => (
                    <View key={g.tipo ?? '__sin_tipo__'} style={{ marginTop: gi === 0 ? 0 : 10 }}>
                      <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 11, fontWeight: '700', marginBottom: 2 }}>
                        {`${g.tipo ? g.tipo.toUpperCase() : 'SIN TIPO'} · ${fmtNum(g.creditos)} cr`}
                      </Text>
                      {g.materias.map((mat, idx) => filaCredito(mat, idx, g.materias.length))}
                    </View>
                  ));
                })()
              )}
            </ScrollView>

            <TouchableOpacity
              onPress={() => setModalCreditos(false)}
              style={{ marginTop: 16, paddingVertical: 10, backgroundColor: tema.acentoFondo ?? tema.acento, borderRadius: 8, alignItems: 'center' }}
            >
              <Text style={{ color: tema.sobreAcento, fontWeight: '600' }}>Cerrar</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ── Modal: Materias exoneradas ── */}
      <Modal
        visible={modalExoneradas}
        transparent
        animationType="fade"
        onRequestClose={() => setModalExoneradas(false)}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 32 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Cerrar"
            style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
            onPress={() => setModalExoneradas(false)}
          />
          <View style={{ backgroundColor: tema.tarjeta, borderRadius: 14, padding: 20, width: '100%', maxWidth: 360 }}>
            {(() => {
              const listaExoneradas = materias
                .filter(m => calcularEstadoFinal(m, config) === 'exonerado')
                .sort((a, b) => a.semestre !== b.semestre ? a.semestre - b.semestre : a.numero - b.numero);
              return (
                <>
                  <Text style={{ color: tema.texto, fontWeight: '700', fontSize: 16, marginBottom: 2 }}>
                    {getLabel('exonerado')}
                  </Text>
                  <Text style={{ color: tema.textoSecundario, fontSize: 13, marginBottom: 14 }}>
                    {listaExoneradas.length} materia{listaExoneradas.length !== 1 ? 's' : ''}
                  </Text>

                  <ScrollView style={{ maxHeight: 320 }} showsVerticalScrollIndicator persistentScrollbar>
                    {listaExoneradas.length === 0 ? (
                      <Text style={{ color: tema.textoSecundario, textAlign: 'center', paddingVertical: 16, fontSize: 13 }}>
                        Sin materias {getLabel('exonerado').toLowerCase()} aún
                      </Text>
                    ) : (
                      listaExoneradas.map((mat, idx) => (
                        <View
                          key={mat.id}
                          style={{
                            flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
                            paddingVertical: 9,
                            borderBottomWidth: idx < listaExoneradas.length - 1 ? 1 : 0,
                            borderBottomColor: tema.borde,
                          }}
                        >
                          <Text style={{ color: tema.texto, fontSize: 13, flex: 1 }}>
                            {mat.nombre}
                          </Text>
                          <Text style={{ color: tema.textoSecundario, fontSize: 12 }}>
                            Semestre {mat.semestre}°
                          </Text>
                        </View>
                      ))
                    )}
                  </ScrollView>

                  <TouchableOpacity
                    onPress={() => setModalExoneradas(false)}
                    style={{ marginTop: 16, paddingVertical: 10, backgroundColor: tema.acentoFondo ?? tema.acento, borderRadius: 8, alignItems: 'center' }}
                  >
                    <Text style={{ color: tema.sobreAcento, fontWeight: '600' }}>Cerrar</Text>
                  </TouchableOpacity>
                </>
              );
            })()}
          </View>
        </View>
      </Modal>

      {/* ── Modal: Materias disponibles ── */}
      <Modal
        visible={modalDisponibles}
        transparent
        animationType="fade"
        onRequestClose={() => setModalDisponibles(false)}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 32 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Cerrar"
            style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
            onPress={() => setModalDisponibles(false)}
          />
          <ScrollView
            style={{ backgroundColor: tema.tarjeta, borderRadius: 14, width: '100%', maxWidth: 360, flexGrow: 0 }}
            contentContainerStyle={{ padding: 20 }}
          >
            {(() => {
              const primerSem = listaDisponiblesMostradas.filter(m => m.semestre % 2 !== 0);
              const segundoSem = listaDisponiblesMostradas.filter(m => m.semestre % 2 === 0);

              const renderFila = (mat: typeof materias[0], idx: number, lista: typeof materias) => (
                <View
                  key={mat.id}
                  style={{
                    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
                    paddingVertical: 9,
                    borderBottomWidth: idx < lista.length - 1 ? 1 : 0,
                    borderBottomColor: tema.borde,
                  }}
                >
                  <Text style={{ color: tema.texto, fontSize: 13, flex: 1 }}>
                    {mat.nombre}
                  </Text>
                  <Text style={{ color: tema.textoSecundario, fontSize: 12 }}>
                    Semestre {mat.semestre}°
                  </Text>
                </View>
              );

              return (
                <>
                  <Text style={{ color: tema.texto, fontWeight: '700', fontSize: 16, marginBottom: 2 }}>
                    Materias disponibles
                  </Text>
                  <Text style={{ color: tema.textoSecundario, fontSize: 13, marginBottom: 14 }}>
                    {disponibles} materia{disponibles !== 1 ? 's' : ''}
                  </Text>

                  {/* Config de estados */}
                  <View style={{ backgroundColor: tema.superficie, borderRadius: 10, padding: 12, marginBottom: 14, gap: 10 }}>
                    {/* Por cursar */}
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={{ color: tema.texto, fontSize: 13 }}>{getLabel('por_cursar')}</Text>
                      <Interruptor
                        color={tema.acentoFondo ?? tema.acento}
                        accessibilityLabel={getLabel('por_cursar')}
                        value={dispIncluirPorCursar}
                        onValueChange={v => actualizarConfig({ disponiblesModalIncluirPorCursar: v })}
                      />
                    </View>

                    {/* Recursar */}
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={{ color: tema.texto, fontSize: 13 }}>{getLabel('recursar')}</Text>
                      <Interruptor
                        color={tema.acentoFondo ?? tema.acento}
                        accessibilityLabel={getLabel('recursar')}
                        value={dispIncluirRecursar}
                        onValueChange={v => actualizarConfig({ disponiblesModalIncluirRecursar: v })}
                      />
                    </View>

                    {/* Aprobado — solo si usarEstadoAprobado */}
                    {config.usarEstadoAprobado && (
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                        <Text style={{ color: tema.texto, fontSize: 13 }}>{getLabel('aprobado')}</Text>
                        <Interruptor
                          color={tema.acentoFondo ?? tema.acento}
                          accessibilityLabel={getLabel('aprobado')}
                          value={dispIncluirAprobado}
                          onValueChange={v => actualizarConfig({ disponiblesModalIncluirAprobado: v })}
                        />
                      </View>
                    )}
                  </View>

                  <ScrollView style={{ maxHeight: 280 }} nestedScrollEnabled showsVerticalScrollIndicator persistentScrollbar>
                    {listaDisponiblesMostradas.length === 0 ? (
                      <Text style={{ color: tema.textoSecundario, textAlign: 'center', paddingVertical: 16, fontSize: 13 }}>
                        {sinEstadosDisponibles
                          ? 'Elegí al menos un estado para ver materias disponibles.'
                          : 'Sin materias disponibles con estos filtros'}
                      </Text>
                    ) : (
                      <>
                        {primerSem.length > 0 && (
                          <>
                            <Text style={{ color: tema.acentoTexto ?? tema.acento, fontWeight: '700', fontSize: 12, marginBottom: 6 }}>
                              1° semestre del año
                            </Text>
                            {primerSem.map((m, idx) => renderFila(m, idx, primerSem))}
                          </>
                        )}
                        {segundoSem.length > 0 && (
                          <>
                            <Text style={{ color: tema.acentoTexto ?? tema.acento, fontWeight: '700', fontSize: 12, marginTop: primerSem.length > 0 ? 12 : 0, marginBottom: 6 }}>
                              2° semestre del año
                            </Text>
                            {segundoSem.map((m, idx) => renderFila(m, idx, segundoSem))}
                          </>
                        )}
                      </>
                    )}
                  </ScrollView>

                  <TouchableOpacity
                    onPress={() => setModalDisponibles(false)}
                    style={{ marginTop: 16, paddingVertical: 10, backgroundColor: tema.acentoFondo ?? tema.acento, borderRadius: 8, alignItems: 'center' }}
                  >
                    <Text style={{ color: tema.sobreAcento, fontWeight: '600' }}>Cerrar</Text>
                  </TouchableOpacity>
                </>
              );
            })()}
          </ScrollView>
        </View>
      </Modal>

      <Modal visible={modalFiltro} transparent animationType="fade" onRequestClose={() => setModalFiltro(false)}>
        <View style={{
          flex: 1, backgroundColor: 'rgba(0,0,0,0.5)',
          justifyContent: isWeb ? 'center' : 'flex-end', alignItems: isWeb ? 'center' : 'stretch',
          padding: isWeb ? 24 : 0,
        }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Cerrar"
            style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
            onPress={() => setModalFiltro(false)}
          />
          <View style={{
            backgroundColor: tema.superficie, borderRadius: isWeb ? 16 : 0,
            borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 20,
            paddingBottom: isWeb ? 20 : 20 + safeBottomModal,
            ...(isWeb ? { width: '100%', maxWidth: 400 } : HOJA), maxHeight: '100%',
          }}>
            <ScrollView style={{ flexGrow: 0 }}>
            <Text style={{ color: tema.texto, fontWeight: '700', fontSize: 16, marginBottom: 4 }}>
              Mostrar en la carrera
            </Text>
            <Text style={{ color: tema.textoSecundario, fontSize: 12, marginBottom: 16 }}>
              Se ocultan las materias en estados desmarcados, y los semestres que quedan sin materias
            </Text>

            {estadosListados.length === 0 && (
              <Text style={{ color: tema.textoSecundario, fontSize: 13, textAlign: 'center', marginBottom: 16 }}>
                No hay materias cargadas.
              </Text>
            )}

            {estadosListados.map(e => {
              const oculto = estadosOcultos.includes(e);
              return (
                <TouchableOpacity
                  key={e}
                  accessibilityRole="checkbox"
                  {...estadoA11y({ checked: !oculto })}
                  accessibilityLabel={getLabel(e)}
                  onPress={() => toggleEstadoFiltro(e)}
                  style={{
                    flexDirection: 'row', alignItems: 'center', paddingVertical: 12,
                    borderBottomWidth: 1, borderBottomColor: tema.borde, gap: 12,
                  }}
                >
                  <View style={{
                    width: 22, height: 22, borderRadius: 4, borderWidth: 2, borderColor: tema.acentoLineas ?? tema.acento,
                    backgroundColor: !oculto ? (tema.acentoFondo ?? tema.acento) : undefined,
                    alignItems: 'center', justifyContent: 'center',
                  }}>
                    {!oculto && <Text style={{ color: tema.sobreAcento, fontSize: 13 }}>✓</Text>}
                  </View>
                  <Text style={{ fontSize: 16 }}>{getIcono(e)}</Text>
                  <Text style={{ color: tema.texto, fontSize: 14, flex: 1 }}>{getLabel(e)}</Text>
                </TouchableOpacity>
              );
            })}

            {filtroActivo && (
              <TouchableOpacity onPress={limpiarFiltro} style={{ paddingVertical: 12, alignItems: 'center' }}>
                <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 13, fontWeight: '600' }}>Mostrar todos</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              onPress={() => setModalFiltro(false)}
              style={{ marginTop: 8, padding: 12, backgroundColor: tema.acentoFondo ?? tema.acento, borderRadius: 8, alignItems: 'center' }}
            >
              <Text style={{ color: tema.sobreAcento, fontWeight: '700' }}>Listo</Text>
            </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: tema.fondo, ...fondoStyle }}>
      {hasImgBg && (
        <Animated.View
          style={{
            position: 'absolute', top: 0, left: 0,
            width: screenWidth, height: bgHeight,
            transform: [{ translateY: bgTranslateY }],
          }}
        >
          <TiledBackground uri={fondoPantalla!.valor} width={screenWidth} height={bgHeight} />
        </Animated.View>
      )}
      {contenido}
    </View>
  );
}
