import React, { useState } from 'react';
import { naranjaAviso } from '../theme/contraste';
import { View, Text, TouchableOpacity } from 'react-native';
import { Config, Materia, MinimoTipo } from '../types';
import { useTema } from '../theme/ThemeContext';
import { calcularEstadoFinal } from '../utils/calculos';
import { formatearDecimal, parsearDecimal } from '../utils/decimal';
import { fmtNum } from '../utils/ayudas';
import { tiposFaltantesDeMaterias } from '../utils/formulario';
import { avisoSinTipo, creditosPorTipo, evaluarMinimos, limpiarMinimos, normalizarTipo, textoTipos } from '../utils/minimosTipo';
import { CampoNumerico } from './CampoNumerico';
import { estadoA11y } from '../utils/estadoA11y';
import { creditosTxt } from '../utils/cantidad';

interface Props {
  minimos?: MinimoTipo[];
  onCambiar: (minimos: MinimoTipo[] | undefined) => void;
  materias: Materia[];
  config: Config;
  /** id de la materia que se edita (sus créditos no cuentan para ella misma) */
  excluirId?: string;
}

/**
 * 2.2.0: créditos mínimos por tipo de formación. Cada mínimo se guarda apenas tiene
 * créditos y un tipo; mientras está incompleto queda lo último válido.
 */
export function MinimosTipoEditor({ minimos = [], onCambiar, materias, config, excluirId }: Props) {
  const tema = useTema();
  /** Cuál se está editando: su posición, `minimos.length` si es nuevo, o null. */
  const [abierto, setAbierto] = useState<number | null>(null);
  const [texto, setTexto] = useState('');
  const [tipos, setTipos] = useState<string[]>([]);
  const acento = tema.acentoTexto ?? tema.acento;

  const otras = materias.filter(m => m.id !== excluirId);
  const obtenidos = creditosPorTipo(otras, m => calcularEstadoFinal(m, config));
  const evaluados = evaluarMinimos(minimos, obtenidos);
  const cumplidos = evaluados.filter(m => m.faltan === 0).length;
  const opciones = [...config.tiposFormacion, ...tiposFaltantesDeMaterias([...otras, { creditosPorTipo: minimos }], config.tiposFormacion)];

  const abrir = (i: number) => {
    setAbierto(i);
    setTexto(minimos[i] ? formatearDecimal(minimos[i].creditos) : '');
    setTipos(minimos[i]?.tipos ?? []);
  };

  const editar = (t: string, ts: string[]) => {
    setTexto(t);
    setTipos(ts);
    const valido = limpiarMinimos([{ creditos: parsearDecimal(t), tipos: ts }]);
    if (!valido || abierto === null) return;
    onCambiar(abierto < minimos.length ? minimos.map((m, i) => (i === abierto ? valido[0] : m)) : [...minimos, valido[0]]);
  };

  const quitar = (i: number) => {
    setAbierto(null);
    onCambiar(limpiarMinimos(minimos.filter((_, j) => j !== i)));
  };

  const caja = { marginTop: 8, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: tema.borde };

  const formulario = (i: number) => {
    const faltaCreditos = !((parsearDecimal(texto) ?? 0) > 0);
    const aviso = faltaCreditos && tipos.length === 0 ? 'Poné los créditos y elegí uno o más tipos.'
      : faltaCreditos ? 'Poné cuántos créditos pide.'
        : tipos.length === 0 ? 'Elegí uno o más tipos.'
          : tipos.length > 1 ? 'Se suman los créditos de todos los tipos elegidos.' : '';
    return (
      <View key={i} style={caja}>
        <View style={{ flexDirection: 'row' }}>
          <CampoNumerico label="Créditos mínimos" texto={texto} min={0} decimal onTexto={t => editar(t, tipos)} />
        </View>
        <Text style={{ color: tema.textoSecundario, fontSize: 12, marginTop: 10, marginBottom: 6 }}>Sumando las materias de</Text>
        {opciones.length === 0 ? (
          <Text style={{ color: tema.textoSecundario, fontSize: 13 }}>
            Todavía no tenés tipos de formación. Creá uno en "Tipo de formación", acá abajo.
          </Text>
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {opciones.map(t => {
              const activo = tipos.some(x => normalizarTipo(x) === normalizarTipo(t));
              return (
                <TouchableOpacity
                  key={t}
                  onPress={() => editar(texto, activo ? tipos.filter(x => normalizarTipo(x) !== normalizarTipo(t)) : [...tipos, t])}
                  accessibilityRole="checkbox"
                  {...estadoA11y({ checked: activo })}
                  accessibilityLabel={`Contar ${t}`}
                  style={{
                    paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, borderWidth: 1,
                    backgroundColor: activo ? (tema.acentoFondo ?? tema.acento) : tema.tarjeta,
                    borderColor: activo ? (tema.acentoFondo ?? tema.acento) : tema.borde,
                  }}
                >
                  <Text style={{ color: activo ? tema.sobreAcento : tema.texto, fontSize: 13, fontWeight: activo ? '700' : '500' }}>
                    {activo ? `✓ ${t}` : t}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
        {aviso !== '' && (
          <Text style={{ color: tema.textoSecundario, fontSize: 11, marginTop: 8 }}>
            {aviso}{i < minimos.length && (faltaCreditos || tipos.length === 0) ? ' Mientras tanto, queda como estaba.' : ''}
          </Text>
        )}
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 20, marginTop: 10 }}>
          {i < minimos.length && (
            <TouchableOpacity onPress={() => quitar(i)} accessibilityRole="button" accessibilityLabel="Quitar este mínimo" hitSlop={8}>
              <Text style={{ color: '#F44336', fontSize: 14 }}>Quitar</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity onPress={() => setAbierto(null)} accessibilityRole="button" hitSlop={8}>
            <Text style={{ color: acento, fontSize: 14, fontWeight: '600' }}>{i < minimos.length ? 'Listo' : 'Cancelar'}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <View style={{ marginBottom: 12 }}>
      {(minimos.length > 0 || abierto !== null) && (
        <Text style={{ color: tema.textoSecundario, fontSize: 12 }}>
          Créditos mínimos por tipo de formación{minimos.length > 0 ? ` · ${cumplidos} de ${minimos.length} cumplido${minimos.length === 1 ? '' : 's'}` : ''}
        </Text>
      )}
      {evaluados.map((m, i) => (abierto === i ? formulario(i) : (
        <View key={i} style={[caja, { flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
          <TouchableOpacity
            onPress={() => abrir(i)}
            accessibilityRole="button"
            accessibilityLabel={`Editar mínimo: ${creditosTxt(m.creditos)} de ${textoTipos(m.tipos)}`}
            style={{ flex: 1, minWidth: 0 }}
          >
            <Text style={{ color: tema.texto, fontSize: 14 }}>
              <Text style={{ fontWeight: '700' }}>{fmtNum(m.creditos)}</Text> de {textoTipos(m.tipos)}
            </Text>
            <Text style={{ color: m.faltan === 0 ? tema.textoSecundario : naranjaAviso(tema.fondo), fontSize: 12, marginTop: 2 }}>
              Tenés {fmtNum(m.tenes)}{m.faltan === 0 ? ' · cumplido' : ` · ${m.faltan === 1 ? 'falta' : 'faltan'} ${fmtNum(m.faltan)}`}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => quitar(i)}
            accessibilityRole="button"
            accessibilityLabel={`Quitar mínimo de ${textoTipos(m.tipos)}`}
            hitSlop={8}
            style={{ paddingHorizontal: 4 }}
          >
            <Text style={{ color: '#F44336', fontSize: 14 }}>✕</Text>
          </TouchableOpacity>
        </View>
      )))}
      {abierto === minimos.length && formulario(abierto)}
      {cumplidos < minimos.length && obtenidos.sinTipo > 0 && (
        <Text style={{ color: tema.textoSecundario, fontSize: 11, marginTop: 6 }}>{avisoSinTipo(obtenidos.sinTipo)}</Text>
      )}
      {abierto === null && (
        <TouchableOpacity
          onPress={() => abrir(minimos.length)}
          accessibilityRole="button"
          style={{
            alignSelf: 'flex-start', marginTop: minimos.length > 0 ? 8 : 0, paddingVertical: 6, paddingHorizontal: 12,
            borderRadius: 16, borderWidth: 1, borderStyle: 'dashed', borderColor: tema.acentoLineas ?? tema.acento,
          }}
        >
          <Text style={{ color: acento, fontSize: 13 }}>{minimos.length > 0 ? '＋ Otro mínimo' : '＋ Mínimo por tipo de formación'}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}
