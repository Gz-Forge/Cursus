import React, { useMemo, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { Config, Materia } from '../../types';
import { useTema } from '../../theme/ThemeContext';
import { cadenaDe } from '../../utils/mapaPrevias';
import { esALaVez } from '../../utils/previas';
import { fmtNum } from '../../utils/ayudas';
import { textoTipos } from '../../utils/minimosTipo';
import { ElegirMateria, FilaMateria, MateriaCentral } from './FilaMateria';
import { estadoA11y } from '../../utils/estadoA11y';
import { creditosTxt } from '../../utils/cantidad';

interface Props {
  materias: Materia[];
  config: Config;
  elegidaId: string | null;
  onElegir: (id: string) => void;
}

/** Una materia en el medio: arriba lo que pide, abajo lo que habilita. */
export function CadenaPrevias({ materias, config, elegidaId, onElegir }: Props) {
  const tema = useTema();
  const [historial, setHistorial] = useState<string[]>([]);
  const [cambiando, setCambiando] = useState(false);
  const [verAntes, setVerAntes] = useState(false);
  const [verDespues, setVerDespues] = useState(false);
  const cadena = useMemo(() => (elegidaId ? cadenaDe(materias, elegidaId) : null), [materias, elegidaId]);
  const materia = materias.find(m => m.id === elegidaId);

  const ir = (id: string) => {
    if (materia && id !== materia.id) setHistorial(h => [...h, materia.id]);
    setVerAntes(false);
    setVerDespues(false);
    setCambiando(false);
    onElegir(id);
  };
  // Las que se borraron mientras tanto se saltean.
  const anteriores = historial.filter(id => materias.some(m => m.id === id));
  const volver = () => {
    setVerAntes(false);
    setVerDespues(false);
    onElegir(anteriores[anteriores.length - 1]);
    setHistorial(anteriores.slice(0, -1));
  };

  if (!materia || !cadena || cambiando) {
    return (
      <ElegirMateria
        materias={materias}
        config={config}
        etiqueta="Elegí una materia para ver su cadena"
        onElegir={ir}
        onCancelar={materia ? () => setCambiando(false) : undefined}
      />
    );
  }

  const acento = tema.acentoTexto ?? tema.acento;
  const titulo = (t: string) => (
    <Text style={{ color: tema.textoSecundario, fontSize: 13, fontWeight: '600', marginTop: 8, marginBottom: 6 }}>{t}</Text>
  );
  const opciones = cadena.opciones ?? [];
  const pide = cadena.previas.length > 0 || opciones.length > 0;
  const union = <View style={{ width: 2, height: 14, backgroundColor: tema.acentoLineas ?? tema.acento, alignSelf: 'center' }} />;
  const filas = (l: Materia[], aLaVez: (m: Materia) => boolean = () => false) => l.map(m => (
    <FilaMateria key={m.id} materia={m} config={config} onPress={() => ir(m.id)} nota={aLaVez(m) ? 'Se puede cursar a la vez' : undefined} />
  ));
  const pideALaVez = (m: Materia) => esALaVez(materia, m.numero);
  const desplegar = (abierto: boolean, alternar: () => void, texto: string, cantidad: number) => (
    <TouchableOpacity
      onPress={alternar}
      accessibilityRole="button"
      {...estadoA11y({ expanded: abierto })}
      style={{ minHeight: 44, justifyContent: 'center' }}
    >
      <Text style={{ color: acento, fontSize: 14, fontWeight: '600' }}>{abierto ? 'Ocultar' : `${texto} (${cantidad})`}</Text>
    </TouchableOpacity>
  );

  return (
    <View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {anteriores.length > 0 ? (
          <TouchableOpacity onPress={volver} accessibilityRole="button" accessibilityLabel="Volver a la materia anterior" style={{ minHeight: 40, justifyContent: 'center', paddingRight: 16 }}>
            <Text style={{ color: acento, fontSize: 14, fontWeight: '600' }}>‹ Volver</Text>
          </TouchableOpacity>
        ) : <View />}
        <TouchableOpacity onPress={() => setCambiando(true)} accessibilityRole="button" style={{ minHeight: 40, justifyContent: 'center', paddingLeft: 16 }}>
          <Text style={{ color: acento, fontSize: 14, fontWeight: '600' }}>Buscar otra</Text>
        </TouchableOpacity>
      </View>

      {cadena.previasIndirectas.length > 0 && (
        <>
          {desplegar(verAntes, () => setVerAntes(v => !v), 'Ver también las previas de esas', cadena.previasIndirectas.length)}
          {verAntes && filas(cadena.previasIndirectas)}
        </>
      )}
      {(cadena.previas.length > 0 || !pide) && titulo(pide ? 'Necesita tener antes' : 'No pide previas')}
      {filas(cadena.previas, pideALaVez)}
      {opciones.map((g, i) => (
        <View key={i}>
          {titulo(`${cadena.previas.length > 0 || i > 0 ? 'Y' : 'Necesita'} ${g.juntas.length > 0 ? 'una de estas dos opciones' : 'al menos una de estas'}`)}
          <View style={{ borderWidth: 1, borderStyle: 'dashed', borderColor: tema.borde, borderRadius: 10, padding: 6, paddingBottom: 0 }}>
            {g.juntas.length > 0 && (
              <>
                {filas(g.juntas.slice(0, 1), pideALaVez)}
                <Text style={{ color: tema.textoSecundario, fontSize: 12, textAlign: 'center', marginBottom: 6 }}>y</Text>
                {filas(g.juntas.slice(1), pideALaVez)}
                <Text style={{ color: tema.textoSecundario, fontSize: 12, textAlign: 'center', marginBottom: 6 }}>— o solo —</Text>
              </>
            )}
            {filas(g.sueltas, pideALaVez)}
          </View>
        </View>
      ))}
      {pide && union}
      <MateriaCentral
        materia={materia}
        config={config}
        detalle={[
          materia.creditosNecesarios > 0 ? `Pide ${creditosTxt(materia.creditosNecesarios)}` : '',
          ...(materia.creditosPorTipo ?? []).map(m => `Pide ${creditosTxt(m.creditos)} de ${textoTipos(m.tipos)}`),
        ].filter(Boolean).join('\n')}
      />
      {cadena.habilita.length > 0 && union}
      {titulo(cadena.habilita.length > 0 ? 'Habilita directamente' : 'No es previa de ninguna')}
      {filas(cadena.habilita, m => esALaVez(m, materia.numero))}
      {cadena.habilitaIndirectas.length > 0 && (
        <>
          {desplegar(verDespues, () => setVerDespues(v => !v), 'Ver lo que se abre más adelante', cadena.habilitaIndirectas.length)}
          {verDespues && filas(cadena.habilitaIndirectas)}
        </>
      )}
    </View>
  );
}
