import React, { useEffect, useState } from 'react';
import { legibleSobre, naranjaAviso } from '../theme/contraste';
import { Platform, View, Text, TouchableOpacity, ScrollView } from 'react-native';
import { ancla, avisarTutorial } from '../tutorial/anclas';
import { Modal } from './ModalApp';
import Slider from '@react-native-community/slider';
import { useTema } from '../theme/ThemeContext';
import { useStore } from '../store/useStore';
import { useEstadoEstilo } from '../hooks/useEstadoEstilo';
import { fmtNum } from '../utils/ayudas';
import { sinRuido } from '../utils/decimal';
import { notaCorta } from '../utils/numerosNotas';
import { unirConY } from '../utils/texto';
import {
  ItemNota, UmbralesNecesito, estadosObjetivo, umbralDe, estadoDePorcentaje, pasoDe,
  completarLoJusto, totalSimulado, FilaSimulada, EstadoObjetivo,
} from '../utils/cuantoNecesito';

const AZUL = '#2196F3';
const AZUL_SUAVE = 'rgba(33,150,243,0.4)';

interface Props {
  visible: boolean;
  onCerrar: () => void;
  pendientes: ItemNota[];
  obtenido: number;
  umbrales: UmbralesNecesito;
}

interface Fila { valor: number; fijo: boolean }
type Aviso = { tipo: 'noSeLlega' | 'sinLibres' | 'yaLlega'; texto: string } | null;

const valorTexto = (item: ItemNota, v: number) =>
  item.tipoNota === 'porcentaje' ? `${Math.round(v)}%` : `${fmtNum(v)} / ${fmtNum(item.notaMaxima)}`;

/** En la web el deslizador no se alcanza con Tab ni responde a las flechas. */
const tecladoDeslizador = (valor: number, paso: number, maximo: number, texto: string, poner: (v: number) => void) => ({
  tabIndex: 0 as const,
  'aria-valuemin': 0, 'aria-valuemax': maximo, 'aria-valuenow': valor, 'aria-valuetext': texto,
  onKeyDown: (e: { key: string; preventDefault: () => void }) => {
    const delta = { ArrowRight: paso, ArrowUp: paso, ArrowLeft: -paso, ArrowDown: -paso, PageUp: maximo / 10, PageDown: -maximo / 10, Home: -maximo, End: maximo }[e.key];
    if (delta === undefined) return;
    e.preventDefault();
    poner(sinRuido(Math.round(Math.max(0, Math.min(maximo, valor + delta)) / paso) * paso));
  },
});

export function SimuladorNotas({ visible, onCerrar, pendientes, obtenido, umbrales }: Props) {
  const tema = useTema();
  const notaMaxima = useStore(s => s.config.notaMaxima);
  const { getColor, getLabelSingular } = useEstadoEstilo();
  const [filas, setFilas] = useState<Record<string, Fila>>({});
  // Se incrementa solo al "Completar lo justo": remonta los deslizadores con los valores nuevos
  const [version, setVersion] = useState(0);
  const [aviso, setAviso] = useState<Aviso>(null);

  useEffect(() => {
    if (!visible) return;
    const ini: Record<string, Fila> = {};
    pendientes.forEach(p => { ini[p.id] = { valor: p.notaMaxima / 2, fijo: false }; });
    setFilas(ini);
    setAviso(null);
    setVersion(v => v + 1);
    // Solo al abrir: los valores simulados no deben reiniciarse mientras se edita
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const lista: FilaSimulada[] = pendientes.map(p => ({
    item: p, valor: filas[p.id]?.valor ?? p.notaMaxima / 2, fijo: filas[p.id]?.fijo ?? false,
  }));
  const total = totalSimulado(obtenido, lista);
  const estadoTotal = estadoDePorcentaje(total, umbrales);
  const estados = estadosObjetivo(umbrales);
  const real = Math.max(0, Math.min(100, obtenido));
  const hasta = Math.max(real, Math.min(100, total));
  const enNota = (pct: number) => notaCorta(pct, notaMaxima, estados.map(e => umbralDe(e, umbrales)));

  const completar = (estado: EstadoObjetivo) => {
    const res = completarLoJusto(umbralDe(estado, umbrales), obtenido, lista);
    const conLoQue = lista.some(f => f.fijo) ? 'Con lo que fijaste' : 'Con lo que tenés';
    const libres = lista.filter(f => !f.fijo).map(f => f.item.nombre);
    if (res.estado === 'sinLibres') {
      setAviso({ tipo: 'sinLibres', texto: 'Tocá "Fijo" en alguna evaluación para soltarla y poder completar.' });
      return;
    }
    setFilas(prev => {
      const sig = { ...prev };
      lista.forEach((f, i) => { if (!f.fijo) sig[f.item.id] = { ...sig[f.item.id], valor: res.valores[i] }; });
      return sig;
    });
    setVersion(v => v + 1);
    if (res.estado === 'noSeLlega') {
      setAviso({ tipo: 'noSeLlega', texto: `${conLoQue} no se llega: aun con el máximo en ${unirConY(libres)} terminás con ${enNota(res.maximo ?? 0)}.` });
    } else if (res.estado === 'yaLlega') {
      setAviso({ tipo: 'yaLlega', texto: `${conLoQue} ya llegás: el resto puede quedar en 0.` });
    } else setAviso(null);
  };

  const colorAviso = aviso?.tipo === 'noSeLlega' ? '#F44336' : naranjaAviso(tema.superficie);

  return (
    <Modal visible={visible} transparent animationType="slide" statusBarTranslucent onRequestClose={onCerrar}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }}>
        <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={onCerrar} accessibilityLabel="Cerrar simulador" />
        <View style={{
          backgroundColor: tema.superficie, borderTopLeftRadius: 18, borderTopRightRadius: 18,
          padding: 16, maxHeight: '88%', width: '100%', maxWidth: 560, alignSelf: 'center',
        }}>
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Text style={{ color: tema.texto, fontSize: 18, fontWeight: '700' }}>Simular notas</Text>
            <Text style={{ color: tema.textoSecundario, fontSize: 12, marginTop: 2, marginBottom: 12 }}>
              Fijá lo que creés que vas a sacar y completá el resto. No se guarda nada.
            </Text>

            {lista.map(f => {
              const paso = pasoDe(f.item);
              const poner = (v: number) => {
                setAviso(null);
                setFilas(prev => ({ ...prev, [f.item.id]: { ...prev[f.item.id], valor: v } }));
              };
              return (
                <View key={f.item.id} style={{ backgroundColor: tema.tarjeta, borderRadius: 10, padding: 10, marginBottom: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Text style={{ color: tema.texto, fontSize: 13, flex: 1, marginRight: 8 }} numberOfLines={2}>
                      <Text style={{ fontWeight: '600' }}>{f.item.nombre}</Text>
                      <Text style={{ color: tema.textoSecundario }}>{`  · ${fmtNum(f.item.peso, 1)}%`}</Text>
                    </Text>
                    <Text style={{ color: tema.texto, fontSize: 13, fontWeight: '700', marginRight: 8 }}>{valorTexto(f.item, f.valor)}</Text>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={f.fijo ? `Soltar ${f.item.nombre}` : `Fijar ${f.item.nombre}`}
                      onPress={() => setFilas(prev => ({ ...prev, [f.item.id]: { ...prev[f.item.id], fijo: !f.fijo } }))}
                      style={{
                        paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, borderWidth: 1,
                        borderColor: f.fijo ? (tema.acentoLineas ?? tema.acento) : tema.borde,
                        backgroundColor: f.fijo ? (tema.acentoFondo ?? tema.acento) : 'transparent',
                      }}
                    >
                      <Text style={{ color: f.fijo ? tema.sobreAcento : tema.textoSecundario, fontSize: 11, fontWeight: '600' }}>{f.fijo ? 'Fijo' : 'Fijar'}</Text>
                    </TouchableOpacity>
                  </View>
                  <Slider
                    key={`${f.item.id}-${version}`}
                    style={{ width: '100%', height: 32, marginTop: 4 }}
                    minimumValue={0}
                    maximumValue={f.item.notaMaxima}
                    step={paso}
                    value={f.valor}
                    onValueChange={poner}
                    accessibilityLabel={`Nota de ${f.item.nombre}`}
                    {...(Platform.OS === 'web' ? tecladoDeslizador(f.valor, paso, f.item.notaMaxima, valorTexto(f.item, f.valor), poner) : {})}
                    minimumTrackTintColor={tema.acentoLineas ?? tema.acento}
                    maximumTrackTintColor={tema.borde}
                    thumbTintColor={tema.acentoFondo ?? tema.acento}
                  />
                </View>
              );
            })}

            <View style={{ backgroundColor: tema.tarjeta, borderRadius: 10, padding: 12, marginTop: 4, marginBottom: 12 }}>
              <Text style={{ color: tema.textoSecundario, fontSize: 12 }}>Terminarías con</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 2 }}>
                <Text style={{ color: tema.texto, fontSize: 22, fontWeight: '700' }}>{`${enNota(total)} / ${fmtNum(notaMaxima)}`}</Text>
                <View style={{ backgroundColor: getColor(estadoTotal), borderRadius: 12, paddingHorizontal: 10, paddingVertical: 3 }}>
                  <Text style={{ color: '#111', fontSize: 12, fontWeight: '700' }}>{getLabelSingular(estadoTotal)}</Text>
                </View>
              </View>
              <View style={{ marginTop: 12, marginBottom: 20 }}>
                <View style={{ height: 14, borderRadius: 7, backgroundColor: tema.borde, overflow: 'hidden', flexDirection: 'row' }}>
                  <View style={{ width: `${real}%`, backgroundColor: AZUL }} />
                  <View style={{ width: `${hasta - real}%`, backgroundColor: AZUL_SUAVE }} />
                </View>
                {estados.map(e => {
                  const u = Math.max(0, Math.min(100, umbralDe(e, umbrales)));
                  return (
                    <View key={e} pointerEvents="none" style={{ position: 'absolute', left: `${u}%`, top: -3, height: 20, marginLeft: -1, width: 2 }}>
                      <View style={{ width: 2, height: 20, backgroundColor: getColor(e) }} />
                      <Text style={{ position: 'absolute', top: 21, left: -17, width: 36, textAlign: 'center', color: legibleSobre(getColor(e), tema.tarjeta, 4.5), fontSize: 10, fontWeight: '600' }}>
                        {`${fmtNum(umbralDe(e, umbrales), 1)}%`}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </View>

            <Text style={{ color: tema.textoSecundario, fontSize: 12, marginBottom: 6 }}>Completar lo justo para:</Text>
            <View ref={ancla('completar')} collapsable={false} style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              {estados.map(e => (
                <TouchableOpacity
                  key={e}
                  accessibilityRole="button"
                  onPress={() => { completar(e); avisarTutorial('simulado'); }}
                  style={{ flexGrow: 1, flexBasis: 90, backgroundColor: getColor(e), borderRadius: 8, paddingVertical: 9, alignItems: 'center' }}
                >
                  <Text style={{ color: '#111', fontSize: 13, fontWeight: '700' }}>{getLabelSingular(e)}</Text>
                </TouchableOpacity>
              ))}
            </View>
            {aviso && (
              <View style={{ marginTop: 10, borderLeftWidth: 4, borderLeftColor: colorAviso, backgroundColor: colorAviso + '22', borderRadius: 6, padding: 10 }}>
                <Text style={{ color: tema.texto, fontSize: 13 }}>{aviso.texto}</Text>
              </View>
            )}

            <TouchableOpacity
              accessibilityRole="button"
              onPress={onCerrar}
              style={{ marginTop: 16, backgroundColor: tema.acentoFondo ?? tema.acento, borderRadius: 10, paddingVertical: 11, alignItems: 'center' }}
            >
              <Text style={{ color: tema.sobreAcento, fontSize: 14, fontWeight: '700' }}>Listo</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
