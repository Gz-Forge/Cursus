import React, { useMemo, useState } from 'react';
import { naranjaAviso } from '../../theme/contraste';
import { Text, TouchableOpacity, View } from 'react-native';
import { Config, Materia } from '../../types';
import { useTema } from '../../theme/ThemeContext';
import { useEstadoEstilo } from '../../hooks/useEstadoEstilo';
import { calcularEstadoFinal, creditosAcumulados } from '../../utils/calculos';
import { cumpleALaVez, previaCumplida, todasLasPrevias, unirConO } from '../../utils/previas';
import { caminoA } from '../../utils/mapaPrevias';
import { fmtNum } from '../../utils/ayudas';
import { avisoSinTipo, creditosPorTipo, evaluarMinimos, textoFaltan } from '../../utils/minimosTipo';
import { ElegirMateria, FilaMateria, MateriaCentral } from './FilaMateria';
import { creditosTxt } from '../../utils/cantidad';

interface Props {
  materias: Materia[];
  config: Config;
  elegidaId: string | null;
  onElegir: (id: string) => void;
}

/** Qué falta cumplir, y en qué orden, para poder cursar una materia. */
export function CaminoMateria({ materias, config, elegidaId, onElegir }: Props) {
  const tema = useTema();
  const { getLabel } = useEstadoEstilo();
  const [cambiando, setCambiando] = useState(false);
  const materia = materias.find(m => m.id === elegidaId);
  const camino = useMemo(() => {
    const cumplida = (m: Materia) => previaCumplida(calcularEstadoFinal(m, config), config.aprobadoHabilitaPrevias);
    return elegidaId ? caminoA(materias, elegidaId, cumplida, m => cumpleALaVez(calcularEstadoFinal(m, config))) : null;
  }, [materias, config, elegidaId]);
  const elegir = (id: string) => { setCambiando(false); onElegir(id); };

  if (!materia || !camino || cambiando) {
    return (
      <ElegirMateria
        materias={materias}
        config={config}
        etiqueta="¿A qué materia querés llegar?"
        onElegir={elegir}
        onCancelar={materia ? () => setCambiando(false) : undefined}
      />
    );
  }

  const acento = tema.acentoTexto ?? tema.acento;
  const faltanCreditos = Math.max(0, materia.creditosNecesarios - creditosAcumulados(materias, config));
  const obtenidos = creditosPorTipo(materias.filter(m => m.id !== materia.id), m => calcularEstadoFinal(m, config));
  const minimos = evaluarMinimos(materia.creditosPorTipo, obtenidos).filter(m => m.faltan > 0);
  const creditos = [
    faltanCreditos > 0 ? `Pide ${creditosTxt(materia.creditosNecesarios)}: te ${fmtNum(faltanCreditos) === '1' ? 'falta' : 'faltan'} ${fmtNum(faltanCreditos)}` : '',
    ...minimos.map(m => textoFaltan(m)),
    minimos.length > 0 ? avisoSinTipo(obtenidos.sinTipo) : '',
  ].filter(Boolean).join('\n');
  const etapas = camino.etapas.length;
  const estado = calcularEstadoFinal(materia, config);
  const hayAprobada = camino.etapas.some(e => e.some(m => calcularEstadoFinal(m, config) === 'aprobado'));
  const yaEsta = estado === 'exonerado' || estado === 'aprobado' || estado === 'cursando';
  const cifra = (valor: number, texto: string) => (
    <View style={{ flex: 1, backgroundColor: tema.tarjeta, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 12 }}>
      <Text style={{ color: acento, fontSize: 24, fontWeight: '800' }}>{valor}</Text>
      <Text style={{ color: tema.textoSecundario, fontSize: 13 }}>{texto}</Text>
    </View>
  );
  const cumplidas = camino.yaCumplidas > 0
    ? `De su cadena ya tenés ${camino.yaCumplidas} ${camino.yaCumplidas === 1 ? 'cumplida' : 'cumplidas'}. `
    : '';
  const aLaVez = camino.aLaVez ?? [];
  const fila = (m: Materia) => {
    const otras = camino.alternativas?.get(m.id);
    return (
      <FilaMateria
        key={m.id}
        materia={m}
        config={config}
        onPress={() => elegir(m.id)}
        nota={otras ? `También sirve ${unirConO(otras.map(o => o.map(x => x.nombre).join(' y ')))}` : undefined}
      />
    );
  };
  const resumen = etapas > 0
    ? `${cumplidas}Las etapas cuentan solo las previas: no miran en qué semestre se dicta cada materia.`
    : aLaVez.length > 0 ? `${cumplidas}No te falta nada antes: solo cursar a la vez lo de abajo.`
    : todasLasPrevias(materia).length === 0 ? 'No pide previas.' : 'Ya cumplís todas sus previas.';

  return (
    <View>
      <TouchableOpacity
        onPress={() => setCambiando(true)}
        accessibilityRole="button"
        style={{ minHeight: 40, justifyContent: 'center', alignSelf: 'flex-end', paddingLeft: 16 }}
      >
        <Text style={{ color: acento, fontSize: 14, fontWeight: '600' }}>Buscar otra</Text>
      </TouchableOpacity>
      <MateriaCentral
        materia={materia}
        config={config}
        detalle={yaEsta ? undefined : creditos}
      />
      {etapas > 0 && (
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
          {cifra(camino.faltan, camino.faltan === 1 ? 'materia antes' : 'materias antes')}
          {cifra(etapas, etapas === 1 ? 'etapa como mínimo' : 'etapas como mínimo')}
        </View>
      )}
      <Text style={{ color: tema.textoSecundario, fontSize: 13, marginTop: 10, marginBottom: 12 }}>{resumen}</Text>
      {hayAprobada && (
        <Text style={{ color: tema.textoSecundario, fontSize: 13, marginTop: -6, marginBottom: 12 }}>
          En tu configuración, "{getLabel('aprobado')}" no habilita previas.
        </Text>
      )}
      {camino.circular && (
        <Text style={{ color: naranjaAviso(tema.fondo), fontSize: 13, marginBottom: 12 }}>
          Hay materias que se piden entre sí como previas. Revisalas en "Editar".
        </Text>
      )}
      {camino.etapas.map((etapa, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ alignItems: 'center' }}>
            <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: tema.acentoFondo ?? tema.acento, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: tema.sobreAcento, fontSize: 14, fontWeight: '700' }}>{i + 1}</Text>
            </View>
            {i < etapas - 1 && <View style={{ width: 2, flex: 1, backgroundColor: tema.borde }} />}
          </View>
          <View style={{ flex: 1, minWidth: 0, paddingBottom: 10 }}>
            <Text style={{ color: tema.textoSecundario, fontSize: 13, fontWeight: '600', marginTop: 4, marginBottom: 8 }}>
              {i === 0 ? 'Primero' : 'Después'}
            </Text>
            {etapa.map(fila)}
          </View>
        </View>
      ))}
      {aLaVez.length > 0 && (
        <>
          <Text style={{ color: tema.textoSecundario, fontSize: 13, fontWeight: '600', marginTop: 4, marginBottom: 8 }}>
            A la vez que {materia.nombre}, o antes
          </Text>
          {aLaVez.map(fila)}
        </>
      )}
    </View>
  );
}
