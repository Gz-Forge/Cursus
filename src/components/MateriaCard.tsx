import React, { useState, useRef, useEffect } from 'react';
import { legibleSobre, naranjaAviso, textoSobre } from '../theme/contraste';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { ancla } from '../tutorial/anclas';
import { useTutorial } from '../tutorial/estadoTutorial';
import { Materia, Config, EstadoMateria } from '../types';
import { useTema } from '../theme/ThemeContext';
import { useEstadoEstilo } from '../hooks/useEstadoEstilo';
import { obtenerNotaFinal, calcularEstadoFinal, creditosAcumulados } from '../utils/calculos';
import { partirCoincidencia } from '../utils/busqueda';
import { hexOpacity } from '../utils/useFondoPantalla';
import { creditosPorTipo, evaluarMinimos, textoFaltan, textoTipos } from '../utils/minimosTipo';
import { fmtNum } from '../utils/ayudas';
import { notaEnTexto } from '../utils/numerosNotas';
import { cumpleALaVez, esALaVez, grupoCumplido, leerGrupos, loQueFalta, previaCumplida, textoGrupo } from '../utils/previas';
import { estadoA11y } from '../utils/estadoA11y';
import { creditosTxt } from '../utils/cantidad';


function badgeCreditos(materia: Materia, config: Config): string {
  const badge = config.tarjetaCreditosBadge ?? 'da';
  const orden = config.tarjetaBadgeOrden ?? 'da_primero';
  const da = `${fmtNum(materia.creditosQueDA)}cr`;
  const nec = `${fmtNum(materia.creditosNecesarios)}cr`;
  if (badge === 'da') return da;
  if (badge === 'necesita') return nec;
  return orden === 'da_primero' ? `${da} | ${nec}` : `${nec} | ${da}`;
}

function notaDisplayTarjeta(notaPct: number | null, config: Config): string {
  if (notaPct === null) return '—';
  const tipo = config.tarjetaNota ?? config.mostrarNotaComo ?? 'numero';
  return notaEnTexto(notaPct, tipo, config);
}

/** Un requisito de la tarjeta: una previa, o un grupo "A o B" del que alcanza con una. */
interface RequisitoTarjeta { num: string; falta?: string; nombre: string; numeroNombre: string; ok: boolean }

function previasParaMostrar(previas: RequisitoTarjeta[], config: Config): RequisitoTarjeta[] {
  const modo = config.tarjetaPrevias ?? 'todas';
  if (modo === 'faltantes') return previas.filter(p => !p.ok);
  return previas;
}

interface Props {
  materia: Materia;
  todasLasMaterias: Materia[];
  config: Config;
  onEditar: () => void;
  /** Abre la cadena de previas de esta materia en el Mapa. */
  onVerCadena?: () => void;
  onToggleCursando?: (v: boolean) => void;
  mostrarToggleCursando?: boolean;
  /** Se dibuja ya expandida (vista previa de los ajustes de la tarjeta). */
  abiertaAlInicio?: boolean;
  /** Marcar/fijar la materia: toque largo en celular, clic derecho en web y escritorio. */
  onMarcar?: () => void;
  pinned?: boolean;
  /** Texto buscado: se resalta en el nombre de la materia. */
  resaltar?: string;
}

export function MateriaCard({ materia, todasLasMaterias, config, onEditar, onVerCadena, onToggleCursando, mostrarToggleCursando, abiertaAlInicio = false, onMarcar, pinned, resaltar }: Props) {
  const [expandida, setExpandida] = useState(abiertaAlInicio);
  const esWeb = Platform.OS === 'web';
  const envolturaRef = useRef<View>(null);
  // Lección "Crear una materia": la recién creada es la única que no es de la carrera de ejemplo.
  const enTutorial = useTutorial(s => s.lugar !== null) && !materia.id.startsWith('tut-');
  const onMarcarRef = useRef(onMarcar);
  onMarcarRef.current = onMarcar;
  const marcable = !!onMarcar;
  // Web/escritorio: clic derecho (contextmenu) sobre el nodo DOM, sin menú del navegador.
  useEffect(() => {
    if (!esWeb || !marcable) return;
    const nodo = envolturaRef.current as unknown as HTMLElement | null;
    if (!nodo || typeof nodo.addEventListener !== 'function') return;
    const alClicDerecho = (e: Event) => {
      e.preventDefault();
      onMarcarRef.current?.();
    };
    nodo.addEventListener('contextmenu', alClicDerecho);
    return () => nodo.removeEventListener('contextmenu', alClicDerecho);
  }, [esWeb, marcable]);
  const tema = useTema();
  const { getColor, getIcono, getLabel, getLabelSingular } = useEstadoEstilo();

  const notaPct = obtenerNotaFinal(materia, config);
  const estado = calcularEstadoFinal(materia, config);
  const icono = getIcono(estado);
  const color = getColor(estado);

  const previaDe = (num: number): RequisitoTarjeta => {
    const m = todasLasMaterias.find(x => x.numero === num);
    const aLaVez = esALaVez(materia, num);
    const est = m && calcularEstadoFinal(m, config);
    const ok = !!est && (previaCumplida(est, config.aprobadoHabilitaPrevias) || (aLaVez && cumpleALaVez(est)));
    const nombre = (m?.nombre ?? `Materia ${num}`) + (aLaVez ? ' (a la vez)' : '');
    return { num: String(num), nombre, numeroNombre: `${num} · ${nombre}`, ok };
  };
  const previasObj = [
    ...materia.previasNecesarias.map(previaDe),
    ...leerGrupos(materia.previasOpciones).map(g => {
      const l = { juntas: g.juntas.map(previaDe), sueltas: g.sueltas.map(previaDe) };
      return {
        num: textoGrupo(l, p => p.num), falta: textoGrupo(loQueFalta(l, p => p.ok), p => p.num), nombre: textoGrupo(l, p => p.nombre),
        numeroNombre: textoGrupo(l, p => p.numeroNombre), ok: grupoCumplido(l, p => p.ok),
      };
    }),
  ];

  const previasPendientes = previasObj.filter(p => !p.ok);
  const previasAMostrar = previasParaMostrar(previasObj, config);

  const creditosAcum = creditosAcumulados(todasLasMaterias, config);
  const creditosFaltantes = materia.creditosNecesarios > 0
    ? Math.max(0, materia.creditosNecesarios - creditosAcum)
    : 0;
  const sinEmpezar = estado !== 'cursando' && estado !== 'aprobado' && estado !== 'exonerado';
  const mostrarAvisoCreditos = creditosFaltantes > 0 && sinEmpezar;
  const minimos = materia.creditosPorTipo
    ? evaluarMinimos(materia.creditosPorTipo, creditosPorTipo(todasLasMaterias, m => calcularEstadoFinal(m, config)))
    : [];
  const minimosPendientes = sinEmpezar ? minimos.filter(m => m.faltan > 0) : [];

  const s = StyleSheet.create({
    tarjeta: {
      backgroundColor: tema.tarjeta,
      borderRadius: 10,
      padding: 12,
      marginVertical: 4,
      borderLeftWidth: 4,
      borderLeftColor: color,
      ...(pinned ? { borderWidth: 2, borderColor: tema.acentoLineas ?? tema.acento } : {}),
    },
    fila: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    nombre: { color: tema.texto, fontSize: 15, fontWeight: '600', flex: 1 },
    badge: { color: tema.textoSecundario, fontSize: 13 },
    detalle: { marginTop: 10, borderTopWidth: 1, borderTopColor: tema.borde, paddingTop: 8 },
    label: { color: tema.textoSecundario, fontSize: 13 },
    valor: { color: tema.texto, fontSize: 13 },
    advertencia: { color: naranjaAviso(tema.tarjeta), fontSize: 12, marginTop: 4 },
    botonEditar: {
      marginTop: 8, backgroundColor: tema.acentoFondo ?? tema.acento,
      padding: 8, borderRadius: 6, alignSelf: 'flex-end',
    },
  });

  const dosLineas = config.tarjetaDiseno === 'dos_lineas';

  const titulo = partirCoincidencia(`${materia.numero} · ${materia.nombre}`, resaltar ?? '').map((p, i) => (
    p.coincide
      ? <Text key={i} style={{ backgroundColor: (tema.acentoFondo ?? tema.acento) + hexOpacity(35), color: tema.texto, fontWeight: '800' }}>{p.texto}</Text>
      : <Text key={i}>{p.texto}</Text>
  ));

  // Línea 2 del diseño "dos líneas": partes separadas por " · "
  const partesLinea2: React.ReactNode[] = [];
  if (dosLineas) {
    partesLinea2.push(
      <Text key="estado">{icono} <Text style={{ color }}>{getLabelSingular(estado)}</Text></Text>,
    );
    if ((config.tarjetaMostrarNota ?? true) && notaPct !== null) {
      partesLinea2.push(<Text key="nota">{notaDisplayTarjeta(notaPct, config)}</Text>);
    }
    partesLinea2.push(<Text key="cred">{badgeCreditos(materia, config)}</Text>);
    let clave: string | null = null;
    if (estado === 'reprobado') {
      clave = `${materia.oportunidadesExamen} ${materia.oportunidadesExamen === 1 ? 'oportunidad' : 'oportunidades'}`;
    } else if (estado === 'aprobado') {
      clave = `${materia.oportunidadesExamen} oport. de examen`;
    } else if (estado === 'cursando') {
      if (notaPct !== null) clave = `${notaEnTexto(notaPct, 'porcentaje', config)} acumulado`;
    } else if (estado === 'por_cursar') {
      if (previasPendientes.length > 0) {
        clave = previasPendientes.length === 1 ? 'falta 1 previa' : `faltan ${previasPendientes.length} previas`;
      }
    }
    if (clave) partesLinea2.push(<Text key="clave">{clave}</Text>);
    if ((config.tarjetaTipoFormacion ?? true) && materia.tipoFormacion) {
      partesLinea2.push(<Text key="tipo">{materia.tipoFormacion}</Text>);
    }
  }

  return (
    <View ref={n => { envolturaRef.current = n; if (enTutorial) ancla('tarjeta-nueva')(n); }} collapsable={false}>
    <TouchableOpacity style={s.tarjeta} onPress={() => setExpandida(!expandida)} onLongPress={esWeb ? undefined : onMarcar} activeOpacity={0.75}>
      {dosLineas ? (
        <View>
          <Text style={[s.nombre, { fontWeight: '700', flex: undefined }]}>{titulo}</Text>
          <Text style={{ color: tema.textoSecundario, fontSize: 12, marginTop: 3 }} numberOfLines={1}>
            {partesLinea2.map((parte, i) => (
              <React.Fragment key={i}>{i > 0 ? ' · ' : ''}{parte}</React.Fragment>
            ))}
          </Text>
        </View>
      ) : (
        <View style={s.fila}>
          <Text style={s.nombre}>{titulo}</Text>
          <Text style={s.badge}>{icono} {badgeCreditos(materia, config)}</Text>
        </View>
      )}

        {(config.tarjetaAvisoPrevias ?? true) && previasPendientes.length > 0 && (
          <Text style={s.advertencia}>⚠️ Faltan previas N°: {previasPendientes.map(p => p.falta ?? p.num).join(previasPendientes.some(p => (p.falta ?? p.num).includes(',')) ? '; ' : ', ')}</Text>
        )}

        {(config.tarjetaAvisoCreditos ?? true) && mostrarAvisoCreditos && (
          <Text style={s.advertencia}>⚠️ {fmtNum(creditosFaltantes) === '1' ? 'Falta' : 'Faltan'} {creditosTxt(creditosFaltantes)} para cursarla</Text>
        )}

        {(config.tarjetaAvisoCreditos ?? true) && minimosPendientes.map((m, i) => (
          <Text key={i} style={s.advertencia}>⚠️ {textoFaltan(m, 2)}</Text>
        ))}

      {expandida && (
        <TouchableOpacity activeOpacity={1} onPress={() => {}}>
        <View style={s.detalle}>
          {/* Si el aviso ya está arriba, no se repite. */}
          {(config.tarjetaAvisoCreditosExtendida ?? true) && !(config.tarjetaAvisoCreditos ?? true) && mostrarAvisoCreditos && (
            <Text style={[s.advertencia, { marginBottom: 6 }]}>⚠️ {fmtNum(creditosFaltantes) === '1' ? 'Falta' : 'Faltan'} {creditosTxt(creditosFaltantes)} para cursarla</Text>
          )}

          {(config.tarjetaMostrarNota ?? true) && (
            <Text style={s.label}>Nota: <Text style={s.valor}>{notaDisplayTarjeta(notaPct, config)}</Text></Text>
          )}

          {(estado === 'aprobado' || estado === 'reprobado') && (
            <Text style={s.label}>Oport. examen: <Text style={s.valor}>{materia.oportunidadesExamen}</Text></Text>
          )}

          {(config.tarjetaTipoFormacion ?? true) && materia.tipoFormacion && (
            <Text style={[s.label, { marginTop: 4 }]}>
              Tipo: <Text style={s.valor}>{materia.tipoFormacion}</Text>
            </Text>
          )}

          {(() => {
            const modo = config.tarjetaCreditosExtendida ?? 'ambos';
            return (
              <View style={{ flexDirection: 'row', gap: 16, marginTop: 4 }}>
                {(modo === 'da' || modo === 'ambos') && (
                  <Text style={s.label}>Créditos que da: <Text style={s.valor}>{fmtNum(materia.creditosQueDA)}</Text></Text>
                )}
                {(modo === 'necesita' || modo === 'ambos') && materia.creditosNecesarios > 0 && (
                  <Text style={s.label}>Necesita: <Text style={s.valor}>{fmtNum(materia.creditosNecesarios)}</Text></Text>
                )}
              </View>
            );
          })()}

          {(config.tarjetaCreditosExtendida ?? 'ambos') !== 'da' && minimos.length > 0 && (
            <>
              <Text style={[s.label, { marginTop: 6 }]}>Créditos por tipo de formación:</Text>
              {minimos.map((m, i) => (
                <Text key={i} style={s.valor}>
                  {m.faltan === 0 ? '✅' : '❌'} {fmtNum(m.creditos)} de {textoTipos(m.tipos)} (tenés {fmtNum(m.tenes)})
                </Text>
              ))}
            </>
          )}

          {(config.tarjetaPrevias ?? 'todas') !== 'ninguna' && previasAMostrar.length > 0 && (
            <>
              <Text style={[s.label, { marginTop: 6 }]}>Previas:</Text>
              {previasAMostrar.map(p => (
                <Text key={p.num} style={s.valor}>
                  {p.ok ? '✅' : '❌'} {(config.tarjetaPreviasFormato ?? 'numero_nombre') === 'numero_nombre'
                    ? p.numeroNombre
                    : p.nombre}
                </Text>
              ))}
            </>
          )}

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap', marginTop: 8, columnGap: 8 }}>
            {(mostrarToggleCursando ?? true) && onToggleCursando && (() => {
              const activo = materia.cursando ?? false;
              const colorCursando = getColor('cursando');
              return (
                <TouchableOpacity
                  ref={enTutorial ? ancla('cursando') : undefined}
                  onPress={() => onToggleCursando(!activo)}
                  accessibilityRole="switch"
                  {...estadoA11y({ checked: activo })}
                  accessibilityLabel={getLabel('cursando')}
                  style={{
                    marginTop: 8, marginRight: 'auto', flexShrink: 1,
                    flexDirection: 'row', alignItems: 'center', gap: 6,
                    paddingHorizontal: 9, paddingVertical: 7, borderRadius: 16,
                    borderWidth: 1, borderColor: colorCursando,
                    backgroundColor: activo ? colorCursando : 'transparent',
                  }}
                >
                  <View style={{
                    width: 10, height: 10, borderRadius: 5,
                    backgroundColor: activo ? textoSobre(colorCursando) : colorCursando,
                  }} />
                  <Text style={{ color: activo ? textoSobre(colorCursando) : legibleSobre(colorCursando, tema.tarjeta, 4.5), fontSize: 13, fontWeight: '600', flexShrink: 1 }} numberOfLines={1}>
                    {activo ? `${getLabel('cursando')} ✓` : getLabel('cursando')}
                  </Text>
                </TouchableOpacity>
              );
            })()}
            {onVerCadena && (
              <TouchableOpacity
                onPress={onVerCadena}
                accessibilityRole="button"
                style={{ marginTop: 8, padding: 7, borderRadius: 6, borderWidth: 1, borderColor: tema.acentoLineas ?? tema.acento, alignSelf: 'flex-end' }}
              >
                <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 13 }}>Ver cadena</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={s.botonEditar} onPress={onEditar}>
              <Text style={{ color: tema.sobreAcento, fontSize: 13 }}>✏️ Editar</Text>
            </TouchableOpacity>
          </View>
        </View>
        </TouchableOpacity>
      )}
    </TouchableOpacity>
    </View>
  );
}
