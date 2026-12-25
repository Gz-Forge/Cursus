import React, { useState, useRef } from 'react';
import { naranjaAviso } from '../theme/contraste';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { ancla } from '../tutorial/anclas';
import { Evaluacion, EvaluacionSimple, GrupoEvaluacion, SubEvaluacion, TipoNota } from '../types';
import { useTema } from '../theme/ThemeContext';
import { useStore } from '../store/useStore';
import { showAviso } from '../utils/avisos';
import {
  convertirNotaDeTipo, calcularPorcentajeEvaluacion,
  contribucionParcialEvaluacion,
  contribucionSubEvaluacion,
  pesoSubEvaluacion,
  asignadoGrupo,
  topeEnPorcentaje,
} from '../utils/calculos';
import { OpcionalEditor } from './OpcionalEditor';
import { parsearMes } from '../utils/fecha';
import { ultimoMaximo, ajustarNota, cambioDeMaximo } from '../utils/numerosNotas';
import { formatearDecimal, parsearDecimal, textoEditableDecimal } from '../utils/decimal';
import { SelectorFecha } from './SelectorFecha';
import { SelectorHorario } from './SelectorHorario';
import { esIsoValida } from '../utils/calendario';
import { HorarioSugerido } from '../utils/horarioSelector';
import { CampoSalon } from './CampoSalon';
import { estadoA11y } from '../utils/estadoA11y';
import { Interruptor } from './Interruptor';

// ── Constantes ────────────────────────────────────────────────────────────────
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

// ── Helpers de formato ────────────────────────────────────────────────────────
function fmtHoraEval(mins: number): string {
  return `${Math.floor(mins / 60).toString().padStart(2, '0')}:${(mins % 60).toString().padStart(2, '0')}`;
}

function isoToDisplay(iso: string): string {
  const [y, mo, d] = iso.split('-');
  return `${d}/${mo}/${y}`;
}

function fmtNum(n: number): string {
  return formatearDecimal(n, 2);
}

function fmtComa(n: number): string {
  return formatearDecimal(n, 1);
}

/** Una opcional suma sin pasar de su tope: cuánto termina aportando depende del resto. */
function useTextoAporte(ev: Evaluacion, contribucion: number | null): string {
  const config = useStore(s => s.config);
  if (contribucion === null) return '';
  const n = formatearDecimal(contribucion, 2);
  if (!ev.opcional) return `→ Contribuye: ${n}% a la nota final`;
  return `→ Suma hasta ${n}%, sin pasar la nota de ${formatearDecimal(topeEnPorcentaje(ev.topeOpcional, config), 2)}%`;
}

/** Etiqueta chica "opcional" junto al nombre de una evaluación plegada o desplegada. */
function EtiquetaOpcional() {
  const tema = useTema();
  return (
    <View style={{ borderWidth: 1, borderColor: tema.borde, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 1 }}>
      <Text style={{ color: tema.textoSecundario, fontSize: 10 }}>opcional</Text>
    </View>
  );
}

// ── Fecha y hora de una evaluación (puntos 1/11 y selector de hora D) ────────
function FechaHoraPicker({
  fecha,
  hora,
  horaFin,
  onActualizar,
  sugeridos = [],
  ocupadosDe,
  excluirId,
  diasMarcados,
  ocultarCuenta,
}: {
  fecha?: string;
  hora?: number;
  horaFin?: number;
  onActualizar: (p: { fecha?: string; hora?: number; horaFin?: number; ocultarCuentaRegresiva?: boolean }) => void;
  /** Punto 27: la evaluación oculta su cuenta regresiva en el horario. */
  ocultarCuenta?: boolean;
  sugeridos?: HorarioSugerido[];
  /** Horarios ocupados en una fecha (otros bloques y evaluaciones), sin esta evaluación. */
  ocupadosDe?: (fecha: string, excluirId?: string) => { inicio: number; fin: number }[];
  excluirId?: string;
  diasMarcados?: string[];
}) {
  const tema = useTema();
  const horarioCuentaRegresiva = useStore(st => st.config.horarioCuentaRegresiva) ?? true;
  const [expandido, setExpandido] = useState(false);
  const tieneFecha = esIsoValida(fecha);

  // Sin hora todavía: el primer horario sugerido o 08:00, sin hora de fin
  const inicio = hora ?? sugeridos[0]?.inicio ?? 480;
  const fin: number | null = hora === undefined ? null : (horaFin ?? null);

  // Se guarda en cada cambio, como antes
  const cambiarFecha = (iso: string) => onActualizar({ fecha: iso, hora: inicio, horaFin: fin ?? undefined });
  const cambiarHora = (v: { inicio: number; fin: number | null }) =>
    onActualizar({ fecha, hora: v.inicio, horaFin: v.fin ?? undefined });
  const limpiar = () => {
    onActualizar({ fecha: undefined, hora: undefined, horaFin: undefined });
    setExpandido(false);
  };

  const labelFecha = tieneFecha
    ? `📅 ${isoToDisplay(fecha!)}${hora !== undefined ? `  ${fmtHoraEval(hora)}` : ''}`
    : null;

  return (
    <View style={{ marginTop: 6 }}>
      {labelFecha || expandido ? (
        <TouchableOpacity
          onPress={() => setExpandido(v => !v)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
        >
          <Text style={{ color: tema.textoSecundario, fontSize: 12, flex: 1 }}>{labelFecha ?? '📅 Fecha en el horario'}</Text>
          <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 11 }}>{expandido ? '▲' : '▼'}</Text>
        </TouchableOpacity>
      ) : (
        /* Punto 69: sin fecha, un botón claro en vez de "Sin fecha en horario" */
        <TouchableOpacity
          onPress={() => setExpandido(true)}
          accessibilityRole="button"
          style={{
            alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14,
            borderWidth: 1, borderStyle: 'dashed', borderColor: tema.acentoLineas ?? tema.acento,
          }}
        >
          <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 12, fontWeight: '600' }}>＋ Agregar al horario</Text>
        </TouchableOpacity>
      )}

      {expandido && (
        <View style={{ marginTop: 6, gap: 8 }}>
          <SelectorFecha fecha={fecha} onCambiar={cambiarFecha} diasMarcados={diasMarcados} />
          {tieneFecha ? (
            <SelectorHorario
              inicio={inicio}
              fin={fin}
              onCambiar={cambiarHora}
              sugeridos={sugeridos}
              ocupados={ocupadosDe ? ocupadosDe(fecha!, excluirId) : []}
              permiteSinFin
            />
          ) : (
            <Text style={{ color: tema.textoSecundario, fontSize: 12, textAlign: 'center' }}>Elegí el día para poner la hora.</Text>
          )}
          {tieneFecha && (
            <TouchableOpacity onPress={limpiar} style={{ alignItems: 'center', paddingVertical: 4 }}>
              <Text style={{ color: '#F44336', fontSize: 12 }}>Quitar del horario</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Punto 27: cuenta regresiva en el bloque del horario (solo si hay fecha y está activa en Ajustes) */}
      {tieneFecha && horarioCuentaRegresiva && (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
          <Text style={{ color: tema.textoSecundario, fontSize: 12, flex: 1, marginRight: 8 }}>Mostrar cuenta regresiva</Text>
          <Interruptor
            accessibilityLabel="Mostrar cuenta regresiva"
            value={!ocultarCuenta}
            onValueChange={v => onActualizar({ ocultarCuentaRegresiva: v ? undefined : true })}
          />
        </View>
      )}
    </View>
  );
}

// ── Input de nota con estado local string (coma decimal; acepta "," y ".") ──
interface NotaInputProps {
  value: number | null;
  etiqueta: string;
  onChange: (v: number | null) => void;
  /** Al salir del campo. Devuelve el valor que quedó, para mostrarlo. */
  onFin?: (v: number | null) => number;
  style?: object;
  placeholder?: string;
  placeholderTextColor?: string;
}
function NotaInput({ value, etiqueta, onChange, onFin, style, placeholder, placeholderTextColor }: NotaInputProps) {
  const [str, setStr] = useState<string>(value !== null ? formatearDecimal(value, 2) : '');

  React.useEffect(() => {
    const parsed = parsearDecimal(str);
    const externalChanged = value === null ? str !== '' : parsed !== value;
    // Un "7," a medias no se pisa
    if (externalChanged && !str.endsWith(',')) {
      setStr(value !== null ? formatearDecimal(value, 2) : '');
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <TextInput
      accessibilityLabel={etiqueta}
      style={style}
      value={str}
      keyboardType="decimal-pad"
      placeholder={placeholder}
      placeholderTextColor={placeholderTextColor}
      // Al salir se muestra lo que quedó guardado: "125" sobre 12 se guarda como 12 sin que cambie el valor.
      onBlur={() => {
        const final = onFin ? onFin(parsearDecimal(str)) : value;
        setStr(final !== null ? formatearDecimal(final, 2) : '');
      }}
      onChangeText={v => {
        const normalized = textoEditableDecimal(v, 2);
        setStr(normalized);
        const num = parsearDecimal(normalized);
        if (num !== null) {
          onChange(num);
        } else if (normalized === '' || normalized === ',') {
          onChange(null);
        }
      }}
    />
  );
}

// ── Componente principal ──
interface Props {
  evaluacion: Evaluacion;
  onChange: (ev: Evaluacion) => void;
  onEliminar: () => void;
  onEliminarPrueba: (id: string) => void;
  /** El tutorial señala el tacho de esta evaluación. */
  senalarBorrar?: boolean;
  isColapsada: (id: string) => boolean;
  onToggleColapso: (id: string) => void;
  /** Punto 64: máximo para una prueba nueva si el grupo todavía no tiene ninguna en modo Número. */
  maximoSugerido?: number;
  /** Selector de hora D: horarios de la materia, ocupados del día y días con clase. */
  horariosSugeridos?: HorarioSugerido[];
  ocupadosDe?: (fecha: string, excluirId?: string) => { inicio: number; fin: number }[];
  diasConClase?: string[];
}

export function EvaluacionItem({ evaluacion, onChange, onEliminar, onEliminarPrueba, senalarBorrar, isColapsada, onToggleColapso, maximoSugerido, horariosSugeridos, ocupadosDe, diasConClase }: Props) {
  const tema = useTema();
  const contribucion = calcularPorcentajeEvaluacion(evaluacion);
  const textoAporte = useTextoAporte(evaluacion, contribucion);

  // id (evaluación, grupo o sub-evaluación) cuyo nombre está en edición — null = ninguno
  const [editandoId, setEditandoId] = useState<string | null>(null);

  const actualizarSimple = (campo: Partial<EvaluacionSimple>) => {
    onChange({ ...evaluacion, ...campo } as EvaluacionSimple);
  };

  const actualizarSub = (idx: number, campo: Partial<SubEvaluacion>) => {
    const grupo = evaluacion as GrupoEvaluacion;
    const subs = grupo.subEvaluaciones.map((s, i) => i === idx ? { ...s, ...campo } : s);
    onChange({ ...grupo, subEvaluaciones: subs });
  };

  // Al cambiar el tipo de nota, convierte el valor ya ingresado para que la
  // contribución no cambie (sin redondear: podía exonerar), y fija/libera el máximo (100 en porcentaje).
  const cambiarTipoNotaSimple = (nuevoTipo: TipoNota) => {
    const simple = evaluacion as EvaluacionSimple;
    if (nuevoTipo === simple.tipoNota) return;
    if (nuevoTipo === 'porcentaje') {
      actualizarSimple({ tipoNota: 'porcentaje', ...convertirNotaDeTipo(simple.nota, simple.notaMaxima, 'porcentaje'), maximoNumero: simple.notaMaxima });
    } else {
      const nuevoMax = simple.maximoNumero ?? maximoSugerido ?? 10;
      actualizarSimple({ tipoNota: 'numero', ...convertirNotaDeTipo(simple.nota, 100, 'numero', nuevoMax) });
    }
  };

  const cambiarTipoNotaSub = (idx: number, nuevoTipo: TipoNota) => {
    const grupo = evaluacion as GrupoEvaluacion;
    const sub = grupo.subEvaluaciones[idx];
    if (nuevoTipo === sub.tipoNota) return;
    if (nuevoTipo === 'porcentaje') {
      actualizarSub(idx, { tipoNota: 'porcentaje', ...convertirNotaDeTipo(sub.nota, sub.notaMaxima, 'porcentaje'), maximoNumero: sub.notaMaxima });
    } else {
      const nuevoMax = sub.maximoNumero ?? maximoSugerido ?? 10;
      actualizarSub(idx, { tipoNota: 'numero', ...convertirNotaDeTipo(sub.nota, 100, 'numero', nuevoMax) });
    }
  };

  const agregarSub = () => {
    const grupo = evaluacion as GrupoEvaluacion;
    if (grupo.subEvaluaciones.length >= 50) {
      showAviso('Límite alcanzado', 'Máximo 50 pruebas por grupo.');
      return;
    }
    // Punto 64: la prueba nueva trae el máximo de la anterior del grupo (o el último usado)
    const maxPrevio = ultimoMaximo([grupo], []);
    const tieneNumero = grupo.subEvaluaciones.some(s => s.tipoNota === 'numero');
    const nueva: SubEvaluacion = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, nombre: '', tipoNota: 'numero', nota: null,
      notaMaxima: tieneNumero ? maxPrevio : (maximoSugerido ?? maxPrevio),
    };
    onChange({ ...grupo, subEvaluaciones: [...grupo.subEvaluaciones, nueva] });
  };

  const estilos = StyleSheet.create({
    contenedor: { backgroundColor: tema.tarjeta, borderRadius: 10, padding: 12, marginBottom: 8 },
    fila: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
    input: { backgroundColor: tema.fondo, color: tema.texto, padding: 8, borderRadius: 6, fontSize: 14, flex: 1 },
    label: { color: tema.textoSecundario, fontSize: 12 },
    resultado: { color: tema.acentoTexto ?? tema.acento, fontSize: 12, marginTop: 4 },
  });

  if (evaluacion.tipo === 'simple') {
    const colapsada = isColapsada(evaluacion.id);
    return (
      <View style={estilos.contenedor}>
        {/* Header: tocar el nombre/peso extiende o contrae; el lápiz (solo visible extendida) edita el nombre */}
        <TouchableOpacity
          onPress={() => onToggleColapso(evaluacion.id)}
          activeOpacity={0.7}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: colapsada ? 0 : 6 }}
        >
          {editandoId === evaluacion.id ? (
            <TextInput
              accessibilityLabel="Nombre de la evaluación"
              autoFocus
              style={{ color: tema.texto, fontSize: 14, fontWeight: '600', flex: 1, padding: 0 }}
              placeholder="Sin nombre" placeholderTextColor={tema.textoSecundario}
              value={evaluacion.nombre} onChangeText={nombre => actualizarSimple({ nombre })} maxLength={20}
              onBlur={() => setEditandoId(null)} onSubmitEditing={() => setEditandoId(null)}
            />
          ) : (
            <Text style={{ color: tema.texto, fontSize: 14, fontWeight: '600', flex: 1 }} numberOfLines={1}>
              {evaluacion.nombre || 'Sin nombre'}
            </Text>
          )}
          {evaluacion.opcional && <EtiquetaOpcional />}
          {!colapsada && editandoId !== evaluacion.id && (
            <TouchableOpacity onPress={() => setEditandoId(evaluacion.id)} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }} accessibilityRole="button" accessibilityLabel="Editar nombre de la evaluación">
              <Text style={{ fontSize: 13 }}>✏️</Text>
            </TouchableOpacity>
          )}
          <Text style={{ color: tema.textoSecundario, fontSize: 12 }}>
            {contribucion !== null ? `${formatearDecimal(contribucion, 2)} / ${evaluacion.pesoEnMateria}` : `${evaluacion.pesoEnMateria}%`}
          </Text>
          <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 12 }}>{colapsada ? '▼' : '▲'}</Text>
          <TouchableOpacity ref={senalarBorrar ? ancla('borrar-evaluacion') : undefined} onPress={onEliminar} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }} accessibilityRole="button" accessibilityLabel={`Borrar ${evaluacion.nombre || 'evaluación'}`}>
            <Text style={{ color: '#F44336' }}>🗑️</Text>
          </TouchableOpacity>
        </TouchableOpacity>

        {!colapsada && (<>
        {/* Fila: Peso% */}
        <View style={estilos.fila}>
          <Text style={estilos.label}>Peso%</Text>
          <NotaInput etiqueta="Peso en %"
            style={[estilos.input, { flex: 0, width: 70 }]}
            value={evaluacion.pesoEnMateria}
            onChange={v => {
              const n = v ?? 0;
              actualizarSimple({ pesoEnMateria: Math.round(Math.min(100, Math.max(0, n)) * 100) / 100 });
            }}
            placeholder="0"
            placeholderTextColor={tema.textoSecundario}
          />
        </View>
        {/* Fila: Tipo de nota */}
        <View style={{ flexDirection: 'row', gap: 6, marginBottom: 6 }}>
          {(['numero', 'porcentaje'] as TipoNota[]).map(t => (
            <TouchableOpacity
              accessibilityRole="button" {...estadoA11y({ selected: evaluacion.tipoNota === t })}
              key={t}
              onPress={() => cambiarTipoNotaSimple(t)}
              style={{
                flex: 1, paddingVertical: 6, borderRadius: 6, alignItems: 'center',
                backgroundColor: evaluacion.tipoNota === t ? (tema.acentoFondo ?? tema.acento) : tema.fondo,
              }}
            >
              <Text style={{ color: evaluacion.tipoNota === t ? tema.sobreAcento : tema.textoSecundario, fontSize: 12, fontWeight: '600' }}>
                {t === 'numero' ? '🔢 Número' : '% Porcentaje'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        {/* Fila: Nota / Máx */}
        <View style={estilos.fila}>
          <Text style={estilos.label}>Nota</Text>
          <NotaInput etiqueta="Nota"
            style={[estilos.input, { flex: 0, width: 70 }]}
            value={evaluacion.nota}
            onChange={nota => actualizarSimple({
              // Punto 65: una nota mayor que el máximo se ajusta sola (15/12 → 12/12)
              nota: ajustarNota(nota, evaluacion.tipoNota === 'porcentaje' ? 100 : evaluacion.notaMaxima),
            })}
            placeholder="—"
            placeholderTextColor={tema.textoSecundario}
          />
          {evaluacion.tipoNota === 'numero' ? (
            <>
              <Text style={estilos.label}>/ Máx</Text>
              <NotaInput etiqueta="Nota máxima"
                style={[estilos.input, { flex: 0, width: 70 }]}
                value={evaluacion.notaMaxima}
                onChange={v => { const c = cambioDeMaximo(v, evaluacion.nota, false); if (c) actualizarSimple(c); }}
                onFin={v => { const c = cambioDeMaximo(v, evaluacion.nota, true); if (c) actualizarSimple(c); return c?.notaMaxima ?? evaluacion.notaMaxima; }}
              />
            </>
          ) : (
            <Text style={estilos.label}>%</Text>
          )}
        </View>
        <FechaHoraPicker
          fecha={evaluacion.fecha}
          hora={evaluacion.hora}
          horaFin={evaluacion.horaFin}
          onActualizar={actualizarSimple}
          sugeridos={horariosSugeridos}
          ocupadosDe={ocupadosDe}
          excluirId={evaluacion.id}
          ocultarCuenta={evaluacion.ocultarCuentaRegresiva}
          diasMarcados={diasConClase}
        />
        <View style={{ marginTop: 6 }}>
          <Text style={estilos.label}>Salón (opcional)</Text>
          <CampoSalon
            style={[estilos.input, { marginTop: 4 }]}
            placeholder="Ej: Aula 3, Lab 201..."
            placeholderTextColor={tema.textoSecundario}
            value={evaluacion.salon ?? ''}
            onChangeText={salon => actualizarSimple({ salon: salon || undefined })}
          />
        </View>
        <OpcionalEditor
          opcional={evaluacion.opcional}
          topeOpcional={evaluacion.topeOpcional}
          onCambiar={actualizarSimple}
        />
        {contribucion !== null && <Text style={estilos.resultado}>{textoAporte}</Text>}
        </>)}
      </View>
    );
  }

  // Grupo
  const grupo = evaluacion as GrupoEvaluacion;
  const grupoColapsado = isColapsada(grupo.id);
  const parcialGrupo = contribucionParcialEvaluacion(grupo);
  const individual = grupo.reparto === 'individual';
  const { asignado, total: totalGrupo, excede } = asignadoGrupo(grupo);
  const faltante = totalGrupo - asignado;

  const cambiarReparto = (reparto: 'equitativo' | 'individual') => {
    if ((grupo.reparto ?? 'equitativo') === reparto) return;
    if (reparto === 'individual') {
      // Las pruebas sin peso heredan el reparto equitativo actual, así la nota no cambia de golpe
      const subs = grupo.subEvaluaciones.map(s =>
        s.peso === undefined ? { ...s, peso: Math.round(pesoSubEvaluacion(grupo, s) * 10000) / 10000 } : s);
      onChange({ ...grupo, reparto, subEvaluaciones: subs });
    } else {
      onChange({ ...grupo, reparto });
    }
  };

  return (
    <View style={[
      estilos.contenedor,
      { borderLeftWidth: 3, borderLeftColor: tema.acentoLineas ?? tema.acento },
      excede && { borderWidth: 1.5, borderColor: '#F44336' },
    ]}>
      {/* Header: tocar el nombre/peso extiende o contrae; el lápiz (solo visible extendido) edita el nombre */}
      <TouchableOpacity
        onPress={() => onToggleColapso(grupo.id)}
        activeOpacity={0.7}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: grupoColapsado ? 0 : 6 }}
      >
        {editandoId === grupo.id ? (
          <TextInput
            accessibilityLabel="Nombre del grupo"
            autoFocus
            style={{ color: tema.texto, fontSize: 14, fontWeight: '600', flex: 1, padding: 0 }}
            placeholder="Nombre del grupo" placeholderTextColor={tema.textoSecundario}
            value={grupo.nombre} onChangeText={nombre => onChange({ ...grupo, nombre })} maxLength={20}
            onBlur={() => setEditandoId(null)} onSubmitEditing={() => setEditandoId(null)}
          />
        ) : (
          <Text style={{ color: tema.texto, fontSize: 14, fontWeight: '600', flex: 1 }} numberOfLines={1}>
            {grupo.nombre || 'Sin nombre'}
          </Text>
        )}
        {grupo.opcional && <EtiquetaOpcional />}
        {!grupoColapsado && editandoId !== grupo.id && (
          <TouchableOpacity onPress={() => setEditandoId(grupo.id)} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }} accessibilityRole="button" accessibilityLabel="Editar nombre del grupo">
            <Text style={{ fontSize: 13 }}>✏️</Text>
          </TouchableOpacity>
        )}
        <Text style={{ color: tema.textoSecundario, fontSize: 12 }}>
          {parcialGrupo !== null ? `${formatearDecimal(parcialGrupo, 2)} / ${fmtNum(grupo.pesoEnMateria)}` : `${fmtNum(grupo.pesoEnMateria)}%`}
        </Text>
        <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 12 }}>{grupoColapsado ? '▼' : '▲'}</Text>
        <TouchableOpacity ref={senalarBorrar ? ancla('borrar-evaluacion') : undefined} onPress={onEliminar} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }} accessibilityRole="button" accessibilityLabel={`Borrar ${grupo.nombre || 'grupo'}`}>
          <Text style={{ color: '#F44336' }}>🗑️</Text>
        </TouchableOpacity>
      </TouchableOpacity>

      {!grupoColapsado && (<>
      <View style={estilos.fila}>
        <Text style={estilos.label}>Peso total del grupo en materia (%)</Text>
        <NotaInput etiqueta="Peso total del grupo en %" style={[estilos.input, { flex: 0, width: 70 }]}
          value={grupo.pesoEnMateria}
          onChange={v => onChange({ ...grupo, pesoEnMateria: Math.round(Math.min(100, Math.max(0, v ?? 0)) * 100) / 100 })} />
      </View>
      {/* Punto 66: reparto del peso entre las pruebas */}
      <View style={{ flexDirection: 'row', gap: 6, marginBottom: 4 }}>
        {([['equitativo', 'Reparto equitativo'], ['individual', 'Individual']] as const).map(([valor, etiqueta]) => {
          const sel = valor === 'individual' ? individual : !individual;
          return (
            <TouchableOpacity
              key={valor}
              onPress={() => cambiarReparto(valor)}
              accessibilityRole="button"
              {...estadoA11y({ selected: sel })}
              style={{ flex: 1, paddingVertical: 6, borderRadius: 6, alignItems: 'center', backgroundColor: sel ? (tema.acentoFondo ?? tema.acento) : tema.fondo }}
            >
              <Text style={{ color: sel ? tema.sobreAcento : tema.textoSecundario, fontSize: 12, fontWeight: '600' }}>{etiqueta}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {!individual && grupo.subEvaluaciones.length > 0 && (
        <Text style={[estilos.label, { marginBottom: 6 }]}>
          {`${fmtComa(grupo.pesoEnMateria)}% · ${grupo.subEvaluaciones.length} × ${fmtComa(pesoSubEvaluacion(grupo))}%`}
        </Text>
      )}
      <OpcionalEditor
        opcional={grupo.opcional}
        topeOpcional={grupo.topeOpcional}
        onCambiar={campos => onChange({ ...grupo, ...campos })}
      />
      <View style={{ height: 8 }} />
      {grupo.subEvaluaciones.map((sub, i) => {
        const subColapsada = isColapsada(sub.id);
        const pesoSub = pesoSubEvaluacion(grupo, sub);
        const aporteSub = contribucionSubEvaluacion(grupo, sub);
        return (
          <View key={sub.id} style={{ backgroundColor: tema.fondo, borderRadius: 8, padding: 8, marginBottom: 4 }}>
            {/* Header: tocar el nombre extiende o contrae; el lápiz (solo visible extendida) edita el nombre */}
            <TouchableOpacity
              onPress={() => onToggleColapso(sub.id)}
              activeOpacity={0.7}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: subColapsada ? 0 : 6 }}
            >
              {editandoId === sub.id ? (
                <TextInput
                  accessibilityLabel={`Nombre de la prueba ${i + 1}`}
                  autoFocus
                  style={{ color: tema.texto, fontSize: 13, fontWeight: '600', flex: 1, padding: 0 }}
                  placeholder={`Prueba ${i + 1}`} placeholderTextColor={tema.textoSecundario}
                  value={sub.nombre} onChangeText={nombre => actualizarSub(i, { nombre })} maxLength={20}
                  onBlur={() => setEditandoId(null)} onSubmitEditing={() => setEditandoId(null)}
                />
              ) : (
                <Text style={{ color: tema.texto, fontSize: 13, fontWeight: '600', flex: 1 }} numberOfLines={1}>
                  {`${sub.nombre || `Prueba ${i + 1}`} · ${fmtComa(pesoSub)}%`}
                </Text>
              )}
              {!subColapsada && editandoId !== sub.id && (
                <TouchableOpacity onPress={() => setEditandoId(sub.id)} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }} accessibilityRole="button" accessibilityLabel="Editar nombre de la prueba">
                  <Text style={{ fontSize: 12 }}>✏️</Text>
                </TouchableOpacity>
              )}
              <Text style={{ color: tema.textoSecundario, fontSize: 11 }}>
                {aporteSub !== null ? `${formatearDecimal(aporteSub, 2)} / ${fmtNum(pesoSub)}` : ''}
              </Text>
              <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 11 }}>{subColapsada ? '▼' : '▲'}</Text>
              <TouchableOpacity onPress={() => onEliminarPrueba(sub.id)} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }} accessibilityRole="button" accessibilityLabel={`Borrar ${sub.nombre || `Prueba ${i + 1}`}`}>
                <Text style={{ color: '#F44336', fontSize: 13 }}>✕</Text>
              </TouchableOpacity>
            </TouchableOpacity>

            {!subColapsada && (<>
            {individual && (
              <View style={estilos.fila}>
                <Text style={estilos.label}>Peso</Text>
                <NotaInput etiqueta="Peso en %"
                  style={[estilos.input, { flex: 0, width: 70 }]}
                  value={sub.peso ?? 0}
                  onChange={v => actualizarSub(i, { peso: Math.max(0, v ?? 0) })}
                  placeholder="0"
                  placeholderTextColor={tema.textoSecundario}
                />
                <Text style={estilos.label}>%</Text>
              </View>
            )}
            {/* Fila: Tipo de nota */}
            <View style={{ flexDirection: 'row', gap: 6, marginBottom: 6 }}>
              {(['numero', 'porcentaje'] as TipoNota[]).map(t => (
                <TouchableOpacity
                  accessibilityRole="button" {...estadoA11y({ selected: sub.tipoNota === t })}
                  key={t}
                  onPress={() => cambiarTipoNotaSub(i, t)}
                  style={{
                    flex: 1, paddingVertical: 6, borderRadius: 6, alignItems: 'center',
                    backgroundColor: sub.tipoNota === t ? (tema.acentoFondo ?? tema.acento) : tema.tarjeta,
                  }}
                >
                  <Text style={{ color: sub.tipoNota === t ? tema.sobreAcento : tema.textoSecundario, fontSize: 11, fontWeight: '600' }}>
                    {t === 'numero' ? '🔢 Número' : '% Porcentaje'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={estilos.fila}>
              <Text style={estilos.label}>Nota</Text>
              <NotaInput etiqueta="Nota"
                style={[estilos.input, { flex: 0, width: 70 }]}
                value={sub.nota}
                onChange={nota => actualizarSub(i, {
                  nota: ajustarNota(nota, sub.tipoNota === 'porcentaje' ? 100 : sub.notaMaxima),
                })}
                placeholder="—"
                placeholderTextColor={tema.textoSecundario}
              />
              {sub.tipoNota === 'numero' ? (
                <>
                  <Text style={estilos.label}>/ Máx</Text>
                  <NotaInput etiqueta="Nota máxima"
                    style={[estilos.input, { flex: 0, width: 70 }]}
                    value={sub.notaMaxima}
                    onChange={v => { const c = cambioDeMaximo(v, sub.nota, false); if (c) actualizarSub(i, c); }}
                    onFin={v => { const c = cambioDeMaximo(v, sub.nota, true); if (c) actualizarSub(i, c); return c?.notaMaxima ?? sub.notaMaxima; }}
                  />
                </>
              ) : (
                <Text style={estilos.label}>%</Text>
              )}
            </View>
            <FechaHoraPicker
              fecha={sub.fecha}
              hora={sub.hora}
              horaFin={sub.horaFin}
              onActualizar={p => actualizarSub(i, p)}
              sugeridos={horariosSugeridos}
              ocupadosDe={ocupadosDe}
              excluirId={sub.id}
              ocultarCuenta={sub.ocultarCuentaRegresiva}
              diasMarcados={diasConClase}
            />
            <View style={{ marginTop: 6 }}>
              <Text style={estilos.label}>Salón (opcional)</Text>
              <CampoSalon
                style={[estilos.input, { marginTop: 4 }]}
                placeholder="Ej: Aula 3, Lab 201..."
                placeholderTextColor={tema.textoSecundario}
                value={sub.salon ?? ''}
                onChangeText={salon => actualizarSub(i, { salon: salon || undefined })}
              />
            </View>
            </>)}
          </View>
        );
      })}
      {individual && (
        <Text style={{ fontSize: 12, marginTop: 2, color: excede ? '#F44336' : faltante > 0.01 ? naranjaAviso(tema.tarjeta) : tema.textoSecundario }}>
          {`Asignado ${fmtComa(asignado)}% de ${fmtComa(totalGrupo)}%`}
          {excede ? ' · Te pasaste del % del grupo' : faltante > 0.01 ? ` · Faltan ${fmtComa(faltante)}% por asignar` : ''}
        </Text>
      )}
      <TouchableOpacity onPress={agregarSub} style={{ padding: 6 }}>
        <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 13 }}>+ Añadir prueba al grupo</Text>
      </TouchableOpacity>
      {contribucion !== null && <Text style={estilos.resultado}>{textoAporte}</Text>}
      </>)}
    </View>
  );
}