import React, { useMemo, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity } from 'react-native';
import { ancla } from '../tutorial/anclas';
import { Materia, Config } from '../types';
import { useTema } from '../theme/ThemeContext';
import { useEstadoEstilo } from '../hooks/useEstadoEstilo';
import { calcularEstadoFinal } from '../utils/calculos';
import { admiteOtraOpcion, buscarPrevias, cumpleALaVez, escribirGrupos, grupoCumplido, GrupoPrevias, leerGrupos, MAX_OPCIONES_GRUPO, previaCumplida, previasCruzadas } from '../utils/previas';
import { estadoA11y } from '../utils/estadoA11y';
import { Interruptor } from './Interruptor';
import { naranjaAviso } from '../theme/contraste';

interface Props {
  previas: number[];
  /** Grupos "al menos una de estas". */
  opciones?: number[][];
  /** De las anteriores, las que se pueden cursar a la vez. */
  simultaneas?: number[];
  onCambiar: (previas: number[], opciones: number[][], simultaneas: number[]) => void;
  materias: Materia[];
  config: Config;
  /** id de la materia que se edita (no puede ser previa de sí misma) */
  excluirId?: string;
}

/** A dónde va lo que se elige en el buscador: previas comunes, un grupo (su posición) o un grupo nuevo. */
type Destino = 'comunes' | 'nuevo' | number;

/**
 * Punto 6: previas como chips con el estado de cada una y un buscador para agregar.
 * 2.2.0: además, grupos de opciones donde alcanza con una, y al tocar una previa se
 * puede marcar que se cursa a la vez.
 */
export function PreviasEditor({ previas, opciones = [], simultaneas = [], onCambiar, materias, config, excluirId }: Props) {
  const tema = useTema();
  const { getColor, getIcono, getLabel } = useEstadoEstilo();
  const [destino, setDestino] = useState<Destino | null>(null);
  const [texto, setTexto] = useState('');
  /** Grupo nuevo a medio armar: se guarda al elegir la última que hace falta. */
  const [borrador, setBorrador] = useState<number[]>([]);
  /** "y" entre las dos primeras, mientras falta elegir la tercera. */
  const [conY, setConY] = useState(false);

  /** Previa tocada: muestra su interruptor "a la vez". */
  const [tocada, setTocada] = useState<number | null>(null);
  const cambiar = (p: number[], o: number[][], s = simultaneas) => onCambiar(p, o, s);
  const elegidas = [...previas, ...opciones.flat()];

  const infoDe = (num: number) => {
    const m = materias.find(x => x.numero === num);
    const estado = m ? calcularEstadoFinal(m, config) : null;
    return { num, m, estado, cumplida: estado !== null && (previaCumplida(estado, config.aprobadoHabilitaPrevias)
      || (simultaneas.includes(num) && cumpleALaVez(estado))) };
  };
  const comunes = previas.map(infoDe);
  const propia = materias.find(m => m.id === excluirId)?.numero;
  const cruzadas = propia === undefined ? [] : previasCruzadas(materias, propia, comunes.filter(i => !i.cumplida).map(i => i.num), simultaneas);
  const grupos = leerGrupos(opciones);
  const miembros = (g: GrupoPrevias<number>) => [...g.juntas, ...g.sueltas];
  const cumplido = (g: GrupoPrevias<number>) => grupoCumplido(g, n => infoDe(n).cumplida);
  const requisitos = comunes.length + grupos.length;
  const cumplidas = comunes.filter(i => i.cumplida).length + grupos.filter(cumplido).length;
  const hayAprobadaQueNoCuenta = !config.aprobadoHabilitaPrevias && [...comunes, ...opciones.flat().map(infoDe)].some(i => i.estado === 'aprobado' && !i.cumplida);

  const resultados = useMemo(() => {
    const yaEstan = destino === 'comunes' ? [...previas, ...opciones.flat()]
      : destino === 'nuevo' ? [...previas, ...borrador]
        : destino !== null ? [...previas, ...(grupos[destino] ? miembros(grupos[destino]) : [])] : [];
    return buscarPrevias(materias, texto, excluirId, yaEstan);
  }, [materias, texto, excluirId, previas, opciones, destino, borrador]);

  const abrir = (d: Destino) => { setDestino(d); setTexto(''); setBorrador([]); setConY(false); };
  const cerrar = () => { setDestino(null); setTexto(''); setBorrador([]); setConY(false); };

  const guardarGrupos = (l: GrupoPrevias<number>[]) => cambiar(previas, escribirGrupos(l));
  const armar = (nums: number[], y: boolean): GrupoPrevias<number> =>
    (y ? { juntas: nums.slice(0, 2), sueltas: nums.slice(2) } : { juntas: [], sueltas: nums });

  const agregar = (num: number) => {
    if (destino === 'nuevo') {
      const nums = [...borrador, num];
      if (nums.length < (conY ? 3 : 2)) { setBorrador(nums); setTexto(''); return; }
      guardarGrupos([...grupos, armar(nums, conY)]);
    } else if (destino === 'comunes') cambiar([...previas, num], opciones);
    else guardarGrupos(grupos.map((g, i) => (i === destino ? armar([...miembros(g), num], conY) : g)));
    cerrar();
  };

  /** Cambia el "y / o" de un grupo guardado. Con dos materias, "y" necesita una tercera: abre el buscador. */
  const alternar = (gi: number) => {
    const g = grupos[gi];
    if (destino === gi && conY) { cerrar(); return; }
    if (miembros(g).length === 2) { abrir(gi); setConY(true); return; }
    guardarGrupos(grupos.map((x, i) => (i === gi ? armar(miembros(g), g.juntas.length === 0) : x)));
    cerrar();
  };

  const quitarDeGrupo = (gi: number, num: number) => {
    const g = grupos[gi];
    cerrar();
    const resto = grupos.filter((_, i) => i !== gi);
    // "A y B, o C" sin C: ya no hay nada para elegir, quedan A y B como previas comunes.
    if (g.juntas.length > 0 && g.sueltas.includes(num)) {
      cambiar([...previas, ...g.juntas.filter(n => !previas.includes(n))], escribirGrupos(resto));
      return;
    }
    guardarGrupos(grupos.map((x, i) => (i === gi ? armar(miembros(g).filter(n => n !== num), false) : x)));
  };

  const chip = ({ num, m, estado }: ReturnType<typeof infoDe>, onQuitar: () => void) => {
    const color = estado ? getColor(estado) : tema.textoSecundario;
    const aLaVez = simultaneas.includes(num);
    const abierta = tocada === num;
    return (
      <View
        key={num}
        style={{
          flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%',
          paddingVertical: 6, paddingLeft: 10, paddingRight: 6, borderRadius: 16,
          backgroundColor: tema.tarjeta, borderWidth: abierta ? 2 : 1, borderColor: color,
        }}
      >
        <TouchableOpacity
          onPress={() => setTocada(abierta ? null : num)}
          disabled={!elegidas.includes(num)}
          accessibilityRole="button"
          {...estadoA11y({ expanded: abierta })}
          accessibilityLabel={`Previa ${num} ${m?.nombre ?? ''}, ${estado ? getLabel(estado) : 'no encontrada'}${aLaVez ? ', se puede cursar a la vez' : ''}`}
          hitSlop={{ top: 8, bottom: 8, left: 8 }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 }}
        >
          <Text style={{ fontSize: 12 }}>{estado ? getIcono(estado) : '❔'}</Text>
          <Text style={{ color: tema.texto, fontSize: 13, flexShrink: 1 }} numberOfLines={1}>
            {num} · {m?.nombre ?? '?'}
          </Text>
          {aLaVez && <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 12 }}>a la vez</Text>}
        </TouchableOpacity>
        <TouchableOpacity
          onPress={onQuitar}
          accessibilityRole="button"
          accessibilityLabel={`Quitar previa ${num}`}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          style={{ paddingHorizontal: 4 }}
        >
          <Text style={{ color: '#F44336', fontSize: 13 }}>✕</Text>
        </TouchableOpacity>
      </View>
    );
  };

  const interruptor = (nums: number[]) => {
    if (tocada === null || !nums.includes(tocada)) return null;
    const activo = simultaneas.includes(tocada);
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8, padding: 10, borderRadius: 10, backgroundColor: tema.tarjeta }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ color: tema.texto, fontSize: 14 }}>Se puede cursar a la vez</Text>
          <Text style={{ color: tema.textoSecundario, fontSize: 12, marginTop: 2 }}>
            {activo ? 'Alcanza con estar cursando' : 'Hay que tener salvada antes'} {infoDe(tocada).m?.nombre ?? 'esta materia'}.
          </Text>
        </View>
        <Interruptor
          value={activo}
          onValueChange={v => cambiar(previas, opciones, v ? [...simultaneas, tocada] : simultaneas.filter(n => n !== tocada))}
          color={tema.acento}
          accessibilityLabel="Se puede cursar a la vez"
        />
      </View>
    );
  };

  const boton = (label: string, d: Destino, accesible?: string) => (
    <TouchableOpacity
      ref={d === 'comunes' ? ancla('mas-previa') : undefined}
      onPress={() => abrir(d)}
      accessibilityRole="button"
      accessibilityLabel={accesible}
      style={{ paddingVertical: 6, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1, borderStyle: 'dashed', borderColor: tema.acentoLineas ?? tema.acento }}
    >
      <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 13 }}>{label}</Text>
    </TouchableOpacity>
  );

  const conector = (y: boolean, onPress: () => void) => (
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={y ? 'Se piden las dos juntas. Cambiar a "o"' : 'Alcanza con una. Cambiar a "y"'}
      hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
      style={{
        minWidth: 34, alignItems: 'center', paddingVertical: 4, paddingHorizontal: 10, borderRadius: 12,
        borderWidth: 1, borderColor: tema.acentoLineas ?? tema.acento,
      }}
    >
      <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 13, fontWeight: '700' }}>{y ? 'y' : 'o'}</Text>
    </TouchableOpacity>
  );

  /** Las materias de un grupo con sus conectores. El "y / o" se elige entre las dos primeras, con hasta tres materias. */
  const fichas = (nums: number[], y: boolean, onConector: () => void, onQuitar: (n: number) => void) => {
    const o = (clave: string, t = 'o') => <Text key={clave} style={{ color: tema.textoSecundario, fontSize: 13 }}>{t}</Text>;
    return nums.map((n, k) => (
      <React.Fragment key={n}>
        {k === 1 && (nums.length <= 3 ? conector(y, onConector) : o('o1'))}
        {k > 1 && o(`o${k}`, y ? 'o bien' : 'o')}
        {chip(infoDe(n), () => onQuitar(n))}
      </React.Fragment>
    ));
  };

  const buscador = (
    <View ref={ancla('buscar-previa')} collapsable={false} style={{ marginTop: 8 }}>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        <TextInput
          key={`${borrador.length}${conY}`}
          autoFocus
          placeholder={destino === 'nuevo' ? (borrador.length > 0 ? 'Buscar otra opción…' : 'Buscar por nombre o número…') : typeof destino === 'number' ? 'Buscar otra opción…' : 'Buscar por nombre o número…'}
          placeholderTextColor={tema.textoSecundario}
          style={{ flex: 1, minWidth: 0, backgroundColor: tema.tarjeta, color: tema.texto, padding: 8, borderRadius: 8 }}
          value={texto}
          onChangeText={setTexto}
          blurOnSubmit={false}
          onSubmitEditing={() => { if (resultados[0]) agregar(resultados[0].numero); }}
          accessibilityLabel="Buscar previa"
        />
        <TouchableOpacity onPress={cerrar} accessibilityRole="button" style={{ justifyContent: 'center', paddingHorizontal: 8 }}>
          <Text style={{ color: tema.textoSecundario }}>Cancelar</Text>
        </TouchableOpacity>
      </View>
      {texto.trim().length > 0 && (
        <View style={{ backgroundColor: tema.tarjeta, borderRadius: 8, marginTop: 4 }}>
          {resultados.length === 0 ? (
            <Text style={{ color: tema.textoSecundario, padding: 10, fontSize: 12 }}>No hay materias que coincidan.</Text>
          ) : resultados.map(r => {
            const m = materias.find(x => x.id === r.id)!;
            const estado = calcularEstadoFinal(m, config);
            return (
              <TouchableOpacity
                key={r.id}
                onPress={() => agregar(r.numero)}
                accessibilityRole="button"
                style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderBottomWidth: 1, borderBottomColor: tema.borde }}
              >
                <Text style={{ fontSize: 12 }}>{getIcono(estado)}</Text>
                <Text style={{ color: tema.texto, flex: 1 }} numberOfLines={1}>{r.numero} · {r.nombre}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}
    </View>
  );

  const caja = { marginTop: 10, padding: 10, borderRadius: 10, borderWidth: 1, borderStyle: 'dashed' as const, borderColor: tema.borde };
  const tituloGrupo = (y: boolean, ok: boolean) => (
    <Text style={{ color: tema.textoSecundario, fontSize: 12, marginBottom: 6 }}>
      {y ? 'Las dos primeras juntas, o la otra sola' : 'Al menos una de estas'}{ok ? ' · cumplida' : ''}
    </Text>
  );
  const ayuda = (t: string) => <Text style={{ color: tema.textoSecundario, fontSize: 11, marginTop: 6 }}>{t}</Text>;
  const alternarNuevo = () => {
    // Con dos elegidas y "o" ya alcanza para crear el grupo.
    if (conY && borrador.length === 2) { guardarGrupos([...grupos, armar(borrador, false)]); cerrar(); } else setConY(v => !v);
  };

  return (
    <View style={{ marginBottom: 16 }}>
      <Text style={{ color: tema.acentoTexto ?? tema.acento, fontWeight: '600', marginBottom: 10, marginTop: 8 }}>
        PREVIAS NECESARIAS{requisitos > 0 ? ` · ${cumplidas} de ${requisitos} cumplida${requisitos === 1 ? '' : 's'}` : ''}
      </Text>

      <View ref={ancla('previas')} collapsable={false}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {comunes.map(i => chip(i, () => cambiar(previas.filter(p => p !== i.num), opciones)))}
          {destino !== 'comunes' && boton('＋ Agregar', 'comunes')}
          {destino !== 'nuevo' && boton('＋ Una u otra', 'nuevo', 'Agregar un grupo donde alcanza con una materia')}
        </View>
        {interruptor(previas)}
      </View>
      {destino === 'comunes' && buscador}
      {cruzadas.map(n => (
        <Text key={n} style={{ color: naranjaAviso(tema.fondo), fontSize: 12, marginTop: 6 }}>
          Para cursar {infoDe(n).m?.nombre || `la ${n}`} hace falta antes esta misma materia: así no se puede cursar ninguna de las dos.
        </Text>
      ))}

      {grupos.map((g, gi) => (
        <View key={gi} style={caja}>
          {tituloGrupo(g.juntas.length > 0 || (destino === gi && conY), cumplido(g))}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
            {fichas(miembros(g), g.juntas.length > 0 || (destino === gi && conY), () => alternar(gi), n => quitarDeGrupo(gi, n))}
            {destino !== gi && admiteOtraOpcion(g) && boton('＋', gi, 'Agregar otra opción a este grupo')}
          </View>
          {interruptor(miembros(g).filter(n => !previas.includes(n)))}
          {g.sueltas.length >= MAX_OPCIONES_GRUPO && ayuda(`Llegaste al máximo de ${MAX_OPCIONES_GRUPO} opciones.`)}
          {destino === gi && buscador}
          {destino === gi && conY && ayuda('Elegí la otra opción. Sin ella, las dos serían previas comunes.')}
        </View>
      ))}

      {destino === 'nuevo' && (
        <View style={caja}>
          {tituloGrupo(conY, false)}
          {borrador.length > 0 && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
              {fichas(borrador, conY, alternarNuevo, n => setBorrador(b => b.filter(x => x !== n)))}
              {borrador.length === 1 && conector(conY, alternarNuevo)}
              {borrador.length === 2 && <Text style={{ color: tema.textoSecundario, fontSize: 13 }}>o bien…</Text>}
            </View>
          )}
          {buscador}
          {ayuda(borrador.length === 0
            ? 'Para cuando el plan acepta una materia u otra. Elegí la primera.'
            : borrador.length === 2 ? 'Elegí la otra opción para crear el grupo.'
              : conY ? 'Elegí la que va junto con esa.'
                : 'Elegí otra opción para crear el grupo. Tocá "o" si el plan pide dos juntas.')}
        </View>
      )}

      {elegidas.length > 0 && tocada === null && destino === null && ayuda('Tocá una previa para marcar que se puede cursar a la vez.')}

      {hayAprobadaQueNoCuenta && (
        <Text style={{ color: tema.textoSecundario, fontSize: 11, marginTop: 6 }}>
          En tu configuración, "{getLabel('aprobado')}" no habilita previas.
        </Text>
      )}
    </View>
  );
}
