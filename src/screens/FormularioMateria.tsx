import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { naranjaAviso, verdeBien } from '../theme/contraste';
import { CajaVentana } from '../components/CajaVentana';
import { ConTeclado } from '../components/ConTeclado';
import { bloqueSinGuardar, mismaMateria, salidaDeCrear, tiposFaltantesDeMaterias, unirCambios } from '../utils/formulario';
import { notaEnTexto } from '../utils/numerosNotas';
import { leerJson } from '../utils/json';
import { paraArchivo } from '../utils/texto';
import { ZonaArchivo } from '../components/ZonaArchivo';
import { View, Text, ScrollView, TextInput, TouchableOpacity, Platform, useWindowDimensions } from 'react-native';
import { EntradaTexto } from '../components/EntradaTexto';
import { ancla, avisarTutorial, desplazable } from '../tutorial/anclas';
import { Modal } from '../components/ModalApp';
import LZString from 'lz-string';
import { QrGrande } from '../components/QrGrande';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRoute, useNavigation, StackActions } from '@react-navigation/native';
import { useStore } from '../store/useStore';
import { showAviso } from '../utils/avisos';
import { borradoBloque, borradoEvaluacion, borradoFalta } from '../utils/deshacer';
import { textoEvaluacionBorrada, useBorradoConDeshacer } from '../utils/useBorradoConDeshacer';
import { useTema } from '../theme/ThemeContext';
import { Materia, Evaluacion, BloqueHorario, TipoBloque, TipoNota, RegistroFalta } from '../types';
import { EvaluacionItem } from '../components/EvaluacionItem';
import { BarraProgresoNotas } from '../components/BarraProgresoNotas';
import { CuantoNecesitas } from '../components/CuantoNecesitas';
import { EvaluacionesQrModal } from '../components/EvaluacionesQrModal';
import { QrScannerModal } from '../components/QrScannerModal';
import { EvaluacionesRecibidasModal } from '../components/EvaluacionesRecibidasModal';
import { conIdsNuevos } from '../utils/evaluacionesQr';
import { ConfirmModal } from '../components/ConfirmModal';
import { conNumerosDe, derivarEstado, calcularNotaTotal, calcularEstadoFinal, creditosAcumulados, avisoPeso } from '../utils/calculos';
import { fechaIsoLocal } from '../utils/plazoExamen';
import { avisoFaltasAnteriores, empezarACursar, dejarDeCursar } from '../utils/cursando';
import { ayudaNotaExamen, fmtNum } from '../utils/ayudas';
import {
  FilaParseada, parsearCSV, parsearJSONMateria, leerICS, expandirEventosICS,
  exportarJSONMateria, generarEjemploCSV, generarEjemploTexto, generarEjemploJSONMateria,
  leerArchivo, compartirArchivo, sumarBloques, avisoRepetidas, bloquesDeFilas,
} from '../utils/horarioImportExport';
import { resumenEvaluaciones, textoIlegibles, MAX_EVALS_IMPORT, esFormatoMultiMateriaEval, normalizarEvaluacionesImportadas, repartirEvaluaciones } from '../utils/importExport';
import { useAlert } from '../contexts/AlertContext';
import { useEstadoEstilo } from '../hooks/useEstadoEstilo';
import { EstadoCursandoFila } from '../components/EstadoCursandoFila';
import { SelectorTipoFormacion } from '../components/SelectorTipoFormacion';
import { nivelContador, gruposQueExceden, faltantesGrupos } from '../utils/formulario';
import { CampoNumerico } from '../components/CampoNumerico';
import { ultimoMaximo } from '../utils/numerosNotas';
import { SelectorFecha } from '../components/SelectorFecha';
import { SelectorHorario } from '../components/SelectorHorario';
import { DIAS_CORTO, diasSemana, escribirFechaFiltro, esIsoValida, fechaDeTexto, hoyIso, rangoDeTexto } from '../utils/calendario';
import { OportunidadesInfo, quitarUsoEn } from '../components/OportunidadesInfo';
import { MAX_SEMESTRE, formatearDecimal, parsearDecimal, textoConTope, textoEditableDecimal } from '../utils/decimal';
import { clasesDeCursada, faltasMaxEfectivas } from '../utils/asistencia';
import { registrarUso, quitarUltimoUso } from '../utils/oportunidades';
import { horariosSugeridos, horariosOcupados } from '../utils/horarioSelector';
import { SelectorDesplegable } from '../components/SelectorDesplegable';
import { MinimosTipoEditor } from '../components/MinimosTipoEditor';
import { PreviasEditor } from '../components/PreviasEditor';
import { MedidorAsistencia } from '../components/MedidorAsistencia';
import { AvisoRequisitosModal } from '../components/AvisoRequisitosModal';
import { ordenarPrevias, requisitosFaltantes, faltanRequisitos, RequisitosFaltantes } from '../utils/previas';
import { encabezadoSemana } from '../utils/calendario';
import { parsearMes } from '../utils/fecha';
import { CampoSalon } from '../components/CampoSalon';
import { SalidaIncompletaModal } from '../components/SalidaIncompletaModal';
import { GuardarAlSalirModal } from '../components/GuardarAlSalirModal';
import { VistaPreviaImportModal } from '../components/VistaPreviaImportModal';
import { EdicionLoteModal } from '../components/EdicionLoteModal';
import { aplicarLote, superpuestasEnLote } from '../utils/bloquesLote';
import { generarICS, nombresTipoDe, materiaTieneEventosICS } from '../utils/exportarICS';
import { estadoA11y } from '../utils/estadoA11y';
import { copiarConAviso } from '../utils/copiar';
import { contar } from '../utils/cantidad';
import { Interruptor } from '../components/Interruptor';
import { fmtMin } from '../utils/horarioSelector';
import { idNuevo } from '../utils/ids';
import { revisarFalta } from '../utils/faltas';


// En web, las filas Cancelar + zona de archivo van en columna: sin flex: 1 cada celda ocupa su alto natural.
const celdaFila = Platform.OS === 'web' ? {} : { flex: 1 };


// ── Helpers de formato ──────────────────────────────────────────────

function fmtFechaBloque(iso: string): string {
  const [y, mo, d] = iso.split('-');
  const dia = DIAS_CORTO[new Date(`${y}-${mo}-${d}T12:00:00`).getDay()];
  return `${dia} ${d}/${mo}/${y}`;
}

/** Convierte "YYYY-MM-DD" a "DD/MM/AAAA" plano */
function isoADDMMAAAA(iso: string): string {
  const [y, mo, d] = iso.split('-');
  return `${d}/${mo}/${y}`;
}

// ── Parser individual (formulario manual) ───────────────────────────
function autoFormatFechaBloque(prev: string, next: string): string {
  return escribirFechaFiltro(next);
}

// ── Fila de bloque de horario (memoizada: evita re-renders masivos al tipear) ──
const BloqueRow = React.memo(function BloqueRow({ bloque, tipoLabel, onEditar, onEliminar, seleccion, onToggleSel }: {
  bloque: BloqueHorario;
  tipoLabel: string;
  onEditar: (b: BloqueHorario) => void;
  onEliminar: (id: string) => void;
  /** Punto 73: undefined = fuera del modo selección */
  seleccion?: boolean;
  onToggleSel?: (id: string) => void;
}) {
  const tema = useTema();
  if (seleccion !== undefined) {
    return (
      <TouchableOpacity
        onPress={() => onToggleSel?.(bloque.id)}
        accessibilityRole="checkbox"
        {...estadoA11y({ checked: seleccion })}
        accessibilityLabel={`${fmtFechaBloque(bloque.fecha)} ${fmtMin(bloque.horaInicio)}`}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: tema.tarjeta, borderRadius: 8, padding: 10, marginBottom: 4,
          borderWidth: 1, borderColor: seleccion ? (tema.acentoLineas ?? tema.acento) : 'transparent' }}
      >
        <View style={{ width: 20, height: 20, borderRadius: 5, borderWidth: 2, alignItems: 'center', justifyContent: 'center',
          borderColor: tema.acentoLineas ?? tema.acento, backgroundColor: seleccion ? (tema.acentoFondo ?? tema.acento) : 'transparent' }}>
          {seleccion && <Text style={{ color: tema.sobreAcento, fontSize: 12, fontWeight: '800' }}>✓</Text>}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: tema.texto, fontSize: 13 }}>
            {fmtFechaBloque(bloque.fecha)}  {fmtMin(bloque.horaInicio)}–{fmtMin(bloque.horaFin)}
          </Text>
          <Text style={{ color: tema.textoSecundario, fontSize: 11 }}>
            {tipoLabel}{bloque.salon ? ` · ${bloque.salon}` : ''}
          </Text>
        </View>
      </TouchableOpacity>
    );
  }
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: tema.tarjeta, borderRadius: 8, padding: 10, marginBottom: 4 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: tema.texto, fontSize: 13 }}>
          {fmtFechaBloque(bloque.fecha)}  {fmtMin(bloque.horaInicio)}–{fmtMin(bloque.horaFin)}
        </Text>
        <Text style={{ color: tema.textoSecundario, fontSize: 11 }}>
          {tipoLabel}{bloque.salon ? ` · ${bloque.salon}` : ''}
        </Text>
      </View>
      <TouchableOpacity
        style={{ paddingHorizontal: 10, paddingVertical: 4 }}
        onPress={() => onEditar(bloque)}
        accessibilityRole="button"
        accessibilityLabel="Editar horario"
      >
        <Text style={{ color: tema.acento, fontSize: 15 }}>✎</Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={{ paddingHorizontal: 6, paddingVertical: 4 }}
        onPress={() => onEliminar(bloque.id)}
        accessibilityRole="button"
        accessibilityLabel="Borrar horario"
      >
        <Text style={{ color: '#F44336' }}>✕</Text>
      </TouchableOpacity>
    </View>
  );
});

const OPCIONES_POR_PAGINA = [10, 20, 40, 60, 80, 100] as const;

// ── Tab bar del formulario ────────────────────────────────────────
type TabEdit = 'general' | 'horarios' | 'asistencia';

function TabBarEdit({ activa, onCambiar, tema, crear }: { activa: TabEdit; onCambiar: (t: TabEdit) => void; tema: any; crear: boolean }) {
  const tabs: { id: TabEdit; icon: string; label: string }[] = [
    { id: 'general',    icon: '📋', label: 'General'    },
    { id: 'horarios',   icon: '📅', label: 'Horarios'   },
    { id: 'asistencia', icon: '🙋', label: 'Asistencia' },
  ];
  return (
    <View style={{ flexDirection: 'row', marginBottom: 16, borderBottomWidth: 1, borderBottomColor: tema.borde }}>
      {tabs.map(t => (
        <TouchableOpacity
          key={t.id}
          ref={crear ? undefined : ancla(`edit-${t.id}`)}
          onPress={() => onCambiar(t.id)}
          style={{ flex: 1, alignItems: 'center', paddingVertical: 10 }}
        >
          <Text style={{ fontSize: 18 }}>{t.icon}</Text>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.4} style={{
            color: activa === t.id ? (tema.acentoTexto ?? tema.acento) : tema.textoSecundario,
            fontSize: 11,
            fontWeight: activa === t.id ? '700' : '400',
            marginTop: 2,
          }}>{t.label}</Text>
          {activa === t.id && (
            <View style={{
              position: 'absolute', bottom: 0, left: 8, right: 8,
              height: 2, backgroundColor: tema.acentoFondo ?? tema.acento, borderRadius: 1,
            }} />
          )}
        </TouchableOpacity>
      ))}
    </View>
  );
}

/** La nota manual como se escribe en el campo, según su tipo. */
function notaManualEnTexto(m: Materia, notaMaxima: number): string {
  if (m.notaManual === null) return '';
  return formatearDecimal(m.tipoNotaManual === 'numero' ? (m.notaManual / 100) * notaMaxima : m.notaManual, 2);
}

/**
 * Formulario de una materia: lo usan Crear materia (`crear`) y Editar materia.
 * Crear guarda recién al tocar el botón, o si se acepta al salir. Editar guarda solo, a medida que se cambia.
 */
export function FormularioMateria({ crear = false }: { crear?: boolean }) {
  const route = useRoute<any>();
  const navigation = useNavigation();
  const { materias, config, guardarMateria, eliminarMateria, actualizarConfig } = useStore();
  const tema = useTema();
  const { fontScale } = useWindowDimensions();
  const { showAlert, showConfirm } = useAlert();
  const { getLabel, getLabelSingular } = useEstadoEstilo();

  /** Elementos que señala el tutorial: cada pantalla registra solo los suyos. */
  const anclaCrear = (id: string) => (crear ? ancla(id) : undefined);
  const anclaEditar = (id: string) => (crear ? undefined : ancla(id));

  // Punto 48: desde "＋ Agregar materia" de un semestre llegan el semestre y los créditos sugeridos
  const semestreInicial: number = route.params?.semestre ?? 1;
  const creditosInicial: number = route.params?.creditosNecesarios ?? 0;
  const materiaOriginal = crear ? undefined : materias.find(m => m.id === route.params?.materiaId);
  const [form, setForm] = useState<Materia>(materiaOriginal ?? {
    id: Date.now().toString(), numero: 0, nombre: '', semestre: semestreInicial,
    creditosQueDA: 0, creditosNecesarios: creditosInicial, previasNecesarias: [], esPreviaDe: [],
    cursando: false,
    usarNotaManual: false, notaManual: null, tipoNotaManual: 'numero',
    evaluaciones: [], oportunidadesExamen: config.oportunidadesExamenDefault,
    tipoFormacion: undefined, bloques: [],
  });
  const formInicial = useRef(form).current;
  const borrar = useBorradoConDeshacer(form, setForm);
  const borrarEvaluacion = (id: string) => {
    const b = borradoEvaluacion(form, id);
    borrar(b, textoEvaluacionBorrada(b));
  };
  const [semestreStr, setSemestreStr] = useState(String(materiaOriginal?.semestre ?? semestreInicial));
  const [camposError, setCamposError] = useState({ nombre: false, semestre: false });
  const [mostrarFormBloque, setMostrarFormBloque] = useState(false);
  const [bloqueNuevo, setBloqueNuevo] = useState<{
    fecha: string; horaInicio: number; horaFin: number; tipo: TipoBloque; salon: string; descripcion: string;
  }>({ fecha: '', horaInicio: 480, horaFin: 600, tipo: 'teorica', salon: '', descripcion: '' });
  const [dropdownDia, setDropdownDia] = useState(false);
  const [dropdownMes, setDropdownMes] = useState(false);
  const [showConfirmEliminar, setShowConfirmEliminar] = useState(false);
  const [bloqueEditandoId, setBloqueEditandoId] = useState<string | null>(null);
  const [tabActiva, setTabActiva] = useState<TabEdit>('general');

  // ── Filtros de horario ──
  const [filtroTipos, setFiltroTipos] = useState<TipoBloque[]>([]);
  const [filtroFecha, setFiltroFecha] = useState<'todos' | 'futuros' | 'semana' | 'mes' | 'rango'>('futuros');
  const [filtroDesde, setFiltroDesde] = useState('');
  const [filtroHasta, setFiltroHasta] = useState('');

  // Import desde tabla
  const [textoTabla, setTextoTabla] = useState('');
  const [filasParseadas, setFilasParseadas] = useState<FilaParseada[]>([]);

  type ModoImport = 'texto' | 'csv' | 'json' | 'ics';
  const [modoImport, setModoImport] = useState<ModoImport | null>(null);
  const [mostrarMenuImport, setMostrarMenuImport] = useState(false);
  const [mostrarEvalQr, setMostrarEvalQr] = useState(false);
  const [mostrarScannerEval, setMostrarScannerEval] = useState(false);
  const [evalRecibidas, setEvalRecibidas] = useState<Evaluacion[] | null>(null);
  const [mostrarQrHorario, setMostrarQrHorario] = useState(false);
  const [semanasICS, setSemanasICS] = useState('16');
  const [eventosICS, setEventosICS] = useState<ReturnType<typeof leerICS>['eventos']>([]);
  const [mostrarAcordeonCSV, setMostrarAcordeonCSV] = useState(false);

  // ── Asistencia ──
  const [mostrarFormFalta, setMostrarFormFalta] = useState(false);
  const [historialAbierto, setHistorialAbierto] = useState(false);
  const [avisoRequisitos, setAvisoRequisitos] = useState<RequisitosFaltantes | null>(null);
  const [vistaPreviaImport, setVistaPreviaImport] = useState<BloqueHorario[] | null>(null);
  // Punto 73: selección de bloques para cambiarlos en lote (null = fuera del modo selección)
  const [seleccionLote, setSeleccionLote] = useState<Set<string> | null>(null);
  const [modalLote, setModalLote] = useState(false);
  const toggleSeleccion = useCallback((id: string) => {
    setSeleccionLote(sel => {
      if (!sel) return sel;
      const n = new Set(sel);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  }, []);
  const [faltaNueva, setFaltaNueva] = useState<{
    fechaStr: string; tipo: 'teorica' | 'practica'; nota: string; justificada: boolean;
  }>({ fechaStr: '', tipo: 'teorica', nota: '', justificada: false });
  const [mostrarDropdownFechaFalta, setMostrarDropdownFechaFalta] = useState(false);
  const [fechaFaltaManual, setFechaFaltaManual] = useState(false);

  const fechasDisponiblesFalta = React.useMemo(() => {
    const fechas = new Set((form.bloques ?? []).filter(b => b.tipo === faltaNueva.tipo && b.fecha <= fechaIsoLocal(new Date())).map(b => b.fecha));
    return [...fechas].sort();
  }, [form.bloques, faltaNueva.tipo]);

  const [notaManualStr, setNotaManualStr] = useState(() => (materiaOriginal ? notaManualEnTexto(materiaOriginal, config.notaMaxima) : ''));

  const handleNotaManualChange = (v: string) => {
    // 2.1.0: coma decimal ("," y "." se aceptan)
    const normalized = textoEditableDecimal(v, 2);
    setNotaManualStr(normalized);
    const num = parsearDecimal(normalized);
    if (num !== null) {
      const maxVal = form.tipoNotaManual === 'numero' ? config.notaMaxima : 100;
      const clamped = Math.max(0, Math.min(maxVal, num));
      const pct = form.tipoNotaManual === 'numero' ? (clamped / config.notaMaxima) * 100 : clamped;
      if (num > maxVal) setNotaManualStr(formatearDecimal(maxVal, 2));
      setForm(f => ({ ...f, notaManual: Math.max(0, Math.min(100, pct)) }));
    } else if (normalized === '' || normalized === ',') {
      setForm(f => ({ ...f, notaManual: null }));
    }
  };

  const handleCambiarTipoNota = (nuevoTipo: TipoNota) => {
    // La nota es la misma: solo cambia cómo se escribe. Releer el texto redondeado podía exonerar.
    const pct = form.notaManual;
    setNotaManualStr(pct === null ? '' : formatearDecimal(nuevoTipo === 'numero' ? (pct / 100) * config.notaMaxima : pct, 2));
    setForm(f => ({ ...f, tipoNotaManual: nuevoTipo }));
  };

  const tiposBloque: { key: TipoBloque; label: string }[] = [
    { key: 'teorica', label: config.labelTeorica || 'Teórica' },
    { key: 'practica', label: config.labelPractica || 'Práctica' },
    // Solo entra por archivo: sin esto la clase quedaba sin nombre de tipo y no se podía elegir de nuevo.
    ...((form.bloques ?? []).some(b => b.tipo === 'parcial') ? [{ key: 'parcial' as const, label: config.labelParcial || 'Parcial' }] : []),
    { key: 'otro', label: config.labelOtro || 'Otro' },
  ];

  const notaPct = form.usarNotaManual ? form.notaManual : calcularNotaTotal(form.evaluaciones, config);
  const estado = calcularEstadoFinal(form, config);

  const hayFiltrosActivos = filtroTipos.length > 0 || filtroFecha !== 'todos';

  const filtrarBloques = useCallback((bloques: BloqueHorario[]) => {
    const hoy = new Date();
    const hoyISO = fechaIsoLocal(hoy);
    let lista = [...bloques].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.horaInicio - b.horaInicio);
    if (filtroTipos.length > 0) lista = lista.filter(b => filtroTipos.includes(b.tipo));
    if (filtroFecha === 'futuros') {
      lista = lista.filter(b => b.fecha >= hoyISO);
    } else if (filtroFecha === 'semana') {
      const dias = diasSemana(hoyISO, config.horarioPrimerDia ?? 'lunes');
      lista = lista.filter(b => dias.includes(b.fecha));
    } else if (filtroFecha === 'mes') {
      const mesActual = hoyISO.slice(0, 7);
      lista = lista.filter(b => b.fecha.startsWith(mesActual));
    } else if (filtroFecha === 'rango') {
      const { desde, hasta } = rangoDeTexto(filtroDesde, filtroHasta, hoyISO);
      if (desde) lista = lista.filter(b => b.fecha >= desde);
      if (hasta) lista = lista.filter(b => b.fecha <= hasta);
    }
    return lista;
  }, [filtroTipos, filtroFecha, filtroDesde, filtroHasta, config.horarioPrimerDia]);
  const bloquesFiltrados = useMemo(() => filtrarBloques(form.bloques ?? []), [form.bloques, filtrarBloques]);

  /** Lo recién agregado no se ve con el filtro puesto: sin decirlo parece que no se guardó. */
  const avisarOcultas = (nuevos: BloqueHorario[]) => {
    const ocultas = nuevos.length - filtrarBloques(nuevos).length;
    if (ocultas === 0) return;
    showAviso(ocultas === 1 ? 'Clase guardada' : `${ocultas} clases guardadas`, `No se ${ocultas === 1 ? 've' : 'ven'} en la lista por el filtro.`, {
      label: 'Ver todas', onPress: () => { setFiltroFecha('todos'); setFiltroTipos([]); },
    });
  };

  const bloqueOriginal = (form.bloques ?? []).find(b => b.id === bloqueEditandoId);
  const claseSinGuardar = mostrarFormBloque && bloqueSinGuardar(bloqueNuevo, bloqueOriginal);
  /** Antes de cerrar el formulario de una clase con cambios, pregunta. */
  const descartandoClase = (seguir: () => void, salir = false) => {
    if (!claseSinGuardar) { seguir(); return; }
    showConfirm(
      bloqueEditandoId ? 'Cambiaste una clase y no la guardaste' : 'Hay una clase sin agregar',
      `${salir ? 'Si salís' : 'Si abrís otra'}, eso se pierde.`,
      seguir, { labelConfirmar: 'Descartar', destructivo: true },
    );
  };

  // Si se borra la clase que se está editando, se cierra el formulario: guardarla no haría nada.
  useEffect(() => {
    if (!bloqueEditandoId || (form.bloques ?? []).some(b => b.id === bloqueEditandoId)) return;
    setMostrarFormBloque(false);
    setBloqueEditandoId(null);
    setBloqueNuevo({ fecha: '', horaInicio: 480, horaFin: 600, tipo: 'teorica', salon: '', descripcion: '' });
  }, [form.bloques, bloqueEditandoId]);

  // Las clases que el filtro oculta salen de la selección: el cambio en lote es solo sobre lo que se ve.
  useEffect(() => {
    setSeleccionLote(sel => {
      if (!sel) return sel;
      const visibles = bloquesFiltrados.filter(b => sel.has(b.id));
      return visibles.length === sel.size ? sel : new Set(visibles.map(b => b.id));
    });
  }, [bloquesFiltrados]);

  // ── Paginación de horarios ──
  const [paginaHorario, setPaginaHorario] = useState(0);
  const porPagina = config.horariosPorPagina ?? 20;
  const totalPaginas = Math.max(1, Math.ceil(bloquesFiltrados.length / porPagina));
  const paginaActual = Math.min(paginaHorario, totalPaginas - 1);
  const bloquesPagina = useMemo(
    () => bloquesFiltrados.slice(paginaActual * porPagina, (paginaActual + 1) * porPagina),
    [bloquesFiltrados, paginaActual, porPagina]
  );

  // Al cambiar cualquier filtro se vuelve a la página 1
  useEffect(() => {
    setPaginaHorario(0);
  }, [filtroTipos, filtroFecha, filtroDesde, filtroHasta]);

  const handleEditarBloque = useCallback((b: BloqueHorario) => {
    setBloqueNuevo({
      fecha: b.fecha,
      horaInicio: b.horaInicio,
      horaFin: b.horaFin,
      tipo: b.tipo,
      salon: b.salon ?? '',
      descripcion: b.descripcion ?? '',
    });
    setBloqueEditandoId(b.id);
    setMostrarFormBloque(true);
    setDropdownDia(false);
    setDropdownMes(false);
  }, []);

  // Con refs, para no volver a dibujar todas las filas cada vez que cambia el formulario
  const descartandoActual = useRef(descartandoClase);
  descartandoActual.current = descartandoClase;
  const pedirEditarBloque = useCallback((b: BloqueHorario) => descartandoActual.current(() => handleEditarBloque(b)), [handleEditarBloque]);

  const formActual = useRef(form);
  formActual.current = form;
  const handleEliminarBloque = useCallback((id: string) => {
    borrar(borradoBloque(formActual.current, id), 'Horario borrado');
  }, [borrar]);

  const esMateriaExistente = !!materiaOriginal;

  // ── Modal 😏 para materias incompletas al entrar ──
  useEffect(() => {
    const faltantes: string[] = [];
    if (!form.nombre.trim()) faltantes.push('Nombre');
    const n = parseInt(semestreStr, 10);
    if (!semestreStr.trim() || isNaN(n) || n < 1) faltantes.push('Semestre');

    const esIncompleta = route.params?.incompleta === true || (esMateriaExistente && faltantes.length > 0);
    if (!esIncompleta || faltantes.length === 0) return;

    setCamposError({
      nombre: faltantes.includes('Nombre'),
      semestre: faltantes.includes('Semestre'),
    });

    const t = setTimeout(() => {
      showAlert(
        'Ey, te quedó algo pendiente 😏',
        `Esta materia tiene campos obligatorios sin completar: ${faltantes.join(', ')}. Completalos para continuar.`,
      );
    }, 300);
    return () => clearTimeout(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saliendo = useRef(false);

  // Auto-save para materias existentes
  const primerRender = useRef(true);
  useEffect(() => {
    if (primerRender.current) { primerRender.current = false; return; }
    if (!esMateriaExistente) return;
    if (!form.nombre.trim()) return;
    const n = parseInt(semestreStr, 10);
    if (!semestreStr.trim() || isNaN(n) || n < 1) return;
    // Con un grupo que se pasa de su %, no se autoguarda: queda la última versión válida.
    if (gruposQueExceden(form.evaluaciones).length > 0) return;
    // Sin cambios propios no se guarda: reescribir lo que llegó de otra pestaña podía pisar algo más nuevo.
    if (materiaOriginal && mismaMateria(form, materiaOriginal)) return;
    guardarMateria(form);
    // Guardar puede renumerar: sin esto, el próximo guardado usaría números que ya son de otras materias.
    const guardada = useStore.getState().materias.find(m => m.id === form.id);
    if (guardada) setForm(f => conNumerosDe(f, guardada));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, semestreStr, esMateriaExistente, guardarMateria]);

  // La materia cambió o se borró desde otro lado (otra pestaña) con el formulario abierto.
  const ultimaGuardada = useRef(materiaOriginal);
  useEffect(() => {
    const antes = ultimaGuardada.current;
    ultimaGuardada.current = materiaOriginal;
    if (!antes || antes === materiaOriginal || saliendo.current) return;
    if (!materiaOriginal) {
      saliendo.current = true;
      navigation.goBack();
      showAviso('Esta materia ya no está', 'Se borró desde otra ventana.');
      return;
    }
    const unida = unirCambios(antes, formActual.current, materiaOriginal);
    if (unida === formActual.current) return;
    if (unida.semestre !== formActual.current.semestre) setSemestreStr(String(unida.semestre));
    if (unida.notaManual !== formActual.current.notaManual || unida.tipoNotaManual !== formActual.current.tipoNotaManual) {
      setNotaManualStr(notaManualEnTexto(unida, config.notaMaxima));
    }
    setForm(f => unirCambios(antes, f, materiaOriginal));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [materiaOriginal]);

  const validarObligatorios = (): string[] => {
    const faltantes: string[] = [];
    if (!form.nombre.trim()) faltantes.push('Nombre');
    const n = parseInt(semestreStr, 10);
    if (!semestreStr.trim() || isNaN(n) || n < 1) faltantes.push('Semestre');
    return faltantes;
  };

  const datosCompletos = !!form.nombre.trim() && form.semestre >= 1 && form.creditosQueDA > 0;
  useEffect(() => { if (crear && datosCompletos) avisarTutorial('formularioCompleto'); }, [crear, datosCompletos]);

  /** El botón "Crear materia". */
  const guardar = () => {
    const faltantes = validarObligatorios();
    if (faltantes.length > 0) {
      irAFaltantes(faltantes);
      showAviso(
        'Campos obligatorios',
        `Te faltan completar campos obligatorios: ${faltantes.join(', ')}.`,
      );
      return;
    }
    const excedidos = gruposQueExceden(form.evaluaciones);
    if (excedidos.length > 0) {
      setTabActiva('general');
      showAviso('Revisá los porcentajes', `En "${excedidos[0]}" las pruebas suman más que el % del grupo.`);
      return;
    }
    if (claseSinGuardar) {
      setTabActiva('horarios');
      showAviso(bloqueEditandoId ? 'Hay una clase sin guardar' : 'Hay una clase sin agregar', `Tocá "${bloqueEditandoId ? 'Guardar' : 'Agregar'}" o "Cancelar" en la clase antes de crear la materia.`);
      return;
    }
    guardarMateria(form);
    saliendo.current = true;
    navigation.goBack();
  };

  const cerrarFormBloque = () => {
    setMostrarFormBloque(false);
    setBloqueEditandoId(null);
    setBloqueNuevo({ fecha: '', horaInicio: 480, horaFin: 600, tipo: 'teorica', salon: '', descripcion: '' });
  };

  /** Sale por donde se quería ir, sin volver a preguntar. */
  const salirCon = (accion: any) => {
    setSalidaSinGuardar(null);
    saliendo.current = true;
    if (accion) navigation.dispatch(accion); else navigation.goBack();
  };

  // ── Punto 79: salir con campos obligatorios vacíos ──
  const scrollRef = useRef<ScrollView>(null);
  desplazable(crear ? 'CrearMateria' : 'EditMateria', scrollRef);
  const posCampos = useRef<Record<string, number>>({});
  const yDatos = useRef(0);
  const [salidaIncompleta, setSalidaIncompleta] = useState<{ faltantes: string[]; accion: any } | null>(null);
  const [salidaSinGuardar, setSalidaSinGuardar] = useState<{ accion: any } | null>(null);
  const perfilInicial = useRef(useStore.getState().perfilActivoId).current;
  /** Resalta todos los campos que faltan y baja hasta el primero. */
  const irAFaltantes = (faltantes: string[]) => {
    setCamposError({ nombre: faltantes.includes('Nombre'), semestre: faltantes.includes('Semestre') });
    setTabActiva('general');
    setTimeout(() => {
      const y = posCampos.current[faltantes[0]];
      if (y !== undefined) scrollRef.current?.scrollTo({ y: Math.max(0, yDatos.current + y - 12), animated: true });
    }, 80);
  };
  // Si la materia ya estaba completa, el autoguardado conservó la última versión válida:
  // descartar solo pierde los cambios. Si vino incompleta (o es nueva), descartar la elimina.
  const originalCompleta = useRef(!!materiaOriginal && !!materiaOriginal.nombre.trim() && materiaOriginal.semestre >= 1).current;

  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', (e: any) => {
      if (saliendo.current) return;
      // Al crear nada se guardó todavía: si ya se cargó algo, avisar lo que falta o preguntar si se guarda.
      if (crear) {
        // Al cambiar de perfil (por ejemplo, al salir del tutorial) no se ofrece guardar: iría a parar a otra carrera.
        if (useStore.getState().perfilActivoId !== perfilInicial) return;
        const faltantes = [...validarObligatorios(), ...faltantesGrupos(form.evaluaciones)];
        const salida = salidaDeCrear(form, faltantes, formInicial);
        if (salida === 'salir' && !claseSinGuardar) return;
        e.preventDefault();
        if (claseSinGuardar) {
          setTabActiva('horarios');
          descartandoClase(() => {
            if (salida === 'salir') { salirCon(e.data.action); return; }
            cerrarFormBloque();
            if (salida === 'faltan') setSalidaIncompleta({ faltantes, accion: e.data.action });
            else setSalidaSinGuardar({ accion: e.data.action });
          }, true);
          return;
        }
        if (salida === 'faltan') setSalidaIncompleta({ faltantes, accion: e.data.action });
        else setSalidaSinGuardar({ accion: e.data.action });
        return;
      }
      const faltantes = [...validarObligatorios(), ...faltantesGrupos(form.evaluaciones)];
      if (faltantes.length === 0) {
        if (!claseSinGuardar) return;
        e.preventDefault();
        setTabActiva('horarios');
        descartandoClase(() => { saliendo.current = true; navigation.dispatch(e.data.action); }, true);
        return;
      }
      e.preventDefault();
      setSalidaIncompleta({ faltantes, accion: e.data.action });
    });
    return unsubscribe;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigation, form, semestreStr, claseSinGuardar, bloqueEditandoId]);

  // Mientras falte algo no se autoguarda, y recargar o cerrar la pestaña no pasa por la navegación: lo pregunta el navegador.
  const algoSinGuardar = claseSinGuardar || (crear
    ? salidaDeCrear(form, [], formInicial) !== 'salir'
    : (materiaOriginal !== undefined && !mismaMateria(form, materiaOriginal)) || (originalCompleta && validarObligatorios().length > 0));
  useEffect(() => {
    if (Platform.OS !== 'web' || !algoSinGuardar) return;
    const preguntar = (e: BeforeUnloadEvent) => { if (!saliendo.current) e.preventDefault(); };
    window.addEventListener('beforeunload', preguntar);
    return () => window.removeEventListener('beforeunload', preguntar);
  }, [algoSinGuardar]);

  const handleEliminar = () => setShowConfirmEliminar(true);

  const confirmarBloque = () => {
    // Punto 1: la fecha viene completa del calendario (ya no se arma con el año actual)
    if (!esIsoValida(bloqueNuevo.fecha)) {
      showAviso('Falta la fecha', 'Elegí un día en el calendario.');
      return;
    }
    if (bloqueNuevo.horaFin <= bloqueNuevo.horaInicio) {
      showAviso('Horario inválido', 'El fin debe ser posterior al inicio.');
      return;
    }
    const bloqueActualizado: BloqueHorario = {
      id: bloqueEditandoId ?? idNuevo(),
      fecha: bloqueNuevo.fecha,
      horaInicio: bloqueNuevo.horaInicio,
      horaFin: bloqueNuevo.horaFin,
      tipo: bloqueNuevo.tipo,
      ...(bloqueNuevo.salon.trim() && { salon: bloqueNuevo.salon.trim() }),
      ...(bloqueNuevo.descripcion.trim() && { descripcion: bloqueNuevo.descripcion.trim() }),
    };

    avisarOcultas([bloqueActualizado]);
    if (bloqueEditandoId) {
      setForm(f => ({
        ...f,
        bloques: (f.bloques ?? []).map(x => x.id === bloqueEditandoId ? bloqueActualizado : x),
      }));
    } else {
      setForm(f => ({ ...f, bloques: [...(f.bloques ?? []), bloqueActualizado] }));
    }

    setMostrarFormBloque(false);
    setBloqueEditandoId(null);
    setBloqueNuevo({ fecha: '', horaInicio: 480, horaFin: 600, tipo: 'teorica', salon: '', descripcion: '' });
    setDropdownDia(false);
    setDropdownMes(false);
  };

  const agregarEvaluacion = (tipo: 'simple' | 'grupo') => {
    const id = idNuevo();
    const nueva: Evaluacion = tipo === 'simple'
      // Punto 64: el "Máx" viene con el último máximo usado (materia, luego perfil, luego 10)
      ? { id, tipo: 'simple', nombre: '', pesoEnMateria: 0, tipoNota: 'numero', nota: null, notaMaxima: ultimoMaximo(form.evaluaciones, materias) }
      : { id, tipo: 'grupo', nombre: '', pesoEnMateria: 0, subEvaluaciones: [] };
    setForm(f => ({ ...f, evaluaciones: [...f.evaluaciones, nueva] }));
  };

  // ── Colapso de evaluaciones ──
  const evaluacionesColapsadas = config.evaluacionesColapsadas ?? {};
  const isEvalColapsada = (id: string) => evaluacionesColapsadas[id] ?? false;
  const toggleEvalColapsada = (id: string) => actualizarConfig({
    evaluacionesColapsadas: { ...evaluacionesColapsadas, [id]: !isEvalColapsada(id) },
  });

  const importarDesdeCSV = async () => {
    try {
      const texto = await leerArchivo(['text/csv', 'text/plain', '*/*']);
      if (!texto) return;
      procesarCSV(texto);
    } catch (e: any) {
      showAlert('Error al abrir CSV', e.message);
    }
  };

  const procesarCSV = (texto: string) => {
    try {
      setTextoTabla(texto);
      setFilasParseadas(parsearCSV(texto));
      setModoImport('csv');
    } catch (e: any) {
      showAlert('Error al abrir CSV', e.message);
    }
  };

  /** Suma las clases importadas que la materia todavía no tiene. */
  const agregarImportadas = (nuevos: BloqueHorario[]) => {
    const aviso = avisoRepetidas(form, sumarBloques(form, nuevos), nuevos.length);
    setForm(prev => sumarBloques(prev, nuevos));
    if (aviso) showAviso('Clases repetidas', aviso);
    else avisarOcultas(nuevos);
  };

  const importarDesdeJSON = async () => {
    try {
      const texto = await leerArchivo(['application/json', '*/*']);
      if (!texto) return;
      procesarJSONHorario(texto);
    } catch (e: any) {
      showAlert('Error al importar JSON', e.message);
    }
  };

  const procesarJSONHorario = (texto: string) => {
    try {
      const bloques = parsearJSONMateria(texto);
      setVistaPreviaImport(bloques); // Punto 75: se confirma en la vista previa
    } catch (e: any) {
      showAlert('Error al importar JSON', e.message);
    }
  };

  const importarDesdeICS = async () => {
    try {
      const texto = await leerArchivo(['text/calendar', '*/*']);
      if (!texto) return;
      procesarICS(texto);
    } catch (e: any) {
      showAlert('Error al importar ICS', e.message);
    }
  };

  const procesarICS = (texto: string) => {
    try {
      const { eventos, avisos } = leerICS(texto);
      if (eventos.length === 0) {
        showAlert('Sin clases', avisos.join('\n\n') || 'No se encontraron eventos en el archivo ICS.');
        return;
      }
      if (avisos.length > 0) showAlert('Revisá el calendario', avisos.join('\n\n'));
      setEventosICS(eventos);
      setModoImport('ics');
    } catch (e: any) {
      showAlert('Error al importar ICS', e.message);
    }
  };

  const confirmarICS = () => {
    const semanas = parseInt(semanasICS, 10);
    if (isNaN(semanas) || semanas < 1) {
      showAviso('Semanas inválidas', 'Ingresá un número mayor a 0.');
      return;
    }
    if (semanas > 52) {
      showAviso('Semanas inválidas', 'El máximo permitido es 52 semanas.');
      return;
    }
    const bloques = expandirEventosICS(eventosICS, semanas, nombresTipoDe(config));
    setVistaPreviaImport(bloques); // Punto 75: se confirma en la vista previa
    setModoImport(null);
    setEventosICS([]);
  };

  const exportarJSON = async () => {
    try {
      await compartirArchivo(
        `horario_${paraArchivo(form.nombre)}.json`,
        exportarJSONMateria(form),
        'application/json',
      );
    } catch (e: any) {
      showAlert('Error al exportar', e.message);
    }
  };

  const copiarAlPortapapeles = (texto: string, etiqueta = 'Copiado') => copiarConAviso(texto, 'Contenido copiado al portapapeles.', etiqueta);

  const descargarEjemploCSV = async () => {
    try {
      await compartirArchivo('ejemplo_horario.csv', generarEjemploCSV(), 'text/csv');
    } catch (e: any) {
      showAlert('Error al descargar ejemplo', e.message);
    }
  };

  const exportarEvaluaciones = async () => {
    try {
      await compartirArchivo(
        `evaluaciones_${paraArchivo(form.nombre)}.json`,
        JSON.stringify(form.evaluaciones, null, 2),
        'application/json',
      );
    } catch (e: any) {
      showAlert('Error al exportar', e.message);
    }
  };

  const exportarCalendarioICS = async () => {
    try {
      await compartirArchivo(
        `${paraArchivo(form.nombre)}.ics`,
        generarICS([form], { incluirEvaluaciones: true, nombresTipo: nombresTipoDe(config), perfil: useStore.getState().perfilActivoId }),
        'text/calendar',
      );
    } catch (e: any) {
      showAlert('Error al exportar', e.message);
    }
  };

  const importarEvaluaciones = async () => {
    try {
      const texto = await leerArchivo(['application/json', '*/*']);
      if (!texto) return;
      procesarEvaluaciones(texto);
    } catch (e: any) {
      showAlert('Error al importar', e.message);
    }
  };

  const procesarEvaluaciones = (texto: string) => {
    try {
      const parsed = leerJson(texto);
      if (!Array.isArray(parsed)) {
        showAlert('Formato inválido', 'El archivo debe ser un array JSON de evaluaciones.');
        return;
      }

      const esEvalValida = (ev: unknown): ev is Evaluacion => {
        if (!ev || typeof ev !== 'object') return false;
        const e = ev as Record<string, unknown>;
        if (e.tipo !== 'simple' && e.tipo !== 'grupo') return false;
        if (typeof e.nombre !== 'string') return false;
        if (typeof e.pesoEnMateria !== 'number' || !isFinite(e.pesoEnMateria as number)) return false;
        return true;
      };

      if (esFormatoMultiMateriaEval(parsed)) {
        // Multi-materia format: [{materia, evaluaciones}]
        const entradas = parsed as { materia: string; evaluaciones: Evaluacion[] }[];
        const actuales = useStore.getState().materias;
        const reparto = repartirEvaluaciones(actuales, entradas.map(e => ({
          materia: e.materia,
          evaluaciones: (Array.isArray(e.evaluaciones) ? e.evaluaciones : []).filter(esEvalValida).slice(0, MAX_EVALS_IMPORT),
        })));
        reparto.porMateria.forEach((nuevas, id) => {
          // La materia abierta se cambia en el formulario, que se guarda solo.
          if (id === form.id) {
            setForm(f => ({ ...f, evaluaciones: [...f.evaluaciones, ...nuevas] }));
            return;
          }
          const m = useStore.getState().materias.find(x => x.id === id);
          if (m) guardarMateria({ ...m, evaluaciones: [...m.evaluaciones, ...nuevas] });
        });
        const recortadas = entradas
          .filter(e => Array.isArray(e.evaluaciones) && e.evaluaciones.filter(esEvalValida).length > MAX_EVALS_IMPORT)
          .map(e => e.materia);
        const ilegibles = entradas.reduce((n, e) => n + (Array.isArray(e.evaluaciones) ? e.evaluaciones.filter(x => !esEvalValida(x)).length : 0), 0);
        const resumen = resumenEvaluaciones(reparto, entradas.length, recortadas, ilegibles);
        if (ilegibles > 0 || reparto.repetidas > 0 || recortadas.length > 0 || reparto.ambiguas.length > 0) showAlert('Importar evaluaciones', resumen);
        else showAviso('Importar evaluaciones', resumen);
      } else {
        // Flat single-materia format: array of evaluaciones for current materia
        const validas = (parsed as unknown[]).filter(esEvalValida);
        const ilegibles = validas.length < parsed.length ? ` ${textoIlegibles(parsed.length - validas.length)}` : '';
        // Con ids propios: el mismo archivo se puede usar en varias materias.
        const evaluaciones = conIdsNuevos(normalizarEvaluacionesImportadas(validas.slice(0, MAX_EVALS_IMPORT)));
        if (evaluaciones.length === 0) {
          showAlert('Sin evaluaciones válidas', 'El archivo no contiene evaluaciones con formato correcto.');
          return;
        }
        showConfirm(
          'Importar evaluaciones',
          `${validas.length > MAX_EVALS_IMPORT
            ? `El archivo trae ${validas.length} evaluaciones y entran solo las primeras ${MAX_EVALS_IMPORT}.`
            : evaluaciones.length === 1 ? 'Se encontró 1 evaluación.' : `Se encontraron ${evaluaciones.length} evaluaciones.`}${ilegibles} ¿Reemplazar las de esta materia?`,
          () => setForm(f => ({ ...f, evaluaciones })),
          { labelConfirmar: 'Reemplazar', destructivo: true }
        );
      }
    } catch (e: any) {
      showAlert('Error al importar', e.message);
    }
  };

  const handleEvaluacionesDetectadas = (evaluaciones: Evaluacion[]) => {
    // El escáner se cierra solo; se espera a que termine para no apilar dos Modal (iOS).
    setTimeout(() => setEvalRecibidas(evaluaciones), 350);
  };

  const marcarCursando = () => {
    const conFaltas = calcularEstadoFinal(form, config) === 'por_cursar';
    setForm(f => empezarACursar(f, config.oportunidadesExamenDefault, conFaltas));
    const aviso = avisoFaltasAnteriores(empezarACursar(form, config.oportunidadesExamenDefault, conFaltas));
    if (aviso) showAviso('Empezás sin faltas', aviso);
  };

  // Punto 17: si no cumple los requisitos, se avisa qué falta y se puede marcar igual
  const handleToggleCursando = (v: boolean) => {
    if (!v) {
      setForm(dejarDeCursar);
      return;
    }
    const r = requisitosFaltantes(
      form,
      materias.filter(m => m.id !== form.id),
      m => calcularEstadoFinal(m, config),
      creditosAcumulados(materias, config),
      config.aprobadoHabilitaPrevias,
    );
    if (!faltanRequisitos(r)) {
      marcarCursando();
      return;
    }
    setAvisoRequisitos(r);
  };

  const confirmarFalta = () => {
    const fecha = fechaDeTexto(faltaNueva.fechaStr);
    if (!fecha) {
      showAviso('Fecha inválida', 'Escribí un día que exista, como DD/MM/AAAA.');
      return;
    }
    const problema = revisarFalta(form.faltas, { fecha, tipo: faltaNueva.tipo }, hoyIso());
    if (problema === 'futura') {
      showAviso('Fecha que no llegó', 'Las faltas se registran el día de la clase o después.');
      return;
    }
    const agregar = () => agregarFalta(fecha);
    if (problema === 'repetida') {
      showConfirm(
        'Ya hay una falta ese día',
        `Ya registraste una falta ${faltaNueva.tipo === 'teorica' ? 'teórica' : 'práctica'} en esa fecha. Agregá otra solo si faltaste a dos clases.`,
        agregar, { labelConfirmar: 'Agregar otra' },
      );
      return;
    }
    agregar();
  };

  const agregarFalta = (fecha: string) => {
    const nueva: RegistroFalta = {
      id: idNuevo(),
      fecha,
      tipo: faltaNueva.tipo,
      ...(faltaNueva.justificada ? { justificada: true } : {}),
      ...(faltaNueva.nota.trim() ? { nota: faltaNueva.nota.trim() } : {}),
    };
    setForm(f => ({ ...f, faltas: [...(f.faltas ?? []), nueva] }));
    setMostrarFormFalta(false);
    setFaltaNueva({ fechaStr: '', tipo: 'teorica', nota: '', justificada: false });
  };

  const campo = (label: string, value: string, onChange: (v: string) => void, numerico = false, maxLength?: number, error?: boolean) => (
    <View style={{ marginBottom: 12 }}>
      <Text style={{ color: error ? '#F44336' : tema.textoSecundario, fontSize: 12, marginBottom: 4 }}>{label}</Text>
      <EntradaTexto
        style={{
          backgroundColor: tema.tarjeta,
          color: tema.texto,
          padding: 10,
          borderRadius: 8,
          ...(numerico ? { width: 80 } : {}),
          ...(error ? { borderWidth: 1.5, borderColor: '#F44336' } : {}),
        }}
        value={value}
        onChangeText={onChange}
        accessibilityLabel={label}
        keyboardType={numerico ? 'numeric' : 'default'}
        maxLength={maxLength}
      />
      {maxLength !== undefined && (() => {
        // Punto 60: naranja desde el 80 % del máximo, rojo al llegar
        const nivel = nivelContador(value.length, maxLength);
        return (
          <Text style={{
            color: nivel === 'lleno' ? '#F44336' : nivel === 'cerca' ? naranjaAviso(tema.fondo) : tema.textoSecundario,
            fontSize: 11, textAlign: 'right', marginTop: 2, fontWeight: nivel === 'normal' ? '400' : '700',
          }}>
            {value.length}/{maxLength}
          </Text>
        );
      })()}
    </View>
  );

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: tema.fondo }}>
      <ConTeclado>
      <ScrollView ref={scrollRef} contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <View style={Platform.OS === 'web' ? { maxWidth: 620, alignSelf: 'center', width: '100%' } : {}}>

        {/* ── Estado actual + Cursando (punto 61) ── */}
        <EstadoCursandoFila
          estado={estado}
          cursando={form.cursando ?? false}
          onToggleCursando={handleToggleCursando}
        />

        <TabBarEdit crear={crear} activa={tabActiva} onCambiar={setTabActiva} tema={tema} />

        {/* ── TAB: GENERAL ── */}
        {tabActiva === 'general' && (<>

        <Text style={{ color: tema.acento, fontWeight: '600', marginBottom: 10 }}>INFORMACIÓN GENERAL</Text>
        <View ref={anclaCrear('crear-datos')} collapsable={false} onLayout={e => { yDatos.current = e.nativeEvent.layout.y; }}>
        <View onLayout={e => { posCampos.current.Nombre = e.nativeEvent.layout.y; }}>
        {campo('Nombre', form.nombre, v => {
          setForm(f => ({ ...f, nombre: v }));
          if (v.trim()) setCamposError(e => ({ ...e, nombre: false }));
        }, false, 100, camposError.nombre)}
        </View>
        {/* Punto 2: grilla de 2 columnas con − / + (tocar el número permite escribirlo) */}
        <View onLayout={e => { posCampos.current.Semestre = e.nativeEvent.layout.y; }} style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
          <CampoNumerico
            label="Semestre"
            texto={semestreStr}
            min={1}
            max={MAX_SEMESTRE}
            error={camposError.semestre}
            onTexto={t => {
              const v = textoConTope(t, 0, MAX_SEMESTRE);
              setSemestreStr(v);
              const n = parseInt(v, 10);
              if (!isNaN(n) && n >= 1) {
                setForm(f => ({ ...f, semestre: n }));
                setCamposError(e => ({ ...e, semestre: false }));
              }
            }}
          />
          <CampoNumerico
            label="Oportunidades restantes"
            texto={String(form.oportunidadesExamen)}
            min={0}
            max={99}
            onTexto={v => { const n = parseInt(v, 10); if (!isNaN(n)) setForm(f => ({ ...f, oportunidadesExamen: Math.max(0, Math.min(99, n)) })); }}
            onPaso={delta => setForm(f => (delta < 0 ? registrarUso(f, hoyIso(), 'manual') : quitarUltimoUso(f)))}
          />
        </View>
        <OportunidadesInfo
          materia={form}
          onQuitarUso={i => setForm(f => quitarUsoEn(f, i))}
          onCambiarFechaInicioPlazo={iso => setForm(f => ({ ...f, fechaInicioPlazo: iso }))}
        />
        {/* alignItems flex-end: si una etiqueta ocupa 2 líneas, los dos campos quedan a la misma altura */}
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10, marginBottom: 12 }}>
          <CampoNumerico
            label="Créditos que da"
            texto={formatearDecimal(form.creditosQueDA)}
            min={0}
            decimal
            onTexto={v => { const n = parsearDecimal(v); if (n !== null) setForm(f => ({ ...f, creditosQueDA: Math.max(0, n) })); }}
          />
          <CampoNumerico
            label="Créditos necesarios para cursarla"
            texto={formatearDecimal(form.creditosNecesarios)}
            min={0}
            decimal
            onTexto={v => { const n = parsearDecimal(v); if (n !== null) setForm(f => ({ ...f, creditosNecesarios: Math.max(0, n) })); }}
          />
        </View>
        </View>
        <MinimosTipoEditor
          minimos={form.creditosPorTipo}
          onCambiar={creditosPorTipo => setForm(f => ({ ...f, creditosPorTipo }))}
          materias={materias}
          config={config}
          excluirId={form.id}
        />

        <Text style={{ color: tema.acento, fontWeight: '600', marginBottom: 10, marginTop: 8 }}>TIPO DE FORMACIÓN</Text>
        <SelectorTipoFormacion
          tipos={config.tiposFormacion}
          usados={tiposFaltantesDeMaterias(materias, config.tiposFormacion)}
          valor={form.tipoFormacion}
          onCambiar={t => setForm(f => ({ ...f, tipoFormacion: t }))}
          onAgregarTipo={t => actualizarConfig({ tiposFormacion: [...useStore.getState().config.tiposFormacion, t] })}
        />

        {/* Punto 6: previas con chips de estado y buscador */}
        <PreviasEditor
          previas={form.previasNecesarias}
          opciones={form.previasOpciones}
          simultaneas={form.previasSimultaneas}
          onCambiar={(previas, opciones, simultaneas) => setForm(f => ({ ...f, ...ordenarPrevias(previas, opciones, simultaneas) }))}
          materias={materias}
          config={config}
          excluirId={form.id}
        />

        <Text style={{ color: tema.acento, fontWeight: '600', marginBottom: 10, marginTop: 4 }}>NOTA</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: tema.tarjeta, borderRadius: 8, padding: 12, marginBottom: 8 }}>
          <Text style={{ color: tema.texto }}>Ingresar manualmente</Text>
          <Interruptor accessibilityLabel="Ingresar nota manualmente" value={form.usarNotaManual} onValueChange={v => setForm(f => ({ ...f, usarNotaManual: v }))} color={tema.acento} />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: tema.tarjeta, borderRadius: 8, padding: 12, marginBottom: 12 }}>
          <View style={{ flex: 1, marginRight: 12 }}>
            <Text style={{ color: tema.texto }}>Esta nota es de examen</Text>
            <Text style={{ color: tema.textoSecundario, fontSize: 11, marginTop: 2 }}>
              {ayudaNotaExamen(!!form.esNotaExamen, config)}
            </Text>
          </View>
          <Interruptor
            accessibilityLabel="Esta nota es de examen"
            value={form.esNotaExamen ?? false}
            onValueChange={v => setForm(f => ({ ...f, esNotaExamen: v }))}
            color={tema.acento}
          />
        </View>

        {form.usarNotaManual ? (
          <View style={{ marginBottom: 12 }}>
            {/* Selector porcentaje / número */}
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
              {(['porcentaje', 'numero'] as TipoNota[]).map(t => (
                <TouchableOpacity
                  accessibilityRole="button" {...estadoA11y({ selected: form.tipoNotaManual === t })}
                  key={t}
                  onPress={() => handleCambiarTipoNota(t)}
                  style={{
                    flex: 1, padding: 8, borderRadius: 8, alignItems: 'center',
                    backgroundColor: form.tipoNotaManual === t ? (tema.acentoFondo ?? tema.acento) : tema.tarjeta,
                  }}
                >
                  <Text style={{ color: form.tipoNotaManual === t ? tema.sobreAcento : tema.textoSecundario, fontSize: 13 }}>
                    {t === 'porcentaje' ? '% Porcentaje' : `# Número (0–${fmtNum(config.notaMaxima)})`}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            {/* Punto 21: − / + de a 0,5 (número) o de a 1 (porcentaje); tocar el número permite escribirlo */}
            <View style={{ flexDirection: 'row' }}>
              <CampoNumerico
                label={form.tipoNotaManual === 'porcentaje' ? 'Nota (0–100%)' : `Nota (0–${fmtNum(config.notaMaxima)})`}
                texto={notaManualStr}
                onTexto={handleNotaManualChange}
                min={0}
                max={form.tipoNotaManual === 'porcentaje' ? 100 : config.notaMaxima}
                paso={form.tipoNotaManual === 'porcentaje' ? 1 : 0.5}
                decimal
                placeholder={form.tipoNotaManual === 'porcentaje' ? '0 – 100' : `0 – ${fmtNum(config.notaMaxima)}`}
              />
            </View>
          </View>
        ) : (
          <>
            <Text style={{ color: tema.acento, fontWeight: '600', marginBottom: 10 }}>EVALUACIONES</Text>
            <View ref={anclaEditar('barra')} collapsable={false}>
            <BarraProgresoNotas
              evaluaciones={form.evaluaciones}
              esNotaExamen={form.esNotaExamen}
              oportunidadesExamen={form.oportunidadesExamen}
            />
            </View>
            <View ref={anclaEditar('cuanto')} collapsable={false}>
              <CuantoNecesitas evaluaciones={form.evaluaciones} esNotaExamen={form.esNotaExamen} />
            </View>
            {avisoPeso(form.evaluaciones) && (
              <Text style={{ color: naranjaAviso(tema.fondo), fontSize: 12, marginBottom: 8 }}>{avisoPeso(form.evaluaciones)}</Text>
            )}
            {form.evaluaciones.map((ev, i) => (
              <View key={ev.id} ref={i === form.evaluaciones.length - 1 && !ev.id.startsWith('tut-') ? anclaEditar('evaluacion-nueva') : undefined} collapsable={false}>
              <EvaluacionItem
                evaluacion={ev}
                onChange={nueva => setForm(f => ({ ...f, evaluaciones: f.evaluaciones.map((e, j) => j === i ? nueva : e) }))}
                onEliminar={() => borrarEvaluacion(ev.id)}
                onEliminarPrueba={borrarEvaluacion}
                senalarBorrar={!crear && i === 0}
                isColapsada={isEvalColapsada}
                onToggleColapso={toggleEvalColapsada}
                maximoSugerido={ultimoMaximo(form.evaluaciones, materias)}
                horariosSugeridos={horariosSugeridos(form.bloques ?? [], t => tiposBloque.find(x => x.key === t)?.label ?? t)}
                ocupadosDe={(f, excluir) => horariosOcupados([...materias.filter(m => m.id !== form.id), { ...form, cursando: true }], f, excluir)}
                diasConClase={(form.bloques ?? []).map(b => b.fecha)}
              />
              </View>
            ))}
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
              <TouchableOpacity ref={anclaEditar('mas-evaluacion')} onPress={() => agregarEvaluacion('simple')}
                style={{ flex: 1, backgroundColor: tema.tarjeta, padding: 10, borderRadius: 8, alignItems: 'center' }}>
                <Text style={{ color: tema.acento }}>+ Evaluación</Text>
              </TouchableOpacity>
              <TouchableOpacity ref={anclaEditar('mas-grupo')} onPress={() => agregarEvaluacion('grupo')}
                style={{ flex: 1, backgroundColor: tema.tarjeta, padding: 10, borderRadius: 8, alignItems: 'center' }}>
                <Text style={{ color: tema.acento }}>+ Grupo</Text>
              </TouchableOpacity>
            </View>
            {form.evaluaciones.length > 0 && (
              <TouchableOpacity
                onPress={exportarEvaluaciones}
                style={{ backgroundColor: tema.tarjeta, padding: 10, borderRadius: 8, alignItems: 'center', marginBottom: 6 }}
              >
                <Text style={{ color: tema.texto }}>↑ Exportar evaluaciones (.json)</Text>
              </TouchableOpacity>
            )}
            {materiaTieneEventosICS(form) && (
              <TouchableOpacity
                onPress={exportarCalendarioICS}
                style={{ backgroundColor: tema.tarjeta, padding: 10, borderRadius: 8, alignItems: 'center', marginBottom: 6 }}
              >
                <Text style={{ color: tema.texto }}>↑ Exportar al calendario (.ics)</Text>
              </TouchableOpacity>
            )}
            <View style={{ marginBottom: 6 }}>
              <ZonaArchivo
                compacta
                extensiones={['.json']}
                etiquetaBoton="📥 Importar evaluaciones (.json)"
                estiloBoton="secundario"
                onElegir={importarEvaluaciones}
                onArchivo={t => procesarEvaluaciones(t)}
              />
            </View>
            {Platform.OS !== 'web' && (
              <TouchableOpacity
                onPress={() => setMostrarEvalQr(true)}
                style={{ backgroundColor: tema.tarjeta, padding: 10, borderRadius: 8, alignItems: 'center', marginBottom: 6 }}
              >
                <Text style={{ color: tema.texto }}>📤 Compartir por QR</Text>
              </TouchableOpacity>
            )}
            {Platform.OS !== 'web' && (
              <TouchableOpacity
                onPress={() => setMostrarScannerEval(true)}
                style={{ backgroundColor: tema.tarjeta, padding: 10, borderRadius: 8, alignItems: 'center', marginBottom: 16 }}
              >
                <Text style={{ color: tema.texto }}>📷 Escanear QR</Text>
              </TouchableOpacity>
            )}
          </>
        )}

        {notaPct !== null && (
          <View style={{ backgroundColor: tema.tarjeta, borderRadius: 10, padding: 14, marginBottom: 16 }}>
            <Text style={{ color: tema.texto, fontWeight: '700', fontSize: 15 }}>Nota calculada</Text>
            <Text style={{ color: tema.acento, fontSize: 20, fontWeight: '700', marginTop: 4 }}>
              {notaEnTexto(notaPct, 'porcentaje', config)} → {notaEnTexto(notaPct, 'numero', config)}
            </Text>
            <Text style={{ color: tema.textoSecundario, marginTop: 4 }}>Estado: {getLabelSingular(estado)}</Text>
          </View>
        )}

        </>)}

        {/* ── TAB: HORARIOS ── */}
        {tabActiva === 'horarios' && (<>

        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8, marginTop: 8 }}>
          <Text style={{ color: tema.acento, fontWeight: '600', flex: 1 }}>HORARIO</Text>
          {(form.bloques ?? []).length > 1 && (
            <TouchableOpacity
              onPress={() => setSeleccionLote(sel => (sel ? null : new Set()))}
              accessibilityRole="button"
              style={{ paddingHorizontal: 10, paddingVertical: 4, marginRight: 8 }}
            >
              <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 13, fontWeight: '600' }}>{seleccionLote ? 'Listo' : 'Seleccionar'}</Text>
            </TouchableOpacity>
          )}
          {hayFiltrosActivos && (
            <Text style={{ color: tema.textoSecundario, fontSize: 12 }}>
              {bloquesFiltrados.length} de {(form.bloques ?? []).length}
            </Text>
          )}
        </View>

        {/* ── Entradas por página (al crear, recién cuando hay más de una página posible) ── */}
        {(!crear || (form.bloques ?? []).length > OPCIONES_POR_PAGINA[0]) && (
        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 5, marginBottom: 6 }}>
          <Text style={{ color: tema.textoSecundario, fontSize: 12, marginRight: 2 }}>Por página:</Text>
          {OPCIONES_POR_PAGINA.map(n => {
            const activo = porPagina === n;
            return (
              <TouchableOpacity
                accessibilityRole="button" {...estadoA11y({ selected: activo })}
                key={n}
                onPress={() => {
                  actualizarConfig({ horariosPorPagina: n });
                  setPaginaHorario(0);
                }}
                style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14,
                  backgroundColor: activo ? (tema.acentoFondo ?? tema.acento) : tema.fondo }}
              >
                <Text style={{ fontSize: 12, color: activo ? tema.sobreAcento : tema.textoSecundario }}>{n}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        )}

        {/* ── Punto 24: período (Futuros por defecto) y tipos, cada uno en un desplegable ── */}
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8, zIndex: 2 }}>
          <SelectorDesplegable
            accesible="Período"
            valor={filtroFecha}
            onCambiar={setFiltroFecha}
            opciones={[
              { key: 'futuros', label: 'Futuros' },
              { key: 'todos', label: 'Todos' },
              { key: 'semana', label: 'Esta semana' },
              { key: 'mes', label: 'Este mes' },
              { key: 'rango', label: 'Rango…' },
            ]}
          />
          <SelectorDesplegable
            accesible="Tipo"
            valor={filtroTipos[0] ?? 'todos'}
            onCambiar={k => setFiltroTipos(k === 'todos' ? [] : [k as TipoBloque])}
            opciones={[{ key: 'todos', label: 'Todos los tipos' }, ...tiposBloque.map(t => ({ key: t.key as string, label: t.label }))]}
          />
        </View>

        {/* ── Inputs de rango ── */}
        {filtroFecha === 'rango' && (
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 6 }}>
            <TextInput
              accessibilityLabel="Desde qué fecha"
              style={{ flex: 1, backgroundColor: tema.fondo, color: tema.texto, padding: 7, borderRadius: 6, fontSize: 12 }}
              placeholder="Desde  DD/MM o DD/MM/AAAA"
              placeholderTextColor={tema.textoSecundario}
              value={filtroDesde}
              onChangeText={v => {
                setFiltroDesde(escribirFechaFiltro(v));
              }}
              keyboardType="numeric"
              maxLength={10}
            />
            <TextInput
              accessibilityLabel="Hasta qué fecha"
              style={{ flex: 1, backgroundColor: tema.fondo, color: tema.texto, padding: 7, borderRadius: 6, fontSize: 12 }}
              placeholder="Hasta  DD/MM o DD/MM/AAAA"
              placeholderTextColor={tema.textoSecundario}
              value={filtroHasta}
              onChangeText={v => {
                setFiltroHasta(escribirFechaFiltro(v));
              }}
              keyboardType="numeric"
              maxLength={10}
            />
          </View>
        )}

        {/* Punto 73: acciones del modo selección */}
        {seleccionLote && (
          <View style={{ backgroundColor: tema.tarjeta, borderRadius: 8, padding: 10, marginBottom: 8, gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
              <Text style={{ color: tema.texto, fontSize: 13, flex: 1 }}>
                {seleccionLote.size} {seleccionLote.size === 1 ? 'seleccionado' : 'seleccionados'}
              </Text>
              <TouchableOpacity onPress={() => setSeleccionLote(new Set(bloquesFiltrados.map(b => b.id)))} accessibilityRole="button">
                <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 12 }}>Todos los visibles ({bloquesFiltrados.length})</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setSeleccionLote(new Set())} accessibilityRole="button">
                <Text style={{ color: tema.textoSecundario, fontSize: 12 }}>Ninguno</Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity
              onPress={() => setModalLote(true)}
              disabled={seleccionLote.size === 0}
              accessibilityRole="button"
              {...estadoA11y({ disabled: seleccionLote.size === 0 })}
              style={{ padding: 10, borderRadius: 8, alignItems: 'center', backgroundColor: seleccionLote.size > 0 ? (tema.acentoFondo ?? tema.acento) : tema.fondo }}
            >
              <Text style={{ color: seleccionLote.size > 0 ? tema.sobreAcento : tema.textoSecundario, fontWeight: '700' }}>
                Cambiar {seleccionLote.size} {seleccionLote.size === 1 ? 'seleccionado' : 'seleccionados'}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        <ScrollView
          nestedScrollEnabled
          persistentScrollbar
          style={{ maxHeight: 260 * Math.max(1, fontScale) }}
          contentContainerStyle={{ paddingBottom: 2 }}
        >
          {bloquesPagina.length === 0 && (
            <Text style={{ color: tema.textoSecundario, fontSize: 12, textAlign: 'center', paddingVertical: 10 }}>
              {(form.bloques ?? []).length === 0 ? 'Todavía no hay bloques.' : 'No hay bloques con estos filtros.'}
            </Text>
          )}
          {bloquesPagina.map((b, i) => (
            <React.Fragment key={b.id}>
              {/* Punto 24: encabezado por semana; si la semana viene de la página anterior, "(sigue)" */}
              {(() => { const t = encabezadoSemana(b.fecha, (i > 0 ? bloquesPagina[i - 1] : bloquesFiltrados[paginaActual * porPagina - 1])?.fecha, i === 0, config.horarioPrimerDia ?? 'lunes'); return t ? (
                <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 12, fontWeight: '700', marginTop: i > 0 ? 8 : 0, marginBottom: 4 }}>{t}</Text>
              ) : null; })()}
              <BloqueRow
                bloque={b}
                tipoLabel={tiposBloque.find(t => t.key === b.tipo)?.label ?? ''}
                onEditar={pedirEditarBloque}
                onEliminar={handleEliminarBloque}
                seleccion={seleccionLote ? seleccionLote.has(b.id) : undefined}
                onToggleSel={toggleSeleccion}
              />
            </React.Fragment>
          ))}
        </ScrollView>

        {/* ── Navegación de páginas ── */}
        {totalPaginas > 1 && (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16, marginTop: 6, marginBottom: 4 }}>
            <TouchableOpacity
              disabled={paginaActual === 0}
              onPress={() => setPaginaHorario(paginaActual - 1)}
              accessibilityRole="button"
              accessibilityLabel="Página anterior"
              {...estadoA11y({ disabled: paginaActual === 0 })}
              style={{ paddingHorizontal: 16, paddingVertical: 6, borderRadius: 8,
                backgroundColor: tema.tarjeta, opacity: paginaActual === 0 ? 0.4 : 1 }}
            >
              <Text style={{ color: tema.acento, fontSize: 14 }}>◀</Text>
            </TouchableOpacity>
            <Text style={{ color: tema.texto, fontSize: 13, fontWeight: '600' }}>
              {paginaActual + 1}/{totalPaginas}
            </Text>
            <TouchableOpacity
              disabled={paginaActual >= totalPaginas - 1}
              onPress={() => setPaginaHorario(paginaActual + 1)}
              accessibilityRole="button"
              accessibilityLabel="Página siguiente"
              {...estadoA11y({ disabled: paginaActual >= totalPaginas - 1 })}
              style={{ paddingHorizontal: 16, paddingVertical: 6, borderRadius: 8,
                backgroundColor: tema.tarjeta, opacity: paginaActual >= totalPaginas - 1 ? 0.4 : 1 }}
            >
              <Text style={{ color: tema.acento, fontSize: 14 }}>▶</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* ── Formulario individual ── */}
        {mostrarFormBloque && (
          <View style={{ backgroundColor: tema.tarjeta, borderRadius: 8, padding: 12, marginBottom: 12 }}>
            <Text style={{ color: tema.texto, fontWeight: '600', fontSize: 13, marginBottom: 10 }}>
              {bloqueEditandoId ? 'Editar bloque' : 'Nuevo bloque'}
            </Text>

            {/* ── Fecha (punto 1/11): calendario mes ↔ semana con los días de clase marcados ── */}
            <Text style={{ color: tema.textoSecundario, fontSize: 12, marginBottom: 6 }}>Fecha</Text>
            <SelectorFecha
              fecha={bloqueNuevo.fecha}
              onCambiar={iso => setBloqueNuevo(b => ({ ...b, fecha: iso }))}
              diasMarcados={(form.bloques ?? []).map(b => b.fecha)}
            />

            {/* ── Hora (selector D): horarios de la materia, línea de tiempo y ±15 ── */}
            <Text style={{ color: tema.textoSecundario, fontSize: 12, marginTop: 12, marginBottom: 6 }}>Horario</Text>
            <View style={{ marginBottom: 12 }}>
              <SelectorHorario
                inicio={bloqueNuevo.horaInicio}
                fin={bloqueNuevo.horaFin}
                onCambiar={v => setBloqueNuevo(b => ({ ...b, horaInicio: v.inicio, horaFin: v.fin ?? v.inicio + 60 }))}
                sugeridos={horariosSugeridos(form.bloques ?? [], t => tiposBloque.find(x => x.key === t)?.label ?? t)}
                ocupados={horariosOcupados(
                  [...materias.filter(m => m.id !== form.id), { ...form, cursando: true }],
                  esIsoValida(bloqueNuevo.fecha) ? bloqueNuevo.fecha : undefined,
                  bloqueEditandoId ?? undefined,
                )}
              />
            </View>

            {/* ── Tipo ── */}
            <Text style={{ color: tema.textoSecundario, fontSize: 12, marginBottom: 6 }}>Tipo</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
              {tiposBloque.map(({ key, label }) => (
                <TouchableOpacity accessibilityRole="button" {...estadoA11y({ selected: bloqueNuevo.tipo === key })} key={key} onPress={() => setBloqueNuevo(b => ({ ...b, tipo: key }))}
                  style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 6,
                    backgroundColor: bloqueNuevo.tipo === key ? (tema.acentoFondo ?? tema.acento) : tema.fondo }}>
                  <Text style={{ color: bloqueNuevo.tipo === key ? tema.sobreAcento : tema.textoSecundario, fontSize: 12 }}>{label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* ── Salón ── */}
            <Text style={{ color: tema.textoSecundario, fontSize: 12, marginBottom: 6 }}>Salón (opcional)</Text>
            <CampoSalon
              style={{ backgroundColor: tema.fondo, color: tema.texto, padding: 8, borderRadius: 6, marginBottom: 12 }}
              value={bloqueNuevo.salon}
              onChangeText={v => {
                setBloqueNuevo(b => ({ ...b, salon: v }));
              }}
              placeholder="Ej: Aula 3, Lab 201..."
              placeholderTextColor={tema.textoSecundario}
            />

            {/* ── Descripción ── */}
            <Text style={{ color: tema.textoSecundario, fontSize: 12, marginBottom: 6 }}>Descripción (opcional, máx. 150)</Text>
            <TextInput
              accessibilityLabel="Descripción (opcional)"
              style={{ backgroundColor: tema.fondo, color: tema.texto, padding: 8, borderRadius: 6, minHeight: 64, textAlignVertical: 'top' }}
              value={bloqueNuevo.descripcion}
              onChangeText={v => setBloqueNuevo(b => ({ ...b, descripcion: v }))}
              multiline
              maxLength={150}
              placeholder="Ej: Repaso del tema 3"
              placeholderTextColor={tema.textoSecundario}
            />
            <Text style={{ color: tema.textoSecundario, fontSize: 11, textAlign: 'right', marginTop: 2, marginBottom: 12 }}>
              {bloqueNuevo.descripcion.length} / 150
            </Text>

            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TouchableOpacity
                onPress={() => {
                  setMostrarFormBloque(false);
                  setBloqueEditandoId(null);
                  setBloqueNuevo({ fecha: '', horaInicio: 480, horaFin: 600, tipo: 'teorica', salon: '', descripcion: '' });
                  setDropdownDia(false);
                  setDropdownMes(false);
                }}
                style={{ flex: 1, padding: 9, backgroundColor: tema.fondo, borderRadius: 6, alignItems: 'center' }}>
                <Text style={{ color: tema.textoSecundario }}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={confirmarBloque}
                style={{ flex: 1, padding: 9, backgroundColor: (tema.acentoFondo ?? tema.acento), borderRadius: 6, alignItems: 'center' }}>
                <Text style={{ color: tema.sobreAcento, fontWeight: '600' }}>{bloqueEditandoId ? 'Guardar' : 'Agregar'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* ── Panel: pegar texto ── */}
        {modoImport === 'texto' && (
          <View style={{ backgroundColor: tema.tarjeta, borderRadius: 8, padding: 12, marginBottom: 12 }}>
            <Text style={{ color: tema.texto, fontWeight: '600', marginBottom: 6 }}>Pegar tabla de texto</Text>
            <Text style={{ color: tema.textoSecundario, fontSize: 11, marginBottom: 8 }}>
              Pegá filas de Excel o Google Sheets. Separadores: tab, punto y coma o coma.{'\n'}
              Formato: Fecha | Inicio | Fin | Tipo  ó  Fecha | Inicio-Fin | Tipo
            </Text>
            <TouchableOpacity
              onPress={() => copiarAlPortapapeles(generarEjemploTexto(), 'Ejemplo copiado')}
              style={{ marginBottom: 8, backgroundColor: tema.fondo, borderRadius: 6, padding: 7,
                alignItems: 'center', borderWidth: 1, borderColor: tema.acento }}>
              <Text style={{ color: tema.acento, fontSize: 11, fontWeight: '600' }}>📋 Copiar ejemplo de texto</Text>
            </TouchableOpacity>
            <TextInput
              accessibilityLabel="Horarios para importar"
              style={{ backgroundColor: tema.fondo, color: tema.texto, padding: 10, borderRadius: 6,
                minHeight: 100, textAlignVertical: 'top', fontFamily: 'monospace', fontSize: 12, marginBottom: 10 }}
              value={textoTabla}
              onChangeText={v => { setTextoTabla(v); setFilasParseadas([]); }}
              multiline
              placeholder={'15/03/2026\t08:00\t10:00\tTeórica\n17/03/2026\t14:00\t16:00\tPráctica'}
              placeholderTextColor={tema.textoSecundario}
            />
            {filasParseadas.length > 0 && (
              <View style={{ marginBottom: 10 }}>
                {filasParseadas.map((f, i) => (
                  <View key={i} style={{ flexDirection: 'row', alignItems: 'flex-start', marginBottom: 4, gap: 6 }}>
                    <Text style={{ fontSize: 12 }}>{f.error ? '❌' : '✅'}</Text>
                    <Text style={{ color: f.error ? '#F44336' : tema.texto, fontSize: 11, flex: 1 }}>
                      {f.error ? f.error : `${f.fecha}  ${fmtMin(f.horaInicio!)}–${fmtMin(f.horaFin!)}  · ${f.tipo}`}
                    </Text>
                  </View>
                ))}
              </View>
            )}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TouchableOpacity
                onPress={() => { setModoImport(null); setTextoTabla(''); setFilasParseadas([]); }}
                style={{ flex: 1, padding: 9, backgroundColor: tema.fondo, borderRadius: 6, alignItems: 'center' }}>
                <Text style={{ color: tema.textoSecundario }}>Cancelar</Text>
              </TouchableOpacity>
              {filasParseadas.length === 0 ? (
                <TouchableOpacity
                  onPress={() => {
                    const filas = parsearCSV(textoTabla);
                    if (filas.length === 0) showAviso('No hay horarios para leer', 'Pegá al menos una fila con fecha y hora.');
                    setFilasParseadas(filas);
                  }}
                  style={{ flex: 1, padding: 9, backgroundColor: (tema.acentoFondo ?? tema.acento), borderRadius: 6, alignItems: 'center' }}>
                  <Text style={{ color: tema.sobreAcento, fontWeight: '600' }}>Parsear</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  onPress={() => {
                    agregarImportadas(bloquesDeFilas(filasParseadas));
                    setModoImport(null); setTextoTabla(''); setFilasParseadas([]);
                  }}
                  disabled={filasParseadas.every(f => f.error)}
                  style={{ flex: 1, padding: 9, backgroundColor: filasParseadas.some(f => !f.error) ? (tema.acentoFondo ?? tema.acento) : tema.tarjeta, borderRadius: 6, alignItems: 'center' }}>
                  <Text style={{ color: tema.sobreAcento, fontWeight: '600' }}>
                    Agregar {contar(filasParseadas.filter(f => !f.error).length, 'válido', 'válidos')}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}

        {/* ── Panel: CSV ── */}
        {modoImport === 'csv' && (
          <View style={{ backgroundColor: tema.tarjeta, borderRadius: 8, padding: 12, marginBottom: 12 }}>
            <Text style={{ color: tema.texto, fontWeight: '600', marginBottom: 6 }}>Importar CSV</Text>
            <TouchableOpacity
              onPress={() => setMostrarAcordeonCSV(v => !v)}
              style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
                backgroundColor: tema.fondo, borderRadius: 6, padding: 8, marginBottom: 8 }}>
              <Text style={{ color: tema.acento, fontSize: 12 }}>¿Cómo armar el CSV?</Text>
              <Text style={{ color: tema.acento }}>{mostrarAcordeonCSV ? '▲' : '▼'}</Text>
            </TouchableOpacity>
            {mostrarAcordeonCSV && (
              <View style={{ backgroundColor: tema.fondo, borderRadius: 6, padding: 10, marginBottom: 8 }}>
                <Text style={{ color: tema.texto, fontSize: 11, fontWeight: '700', marginBottom: 4 }}>
                  Columnas (separadas por coma, punto y coma o tab):
                </Text>
                {[
                  ['1', 'Fecha', '15/03/2026  ó  2026-03-15'],
                  ['2', 'Hora inicio', '08:00  ó  8'],
                  ['3', 'Hora fin', '10:00'],
                  ['4', 'Tipo (opcional)', 'Teorica · Practica · Parcial · Otro'],
                ].map(([col, nombre, ejemplo]) => (
                  <View key={col} style={{ flexDirection: 'row', marginBottom: 3, gap: 6 }}>
                    <Text style={{ color: tema.textoSecundario, fontSize: 10, width: 14 }}>{col}.</Text>
                    <Text style={{ color: tema.texto, fontSize: 10, width: 80, fontWeight: '600' }}>{nombre}</Text>
                    <Text style={{ color: tema.textoSecundario, fontSize: 10, flex: 1 }}>{ejemplo}</Text>
                  </View>
                ))}
                <Text style={{ color: tema.textoSecundario, fontSize: 10, marginTop: 6 }}>
                  También acepta rango en col 2: "08:00-10:00" (la col 3 sería el tipo).
                </Text>
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                  <TouchableOpacity
                    onPress={descargarEjemploCSV}
                    style={{ flex: 1, backgroundColor: (tema.acentoFondo ?? tema.acento), borderRadius: 6, padding: 7, alignItems: 'center' }}>
                    <Text style={{ color: tema.sobreAcento, fontSize: 11, fontWeight: '600' }}>⬇ Descargar .csv</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => copiarAlPortapapeles(generarEjemploCSV(), 'Ejemplo CSV copiado')}
                    style={{ flex: 1, backgroundColor: tema.fondo, borderRadius: 6, padding: 7, alignItems: 'center',
                      borderWidth: 1, borderColor: tema.acento }}>
                    <Text style={{ color: tema.acento, fontSize: 11, fontWeight: '600' }}>📋 Copiar</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
            {filasParseadas.length > 0 && (
              <View style={{ marginBottom: 10 }}>
                {filasParseadas.map((f, i) => (
                  <View key={i} style={{ flexDirection: 'row', alignItems: 'flex-start', marginBottom: 4, gap: 6 }}>
                    <Text style={{ fontSize: 12 }}>{f.error ? '❌' : '✅'}</Text>
                    <Text style={{ color: f.error ? '#F44336' : tema.texto, fontSize: 11, flex: 1 }}>
                      {f.error ? f.error : `${f.fecha}  ${fmtMin(f.horaInicio!)}–${fmtMin(f.horaFin!)}  · ${f.tipo}`}
                    </Text>
                  </View>
                ))}
              </View>
            )}
            <View style={{ flexDirection: Platform.OS === 'web' ? 'column-reverse' : 'row', gap: 8 }}>
              <TouchableOpacity
                onPress={() => { setModoImport(null); setTextoTabla(''); setFilasParseadas([]); setMostrarAcordeonCSV(false); }}
                style={{ ...celdaFila, padding: 9, backgroundColor: tema.fondo, borderRadius: 6, alignItems: 'center' }}>
                <Text style={{ color: tema.textoSecundario }}>Cancelar</Text>
              </TouchableOpacity>
              {filasParseadas.length === 0 ? (
                <View style={celdaFila}>
                  <ZonaArchivo
                    compacta
                    extensiones={['.csv', '.txt']}
                    etiquetaBoton="📂 Abrir archivo CSV"
                    onElegir={importarDesdeCSV}
                    onArchivo={t => procesarCSV(t)}
                  />
                </View>
              ) : (
                <TouchableOpacity
                  onPress={() => {
                    agregarImportadas(bloquesDeFilas(filasParseadas));
                    setModoImport(null); setTextoTabla(''); setFilasParseadas([]); setMostrarAcordeonCSV(false);
                  }}
                  disabled={filasParseadas.every(f => f.error)}
                  style={{ ...celdaFila, padding: 9, backgroundColor: filasParseadas.some(f => !f.error) ? (tema.acentoFondo ?? tema.acento) : tema.tarjeta, borderRadius: 6, alignItems: 'center' }}>
                  <Text style={{ color: tema.sobreAcento, fontWeight: '600' }}>
                    Agregar {contar(filasParseadas.filter(f => !f.error).length, 'válido', 'válidos')}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}

        {/* ── Panel: JSON ── */}
        {modoImport === 'json' && (
          <View style={{ backgroundColor: tema.tarjeta, borderRadius: 8, padding: 12, marginBottom: 12 }}>
            <Text style={{ color: tema.texto, fontWeight: '600', marginBottom: 6 }}>Importar JSON</Text>
            <TouchableOpacity
              onPress={() => setMostrarAcordeonCSV(v => !v)}
              style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
                backgroundColor: tema.fondo, borderRadius: 6, padding: 8, marginBottom: 8 }}>
              <Text style={{ color: tema.acento, fontSize: 12 }}>¿Cómo armar el JSON?</Text>
              <Text style={{ color: tema.acento }}>{mostrarAcordeonCSV ? '▲' : '▼'}</Text>
            </TouchableOpacity>
            {mostrarAcordeonCSV && (
              <View style={{ backgroundColor: tema.fondo, borderRadius: 6, padding: 10, marginBottom: 8 }}>
                <Text style={{ color: tema.texto, fontSize: 11, fontWeight: '700', marginBottom: 4 }}>
                  Formato esperado:
                </Text>
                <Text style={{ color: tema.textoSecundario, fontSize: 10, fontFamily: 'monospace' }}>
                  {'{\n  "nombre": "Materia",\n  "bloques": [\n    {\n      "fecha": "YYYY-MM-DD",\n      "horaInicio": 480,\n      "horaFin": 600,\n      "tipo": "teorica"\n    }\n  ]\n}'}
                </Text>
                <Text style={{ color: tema.textoSecundario, fontSize: 10, marginTop: 6 }}>
                  horaInicio/horaFin: minutos desde 00:00 (ej: 480 = 8:00)
                </Text>
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                  <TouchableOpacity
                    onPress={async () => {
                      try {
                        await compartirArchivo('ejemplo_horario.json', generarEjemploJSONMateria(), 'application/json');
                      } catch (e: any) { showAlert('Error', e.message); }
                    }}
                    style={{ flex: 1, backgroundColor: (tema.acentoFondo ?? tema.acento), borderRadius: 6, padding: 7, alignItems: 'center' }}>
                    <Text style={{ color: tema.sobreAcento, fontSize: 11, fontWeight: '600' }}>⬇ Descargar .json</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => copiarAlPortapapeles(generarEjemploJSONMateria(), 'Ejemplo JSON copiado')}
                    style={{ flex: 1, backgroundColor: tema.fondo, borderRadius: 6, padding: 7, alignItems: 'center',
                      borderWidth: 1, borderColor: tema.acento }}>
                    <Text style={{ color: tema.acento, fontSize: 11, fontWeight: '600' }}>📋 Copiar</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
            <View style={{ flexDirection: Platform.OS === 'web' ? 'column-reverse' : 'row', gap: 8 }}>
              <TouchableOpacity
                onPress={() => { setModoImport(null); setMostrarAcordeonCSV(false); }}
                style={{ ...celdaFila, padding: 9, backgroundColor: tema.fondo, borderRadius: 6, alignItems: 'center' }}>
                <Text style={{ color: tema.textoSecundario }}>Cancelar</Text>
              </TouchableOpacity>
              <View style={celdaFila}>
                <ZonaArchivo
                  compacta
                  extensiones={['.json']}
                  etiquetaBoton="📂 Abrir archivo JSON"
                  onElegir={async () => { setMostrarAcordeonCSV(false); await importarDesdeJSON(); setModoImport(null); }}
                  onArchivo={async t => { setMostrarAcordeonCSV(false); procesarJSONHorario(t); setModoImport(null); }}
                />
              </View>
            </View>
          </View>
        )}

        {/* ── Panel: ICS ── */}
        {modoImport === 'ics' && (
          <View style={{ backgroundColor: tema.tarjeta, borderRadius: 8, padding: 12, marginBottom: 12 }}>
            <Text style={{ color: tema.texto, fontWeight: '600', marginBottom: 6 }}>Importar ICS</Text>
            {eventosICS.length === 0 ? (
              <>
                <Text style={{ color: tema.textoSecundario, fontSize: 11, marginBottom: 8 }}>
                  Importá un archivo .ics (Google Calendar, Outlook, etc.).{'\n'}
                  Los eventos que se repiten se agregan por N semanas, o hasta donde diga el calendario.
                </Text>
                <View style={{ flexDirection: Platform.OS === 'web' ? 'column-reverse' : 'row', gap: 8 }}>
                  <TouchableOpacity
                    onPress={() => setModoImport(null)}
                    style={{ ...celdaFila, padding: 9, backgroundColor: tema.fondo, borderRadius: 6, alignItems: 'center' }}>
                    <Text style={{ color: tema.textoSecundario }}>Cancelar</Text>
                  </TouchableOpacity>
                  <View style={celdaFila}>
                    <ZonaArchivo
                      compacta
                      extensiones={['.ics']}
                      etiquetaBoton="📂 Abrir archivo ICS"
                      onElegir={importarDesdeICS}
                      onArchivo={t => procesarICS(t)}
                    />
                  </View>
                </View>
              </>
            ) : (
              <>
                <Text style={{ color: tema.textoSecundario, fontSize: 11, marginBottom: 8 }}>
                  Encontramos {contar(eventosICS.length, 'evento', 'eventos')}.{' '}
                  {eventosICS.some(e => e.esRecurrente)
                    ? `${contar(eventosICS.filter(e => e.esRecurrente).length, 'se repite', 'se repiten')}.`
                    : 'Ninguno es recurrente.'}
                </Text>
                {eventosICS.some(e => e.esRecurrente) && (
                  <View style={{ marginBottom: 12 }}>
                    <Text style={{ color: tema.textoSecundario, fontSize: 12, marginBottom: 4 }}>
                      ¿Cuántas semanas expandir los eventos recurrentes?
                    </Text>
                    <TextInput
                      accessibilityLabel="Cuántas semanas expandir"
                      style={{ backgroundColor: tema.fondo, color: tema.texto, padding: 8, borderRadius: 6, width: 80 }}
                      value={semanasICS}
                      onChangeText={setSemanasICS}
                      keyboardType="number-pad"
                      placeholder="16"
                      placeholderTextColor={tema.textoSecundario}
                    />
                  </View>
                )}
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TouchableOpacity
                    onPress={() => { setModoImport(null); setEventosICS([]); }}
                    style={{ flex: 1, padding: 9, backgroundColor: tema.fondo, borderRadius: 6, alignItems: 'center' }}>
                    <Text style={{ color: tema.textoSecundario }}>Cancelar</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={confirmarICS}
                    style={{ flex: 1, padding: 9, backgroundColor: (tema.acentoFondo ?? tema.acento), borderRadius: 6, alignItems: 'center' }}>
                    <Text style={{ color: tema.sobreAcento, fontWeight: '600' }}>Agregar bloques</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        )}

        {/* ── Botones de acción ── */}
        {!mostrarFormBloque && modoImport === null && (
          <>
            {mostrarMenuImport ? (
              <View style={{ backgroundColor: tema.tarjeta, borderRadius: 8, padding: 10, marginBottom: 8 }}>
                <Text style={{ color: tema.textoSecundario, fontSize: 11, marginBottom: 8, textAlign: 'center' }}>
                  Elegí el formato de importación
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {[
                    { label: '📋 Pegar texto', onPress: () => { setModoImport('texto'); setMostrarMenuImport(false); } },
                    { label: '📄 CSV', onPress: () => { setModoImport('csv'); setMostrarMenuImport(false); } },
                    { label: '{ } JSON', onPress: () => { setModoImport('json'); setMostrarMenuImport(false); } },
                    { label: '📅 ICS', onPress: () => { setModoImport('ics'); setMostrarMenuImport(false); } },
                  ].map(({ label, onPress }) => (
                    <TouchableOpacity key={label} onPress={onPress}
                      style={{ flex: 1, minWidth: '45%', backgroundColor: tema.fondo, padding: 9, borderRadius: 6, alignItems: 'center' }}>
                      <Text style={{ color: tema.acento, fontSize: 12 }}>{label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <TouchableOpacity onPress={() => setMostrarMenuImport(false)} style={{ marginTop: 8, alignItems: 'center' }}>
                  <Text style={{ color: tema.textoSecundario, fontSize: 12 }}>Cancelar</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
                <TouchableOpacity
                  onPress={() => setMostrarFormBloque(true)}
                  style={{ flex: 1, backgroundColor: tema.tarjeta, padding: 10, borderRadius: 8, alignItems: 'center' }}>
                  <Text style={{ color: tema.acento }}>+ Agregar bloque</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setMostrarMenuImport(true)}
                  style={{ flex: 1, backgroundColor: tema.tarjeta, padding: 10, borderRadius: 8, alignItems: 'center' }}>
                  <Text style={{ color: tema.acento }}>📋 Importar</Text>
                </TouchableOpacity>
              </View>
            )}
            {(form.bloques ?? []).length > 0 && (
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16 }}>
                <TouchableOpacity
                  onPress={exportarJSON}
                  style={{ flex: 1, backgroundColor: tema.tarjeta, padding: 10, borderRadius: 8, alignItems: 'center',
                    borderWidth: 1, borderColor: tema.acento }}>
                  <Text style={{ color: tema.acento }}>⬆ JSON</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setMostrarQrHorario(true)}
                  style={{ flex: 1, backgroundColor: tema.tarjeta, padding: 10, borderRadius: 8, alignItems: 'center',
                    borderWidth: 1, borderColor: tema.acento }}>
                  <Text style={{ color: tema.acento }}>📷 QR</Text>
                </TouchableOpacity>
              </View>
            )}
          </>
        )}

        </>)}

        {/* ── TAB: ASISTENCIA ── */}
        {tabActiva === 'asistencia' && (<>

        <Text style={{ color: tema.acento, fontWeight: '600', marginBottom: 10, marginTop: 8 }}>ASISTENCIA</Text>

        {/* Punto 7: una tarjeta por tipo, con el máximo de faltas adentro */}
        {(
          [
            { label: config.labelTeorica || 'Teórica', tipo: 'teorica' as const, key: 'faltasMaxTeorica' as const, keyModo: 'modoFaltasTeorica' as const, keyMin: 'asistenciaMinTeorica' as const },
            { label: config.labelPractica || 'Práctica', tipo: 'practica' as const, key: 'faltasMaxPractica' as const, keyModo: 'modoFaltasPractica' as const, keyMin: 'asistenciaMinPractica' as const },
          ] as const
        ).map(({ label, tipo, key, keyModo, keyMin }) => (
          <MedidorAsistencia
            key={tipo}
            label={label}
            faltas={(form.faltas ?? []).filter(f => f.tipo === tipo && !f.justificada).length}
            max={faltasMaxEfectivas(form, tipo)}
            onCambiarMax={max => setForm(f => ({ ...f, [key]: max }))}
            modo={form[keyModo] ?? 'numero'}
            onCambiarModo={modo => setForm(f => ({ ...f, [keyModo]: modo }))}
            asistenciaMin={form[keyMin]}
            onCambiarAsistenciaMin={pct => setForm(f => ({ ...f, [keyMin]: pct }))}
            totalClases={clasesDeCursada(form, tipo)}
          />
        ))}

        {/* Formulario de nueva falta */}
        {mostrarFormFalta && (
          <View ref={anclaEditar('form-falta')} collapsable={false} style={{ backgroundColor: tema.tarjeta, borderRadius: 8, padding: 12, marginBottom: 12 }}>
            <Text style={{ color: tema.textoSecundario, fontSize: 12, marginBottom: 6 }}>Tipo</Text>
            <View style={{ flexDirection: 'row', gap: 6, marginBottom: 10 }}>
              {(
                [
                  { key: 'teorica' as const, label: config.labelTeorica || 'Teórica' },
                  { key: 'practica' as const, label: config.labelPractica || 'Práctica' },
                ] as const
              ).map(({ key, label }) => (
                <TouchableOpacity
                  accessibilityRole="button" {...estadoA11y({ selected: faltaNueva.tipo === key })}
                  key={key}
                  onPress={() => {
                    setFaltaNueva(f => ({ ...f, tipo: key, fechaStr: fechaFaltaManual ? f.fechaStr : '' }));
                    setMostrarDropdownFechaFalta(false);
                  }}
                  style={{
                    flex: 1, paddingVertical: 8, borderRadius: 6, alignItems: 'center',
                    backgroundColor: faltaNueva.tipo === key ? (tema.acentoFondo ?? tema.acento) : tema.fondo,
                  }}
                >
                  <Text style={{
                    color: faltaNueva.tipo === key ? tema.sobreAcento : tema.textoSecundario,
                    fontSize: 12, fontWeight: '600',
                  }}>
                    {label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={{ color: tema.textoSecundario, fontSize: 12, marginBottom: 4 }}>Fecha</Text>
            {!fechaFaltaManual ? (
              <>
                <TouchableOpacity
                  onPress={() => setMostrarDropdownFechaFalta(v => !v)}
                  style={{
                    backgroundColor: tema.fondo, padding: 8, borderRadius: 6,
                    marginBottom: mostrarDropdownFechaFalta ? 4 : 10,
                    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
                  }}
                >
                  <Text style={{ color: faltaNueva.fechaStr ? tema.texto : tema.textoSecundario }}>
                    {faltaNueva.fechaStr || 'Elegir fecha de horario...'}
                  </Text>
                  <Text style={{ color: tema.acento, fontSize: 11 }}>{mostrarDropdownFechaFalta ? '▲' : '▼'}</Text>
                </TouchableOpacity>
                {mostrarDropdownFechaFalta && (
                  <View style={{ backgroundColor: tema.fondo, borderRadius: 6, marginBottom: 10, maxHeight: 160, borderWidth: 1, borderColor: tema.borde }}>
                    {fechasDisponiblesFalta.length === 0 ? (
                      <Text style={{ color: tema.textoSecundario, fontSize: 12, padding: 10, textAlign: 'center' }}>
                        {(form.bloques ?? []).some(b => b.tipo === faltaNueva.tipo) ? 'Todavía no hubo clases de este tipo' : 'No hay horarios de este tipo cargados'}
                      </Text>
                    ) : (
                      <ScrollView nestedScrollEnabled>
                        {fechasDisponiblesFalta.map(fechaISO => (
                          <TouchableOpacity
                            key={fechaISO}
                            onPress={() => {
                              setFaltaNueva(f => ({ ...f, fechaStr: isoADDMMAAAA(fechaISO) }));
                              setMostrarDropdownFechaFalta(false);
                            }}
                            style={{ padding: 8, borderBottomWidth: 1, borderBottomColor: tema.borde }}
                          >
                            <Text style={{ color: tema.texto, textAlign: 'center' }}>{fmtFechaBloque(fechaISO)}</Text>
                          </TouchableOpacity>
                        ))}
                      </ScrollView>
                    )}
                  </View>
                )}
                <TouchableOpacity onPress={() => { setFechaFaltaManual(true); setMostrarDropdownFechaFalta(false); }}>
                  <Text style={{ color: tema.acento, fontSize: 11, marginBottom: 10 }}>
                    Escribir fecha manualmente
                  </Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <TextInput
                  accessibilityLabel="Fecha de la falta"
                  style={{ backgroundColor: tema.fondo, color: tema.texto, padding: 8, borderRadius: 6, marginBottom: 6 }}
                  value={faltaNueva.fechaStr}
                  onChangeText={v => setFaltaNueva(f => ({ ...f, fechaStr: autoFormatFechaBloque(f.fechaStr, v) }))}
                  placeholder="15/03/2026"
                  placeholderTextColor={tema.textoSecundario}
                  keyboardType="numbers-and-punctuation"
                />
                <TouchableOpacity onPress={() => { setFechaFaltaManual(false); setFaltaNueva(f => ({ ...f, fechaStr: '' })); }}>
                  <Text style={{ color: tema.acento, fontSize: 11, marginBottom: 10 }}>
                    Elegir de horarios cargados
                  </Text>
                </TouchableOpacity>
              </>
            )}

            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <Text style={{ color: tema.textoSecundario, fontSize: 12 }}>Justificada</Text>
              <Interruptor
                accessibilityLabel="Justificada"
                value={faltaNueva.justificada}
                onValueChange={v => setFaltaNueva(f => ({ ...f, justificada: v }))}
                color={tema.acento}
              />
            </View>

            <Text style={{ color: tema.textoSecundario, fontSize: 12, marginBottom: 4 }}>Nota (opcional)</Text>
            <TextInput
              accessibilityLabel="Nota de la falta (opcional)"
              style={{ backgroundColor: tema.fondo, color: tema.texto, padding: 8, borderRadius: 6, marginBottom: 12 }}
              value={faltaNueva.nota}
              onChangeText={v => setFaltaNueva(f => ({ ...f, nota: v }))}
              placeholder="ej: médico, lluvia..."
              placeholderTextColor={tema.textoSecundario}
            />

            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TouchableOpacity
                onPress={() => {
                  setMostrarFormFalta(false);
                  setFaltaNueva({ fechaStr: '', tipo: 'teorica', nota: '', justificada: false });
                  setFechaFaltaManual(false);
                  setMostrarDropdownFechaFalta(false);
                }}
                style={{ flex: 1, padding: 9, backgroundColor: tema.fondo, borderRadius: 6, alignItems: 'center' }}
              >
                <Text style={{ color: tema.textoSecundario }}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={confirmarFalta}
                style={{ flex: 1, padding: 9, backgroundColor: (tema.acentoFondo ?? tema.acento), borderRadius: 6, alignItems: 'center' }}
              >
                <Text style={{ color: tema.sobreAcento, fontWeight: '600' }}>Registrar</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Botón agregar falta */}
        {!mostrarFormFalta && (
          <TouchableOpacity
            ref={anclaEditar('mas-falta')}
            onPress={() => setMostrarFormFalta(true)}
            style={{ backgroundColor: tema.tarjeta, padding: 10, borderRadius: 8, alignItems: 'center', marginBottom: 12 }}
          >
            <Text style={{ color: tema.acento }}>＋ Registrar falta</Text>
          </TouchableOpacity>
        )}

        {/* Historial de faltas */}
        {(form.faltas ?? []).length > 0 && (
          <View style={{ marginBottom: 16 }}>
            <TouchableOpacity
              onPress={() => setHistorialAbierto(v => !v)}
              accessibilityRole="button"
              {...estadoA11y({ expanded: historialAbierto })}
              style={{ paddingVertical: 6, marginBottom: 4 }}
            >
              <Text style={{ color: tema.textoSecundario, fontSize: 12 }}>
                Historial · {(form.faltas ?? []).length} {(form.faltas ?? []).length === 1 ? 'falta' : 'faltas'} {historialAbierto ? '▴' : '▾'}
              </Text>
            </TouchableOpacity>
            {historialAbierto && [...(form.faltas ?? [])]
              .sort((a, b) => b.fecha.localeCompare(a.fecha))
              .map(falta => {
                const tipoLabel = falta.tipo === 'teorica'
                  ? (config.labelTeorica || 'Teórica')
                  : (config.labelPractica || 'Práctica');
                return (
                  <View
                    key={falta.id}
                    style={{
                      flexDirection: 'row', alignItems: 'center',
                      backgroundColor: tema.tarjeta, borderRadius: 8,
                      padding: 10, marginBottom: 4,
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                        <Text style={{ color: tema.texto, fontSize: 13 }}>
                          {fmtFechaBloque(falta.fecha)}
                          <Text style={{ color: tema.acento }}> · {tipoLabel}</Text>
                        </Text>
                        {falta.justificada ? (
                          /* Punto 76: chip verde "Justificada" */
                          <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, backgroundColor: '#4CAF5026', borderWidth: 1, borderColor: '#4CAF50' }}>
                            <Text style={{ color: verdeBien(tema.tarjeta), fontSize: 11, fontWeight: '700' }}>✓ Justificada</Text>
                          </View>
                        ) : null}
                      </View>
                      {falta.nota ? (
                        <Text style={{ color: tema.textoSecundario, fontSize: 12, marginTop: 3 }}>
                          {falta.nota}
                        </Text>
                      ) : null}
                    </View>
                    <TouchableOpacity
                      onPress={() => borrar(borradoFalta(form, falta.id), 'Falta borrada')}
                    
                      accessibilityRole="button"
                      accessibilityLabel={`Borrar falta del ${fmtFechaBloque(falta.fecha)}`}
                    >
                      <Text style={{ color: '#F44336' }}>✕</Text>
                    </TouchableOpacity>
                  </View>
                );
              })}
          </View>
        )}

        </>)}

        {/* ── Pie, visible en todas las pestañas: crear o eliminar ── */}
        {crear && (
          <TouchableOpacity ref={anclaCrear('crear-guardar')} onPress={guardar}
            style={{ backgroundColor: (tema.acentoFondo ?? tema.acento), padding: 14, borderRadius: 10, alignItems: 'center', marginBottom: 12, marginTop: 8 }}>
            <Text style={{ color: tema.sobreAcento, fontWeight: '700', fontSize: 16 }}>💾 Crear materia</Text>
          </TouchableOpacity>
        )}
        {materiaOriginal && (
          <TouchableOpacity
            onPress={handleEliminar}
            style={{ backgroundColor: tema.tarjeta, padding: 14, borderRadius: 10, alignItems: 'center', borderWidth: 1, borderColor: '#F44336', marginTop: 8 }}
          >
            <Text style={{ color: '#F44336', fontWeight: '600', fontSize: 15 }}>🗑 Eliminar materia</Text>
          </TouchableOpacity>
        )}

        </View>
      </ScrollView>
      </ConTeclado>

      <EvaluacionesQrModal
        visible={mostrarEvalQr}
        evaluaciones={form.evaluaciones}
        onCerrar={() => setMostrarEvalQr(false)}
      />

      <QrScannerModal
        visible={mostrarScannerEval}
        onCerrar={() => setMostrarScannerEval(false)}
        onEvaluacionesDetectadas={handleEvaluacionesDetectadas}
      />

      <EvaluacionesRecibidasModal
        cantidadRecibidas={evalRecibidas ? evalRecibidas.length : null}
        nombreMateria={form.nombre ?? ''}
        cantidadActuales={form.evaluaciones.length}
        onAgregar={() => {
          const recibidas = evalRecibidas ?? [];
          setForm(f => ({ ...f, evaluaciones: [...f.evaluaciones, ...conIdsNuevos(recibidas)] }));
          setEvalRecibidas(null);
        }}
        onReemplazar={() => {
          const recibidas = evalRecibidas ?? [];
          setForm(f => ({ ...f, evaluaciones: recibidas }));
          setEvalRecibidas(null);
        }}
        onCancelar={() => setEvalRecibidas(null)}
      />

      {/* ── Modal QR horario ── */}
      <Modal
        visible={mostrarQrHorario}
        animationType="slide"
        transparent
        onRequestClose={() => setMostrarQrHorario(false)}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.75)',
          justifyContent: 'center', alignItems: 'center', padding: 20 }}>
          <CajaVentana estilo={{ backgroundColor: tema.tarjeta, borderRadius: 16, width: '100%', maxWidth: 420 }}
            contenido={{ padding: 24, alignItems: 'center' }}>
            <Text style={{ color: tema.texto, fontSize: 17, fontWeight: '700', marginBottom: 4 }}>
              Compartir horario QR
            </Text>
            <Text style={{ color: tema.textoSecundario, fontSize: 13, marginBottom: 16, textAlign: 'center' }}>
              Escaneá este QR desde otro dispositivo con la app Cursus para importar los bloques de {form.nombre || 'esta materia'}.
            </Text>
            {(() => {
              const json = exportarJSONMateria(form);
              const compressed = LZString.compressToBase64(json);
              const qrData = JSON.stringify({ type: 'cursus-horario', data: compressed });
              return (
                <View style={{ marginBottom: 16 }}>
                <QrGrande value={qrData} />
                </View>
              );
            })()}
            <TouchableOpacity onPress={() => setMostrarQrHorario(false)} style={{ padding: 10 }}>
              <Text style={{ color: tema.textoSecundario }}>Cerrar</Text>
            </TouchableOpacity>
          </CajaVentana>
        </View>
      </Modal>

      <ConfirmModal
        visible={showConfirmEliminar}
        titulo="Eliminar materia"
        mensaje={`¿Seguro que querés eliminar "${form.nombre}"? Se borran también sus notas y su horario.`}
        labelConfirmar="Eliminar"
        destructivo
        onConfirmar={() => { 
          setShowConfirmEliminar(false);
          saliendo.current = true;
          const deshacer = eliminarMateria(form.id, form.numero);
          navigation.goBack();
          showAviso(`${form.nombre.trim() || 'Materia'}: materia borrada`, '', { label: 'Deshacer', onPress: deshacer });
        }}
        onCancelar={() => setShowConfirmEliminar(false)}
      />
      <EdicionLoteModal
        visible={modalLote}
        cantidad={seleccionLote?.size ?? 0}
        tiposBloque={tiposBloque}
        sugeridos={horariosSugeridos(form.bloques ?? [], t => tiposBloque.find(x => x.key === t)?.label ?? t)}
        superpuestas={h => (seleccionLote ? superpuestasEnLote(form, materias.filter(m => m.id !== form.id), seleccionLote, h) : 0)}
        onCancelar={() => setModalLote(false)}
        onAplicar={cambios => {
          if (seleccionLote) setForm(f => ({ ...f, bloques: aplicarLote(f.bloques ?? [], seleccionLote, cambios) }));
          setModalLote(false);
          setSeleccionLote(null);
        }}
      />
      <VistaPreviaImportModal
        bloques={vistaPreviaImport}
        etiquetaTipo={t => tiposBloque.find(x => x.key === t)?.label ?? t}
        primerDia={config.horarioPrimerDia ?? 'lunes'}
        onCancelar={() => setVistaPreviaImport(null)}
        onImportar={bloques => {
          setVistaPreviaImport(null);
          agregarImportadas(bloques);
        }}
      />
      <SalidaIncompletaModal
        faltantes={salidaIncompleta?.faltantes ?? null}
        labelDescartar={originalCompleta ? 'Descartar cambios' : 'Descartar materia'}
        detalleDescartar={crear
          ? 'Si descartás, no se guarda nada de lo que cargaste.'
          : originalCompleta
            ? 'Si descartás, queda como estaba la última vez que estuvo completa.'
            : 'Si descartás, la materia se elimina.'}
        onCompletar={() => { const f = salidaIncompleta?.faltantes ?? []; setSalidaIncompleta(null); irAFaltantes(f); }}
        onDescartar={() => {
          const accion = salidaIncompleta?.accion;
          setSalidaIncompleta(null);
          saliendo.current = true;
          if (!originalCompleta && esMateriaExistente) eliminarMateria(form.id, form.numero);
          if (accion) navigation.dispatch(accion); else navigation.goBack();
        }}
      />
      <GuardarAlSalirModal
        visible={salidaSinGuardar !== null}
        nombre={form.nombre}
        onSeguir={() => setSalidaSinGuardar(null)}
        onGuardar={() => { guardarMateria(form); salirCon(salidaSinGuardar?.accion); }}
        onDescartar={() => salirCon(salidaSinGuardar?.accion)}
      />
      <AvisoRequisitosModal
        faltantes={avisoRequisitos}
        labelCursando={getLabel('cursando')}
        onCancelar={() => setAvisoRequisitos(null)}
        onMarcarIgual={() => { setAvisoRequisitos(null); marcarCursando(); }}
        onVer={crear ? undefined : m => { setAvisoRequisitos(null); navigation.dispatch(StackActions.push('EditMateria', { materiaId: m.id })); }}
      />
    </SafeAreaView>
  );
}
