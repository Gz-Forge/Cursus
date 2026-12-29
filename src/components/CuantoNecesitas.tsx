import React, { useMemo, useState } from 'react';
import { legibleSobre, naranjaAviso } from '../theme/contraste';
import { View, Text, TouchableOpacity } from 'react-native';
import { ancla } from '../tutorial/anclas';
import { useTutorial } from '../tutorial/estadoTutorial';
import { Evaluacion } from '../types';
import { sinExamen } from '../utils/plazoExamen';
import { useStore } from '../store/useStore';
import { useTema } from '../theme/ThemeContext';
import { useEstadoEstilo } from '../hooks/useEstadoEstilo';
import { fmtNum } from '../utils/ayudas';
import { notaCorta } from '../utils/numerosNotas';
import { unirConY } from '../utils/texto';
import {
  construirItems, resumirItems, estadosObjetivo, umbralDe, analizarUmbral, analizarProxima,
  enEscala, porcentajeNecesario, EstadoObjetivo, ItemNota, UmbralesNecesito,
} from '../utils/cuantoNecesito';
import { SimuladorNotas } from './SimuladorNotas';
import { estadoA11y } from '../utils/estadoA11y';
import { esIsoValida, fechaCorta } from '../utils/calendario';

const VERDE = '#4CAF50';
const ROJO = '#F44336';

interface Props {
  evaluaciones: Evaluacion[];
  esNotaExamen?: boolean;
  oportunidadesExamen: number;
  fechaInicioPlazo?: string;
}


export function CuantoNecesitas({ evaluaciones, esNotaExamen, oportunidadesExamen, fechaInicioPlazo }: Props) {
  const tema = useTema();
  const NARANJA = naranjaAviso(tema.superficie);
  const config = useStore(s => s.config);
  const actualizarConfig = useStore(s => s.actualizarConfig);
  const { getColor, getLabelSingular } = useEstadoEstilo();
  /** Los colores de estado (amarillo, naranja…) como texto no se leen sobre una tarjeta clara. */
  const deTexto = (c: string) => legibleSobre(c, tema.tarjeta, 4.5);

  const vista = config.cuantoNecesitasVista ?? 'escalera';
  const [abierto, setAbierto] = useState<EstadoObjetivo | null | undefined>(undefined);
  const [objProxima, setObjProxima] = useState<EstadoObjetivo | null>(null);
  const [simulando, setSimulando] = useState(false);
  // El tutorial señala lo de adentro: ahí empieza desplegada, sin cambiar lo que el usuario dejó elegido.
  const enTutorial = useTutorial(s => s.lugar !== null);
  const [abiertaTutorial, setAbiertaTutorial] = useState(true);
  const desplegada = enTutorial ? abiertaTutorial : config.cuantoNecesitasAbierto === true;
  const alternar = () => (enTutorial ? setAbiertaTutorial(!desplegada) : actualizarConfig({ cuantoNecesitasAbierto: !desplegada }));

  const umbrales: UmbralesNecesito = {
    umbralPorExamen: config.umbralPorExamen,
    umbralAprobacion: config.umbralAprobacion,
    umbralExoneracion: config.umbralExoneracion,
    usarEstadoAprobado: config.usarEstadoAprobado,
    sinExamen: (['aprobado', 'reprobado'] as const).filter(e => sinExamen(e, { oportunidadesExamen, fechaInicioPlazo }, config)),
  };

  const { hayOpcionales, obtenido, pendientes, pesoPendiente } = useMemo(() => {
    const c = construirItems(evaluaciones);
    return { hayOpcionales: c.hayOpcionales, ...resumirItems(c.items) };
  }, [evaluaciones]);

  if (config.mostrarCuantoNecesitas === false || esNotaExamen) return null;
  if (!pendientes.some(p => p.peso > 0)) return null;

  const estados = estadosObjetivo(umbrales);
  const analisis = estados.map(e => ({ estado: e, a: analizarUmbral(obtenido, pesoPendiente, umbralDe(e, umbrales)) }));
  const enNota = (pct: number) => notaCorta(pct, config.notaMaxima, estados.map(e => umbralDe(e, umbrales)));
  const primeroPosible = analisis.find(x => x.a.tipo === 'posible')?.estado ?? null;

  const filaAbierta: EstadoObjetivo | null =
    abierto === undefined || (abierto !== null && !estados.includes(abierto)) ? primeroPosible : abierto;
  const objetivoProxima: EstadoObjetivo =
    objProxima && estados.includes(objProxima) ? objProxima : (primeroPosible ?? estados[0]);

  const colorAcento = tema.acentoLineas ?? tema.acento;
  const acentoTexto = tema.acentoTexto ?? tema.acento;
  // Nombre del estado tal como lo tiene el usuario, entre comillas: "ya no llegás a «Exonerada»".
  const nombreEstado = (e: EstadoObjetivo) => `"${getLabelSingular(e)}"`;

  const escalera = () => (
    <View>
      {analisis.map(({ estado, a }) => {
        let valor: string, ancho: number, color: string, texto: string;
        if (a.tipo === 'asegurado') { valor = '✓'; ancho = 100; color = VERDE; texto = 'Asegurado'; }
        else if (a.tipo === 'imposible') {
          valor = '✕'; ancho = 100; color = ROJO;
          texto = `No se llega · máx. ${enNota(a.maximo)}`;
        } else {
          valor = `${porcentajeNecesario(a.necesario)}%`; ancho = a.necesario * 100;
          color = a.dificultad === 'exigente' ? NARANJA : VERDE;
          texto = a.dificultad === 'exigente' ? 'Exigente' : 'Accesible';
        }
        const expandible = a.tipo === 'posible';
        const abre = expandible && filaAbierta === estado;
        return (
          <View key={estado}>
            <TouchableOpacity
              activeOpacity={expandible ? 0.6 : 1}
              disabled={!expandible}
              accessibilityRole="button"
              {...estadoA11y({ expanded: abre })}
              onPress={() => setAbierto(filaAbierta === estado ? null : estado)}
              style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 7 }}
            >
              <Text style={{ width: 96, color: deTexto(getColor(estado)), fontSize: 13, fontWeight: '700' }} numberOfLines={1}>{getLabelSingular(estado)}</Text>
              <View style={{ flex: 1, marginHorizontal: 8 }}>
                <View style={{ height: 6, borderRadius: 3, backgroundColor: tema.borde, overflow: 'hidden' }}>
                  <View style={{ width: `${Math.max(0, Math.min(100, ancho))}%`, height: '100%', backgroundColor: color }} />
                </View>
                <Text style={{ color: tema.textoSecundario, fontSize: 11, marginTop: 3 }}>{texto}</Text>
              </View>
              <Text style={{ minWidth: 52, textAlign: 'right', color: deTexto(color), fontSize: 15, fontWeight: '700' }}>
                {valor}{expandible ? (abre ? ' ▴' : ' ▾') : ''}
              </Text>
            </TouchableOpacity>
            {abre && (
              <View style={{ backgroundColor: tema.superficie, borderRadius: 8, padding: 10, marginBottom: 6 }}>
                <Text style={{ color: tema.texto, fontSize: 12 }}>
                  Sacando el <Text style={{ fontWeight: '700' }}>{porcentajeNecesario(a.necesario)}%</Text> de cada evaluación que falta:
                </Text>
                {pendientes.map((p: ItemNota) => (
                  <Text key={p.id} style={{ color: tema.texto, fontSize: 12, marginTop: 3 }}>
                    {`· ${p.nombre}: `}<Text style={{ fontWeight: '700' }}>{enEscala(a.necesario, p)}</Text>
                  </Text>
                ))}
              </View>
            )}
          </View>
        );
      })}
      <Text style={{ color: tema.textoSecundario, fontSize: 11, marginTop: 4 }}>El % es la parte de cada evaluación que tenés que sacar.</Text>
    </View>
  );

  const proxima = () => {
    const U = umbralDe(objetivoProxima, umbrales);
    const base = analizarUmbral(obtenido, pesoPendiente, U);
    const p = analizarProxima(pendientes, obtenido, U);
    if (!p) return null;
    const fecha = esIsoValida(p.proxima.fecha) ? fechaCorta(p.proxima.fecha) : '';
    return (
      <View>
        <Text style={{ color: tema.textoSecundario, fontSize: 12 }}>
          Próxima: <Text style={{ color: tema.texto, fontWeight: '700' }}>{p.proxima.nombre}</Text>{fecha ? ` · ${fecha}` : ''}
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 8 }}>
          {estados.map(e => {
            const on = e === objetivoProxima;
            return (
              <TouchableOpacity
                key={e}
                accessibilityRole="button"
                {...estadoA11y({ selected: on })}
                onPress={() => setObjProxima(e)}
                style={{
                  paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14, borderWidth: 1,
                  borderColor: on ? getColor(e) : tema.borde, backgroundColor: on ? getColor(e) + '22' : 'transparent',
                }}
              >
                <Text style={{ color: on ? deTexto(getColor(e)) : tema.textoSecundario, fontSize: 12, fontWeight: '600' }}>{getLabelSingular(e)}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        {base.tipo === 'asegurado' && (
          <Caja color={VERDE} texto="Ya lo tenés asegurado, aunque saques 0 en lo que falta." tema={tema} />
        )}
        {base.tipo === 'imposible' && (
          <Caja color={ROJO} texto={`No llegás: aunque saques el máximo en todo lo que falta, terminás con ${enNota(base.maximo)}.`} tema={tema} />
        )}
        {base.tipo === 'posible' && (
          <>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={{ color: tema.texto, fontSize: 13 }}>Apuntá a</Text>
              <Text style={{ color: deTexto(getColor(objetivoProxima)), fontSize: 22, fontWeight: '700' }}>{enEscala(p.necesario, p.proxima)}</Text>
            </View>
            {p.resto.length > 0 && (
              <Text style={{ color: tema.textoSecundario, fontSize: 12, marginTop: 2 }}>
                {`si en ${unirConY(p.resto.map(r => `${r.nombre} (${enEscala(p.necesario, r)})`))} te va igual.`}
              </Text>
            )}
            {p.hayMinimo && (
              <Caja
                color={ROJO}
                tema={tema}
                texto={`Si en ${p.proxima.nombre} sacás menos de ${enEscala(p.minimo, p.proxima)}, ya no llegás a ${nombreEstado(objetivoProxima)} aunque saques el máximo en ${unirConY(p.resto.map(r => r.nombre))}.`}
              />
            )}
            {p.resto.length > 0 && !p.hayMinimo && (
              <Caja color={NARANJA} tema={tema} texto={`Aunque te vaya mal en ${p.proxima.nombre}, todavía podés llegar a ${nombreEstado(objetivoProxima)} con lo que falta.`} />
            )}
          </>
        )}
      </View>
    );
  };

  return (
    <View style={{ backgroundColor: tema.tarjeta, borderRadius: 12, padding: 12, marginBottom: 12 }}>
      <TouchableOpacity
        accessibilityRole="button"
        {...estadoA11y({ expanded: desplegada })}
        onPress={alternar}
        style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, margin: -12, padding: 12 }}
      >
        <Text style={{ color: tema.texto, fontSize: 15, fontWeight: '700', flexShrink: 1 }}>Cuánto necesitás</Text>
        <Text style={{ color: tema.textoSecundario, fontSize: 12 }}>{`Llevás ${enNota(obtenido)} / ${fmtNum(config.notaMaxima)}`}  <Text style={{ color: acentoTexto, fontSize: 16 }}>{desplegada ? '▴' : '▾'}</Text></Text>
      </TouchableOpacity>

      {desplegada && (<>
      <View style={{ flexDirection: 'row', backgroundColor: tema.superficie, borderRadius: 8, padding: 2, marginTop: 10, marginBottom: 10 }}>
        {([['escalera', 'Panorama'], ['proxima', 'Próxima prueba']] as const).map(([v, label]) => {
          const on = vista === v;
          return (
            <TouchableOpacity
              key={v}
              accessibilityRole="button"
              {...estadoA11y({ selected: on })}
              onPress={() => actualizarConfig({ cuantoNecesitasVista: v })}
              style={{ flex: 1, paddingVertical: 6, borderRadius: 6, alignItems: 'center', backgroundColor: on ? (tema.acentoFondo ?? tema.acento) : 'transparent' }}
            >
              <Text style={{ color: on ? tema.sobreAcento : tema.textoSecundario, fontSize: 12, fontWeight: '600' }}>{label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {vista === 'escalera' ? escalera() : proxima()}

      {hayOpcionales && (
        <Text style={{ color: tema.textoSecundario, fontSize: 11, marginTop: 8 }}>Sin contar las evaluaciones opcionales.</Text>
      )}

      <TouchableOpacity
        ref={ancla('simular')}
        accessibilityRole="button"
        onPress={() => setSimulando(true)}
        style={{ marginTop: 12, borderWidth: 1, borderColor: colorAcento, borderRadius: 8, paddingVertical: 9, alignItems: 'center' }}
      >
        <Text style={{ color: acentoTexto, fontSize: 13, fontWeight: '600' }}>Simular notas</Text>
      </TouchableOpacity>
      </>)}

      <SimuladorNotas
        visible={simulando}
        onCerrar={() => setSimulando(false)}
        pendientes={pendientes}
        obtenido={obtenido}
        umbrales={umbrales}
      />
    </View>
  );
}

function Caja({ color, texto, tema }: { color: string; texto: string; tema: { texto: string } }) {
  return (
    <View style={{ marginTop: 8, borderLeftWidth: 4, borderLeftColor: color, backgroundColor: color + '22', borderRadius: 6, padding: 10 }}>
      <Text style={{ color: tema.texto, fontSize: 13 }}>{texto}</Text>
    </View>
  );
}
