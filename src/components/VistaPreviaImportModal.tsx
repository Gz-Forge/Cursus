import React, { useMemo, useRef } from 'react';
import { View, Text, TouchableOpacity, ScrollView } from 'react-native';
import { Modal } from './ModalApp';
import { useTema } from '../theme/ThemeContext';
import { BloqueHorario } from '../types';
import { resumenImportacion } from '../utils/bloquesLote';
import { inicioSemana, encabezadoSemana, fechaCorta, fechaLarga, PrimerDia } from '../utils/calendario';
import { fmtMin } from '../utils/horarioSelector';
import { estadoA11y } from '../utils/estadoA11y';
import { contar } from '../utils/cantidad';
import type { CambiosHorario } from '../utils/archivoHorario';

interface Props {
  /** null = cerrado */
  bloques: BloqueHorario[] | null;
  etiquetaTipo: (t: string) => string;
  primerDia?: PrimerDia;
  /** Aclaración debajo de las fechas. */
  nota?: string;
  /** De un archivo de Cursus: de qué materia es cada clase y qué evaluaciones trae. */
  cambios?: CambiosHorario | null;
  onImportar: (bloques: BloqueHorario[]) => void;
  onCancelar: () => void;
}

/**
 * Punto 75: antes de importar bloques (JSON o calendario) se muestra cuántos se crean y cuáles.
 */
export function VistaPreviaImportModal(props: Props) {
  const { etiquetaTipo, primerDia = 'lunes', onImportar, onCancelar } = props;
  const tema = useTema();
  // Mientras se cierra sigue mostrando lo último: vacía, decía que no había nada para importar.
  const ultimo = useRef(props);
  if (props.bloques) ultimo.current = props;
  const { bloques, nota, cambios } = ultimo.current;
  const r = useMemo(() => resumenImportacion(bloques ?? [], i => inicioSemana(i, primerDia)), [bloques, primerDia]);
  const evaluaciones = cambios?.evaluaciones ?? [];
  const completadas = cambios?.completadas ?? 0;
  const nuevos = [
    r.cantidad > 0 && contar(r.cantidad, 'bloque', 'bloques'),
    evaluaciones.length > 0 && contar(evaluaciones.length, 'evaluación', 'evaluaciones'),
  ].filter(Boolean).join(' y ');
  const uno = r.cantidad + evaluaciones.length === 1;
  const hayAlgo = nuevos !== '' || completadas > 0;

  return (
    <Modal visible={props.bloques !== null} transparent animationType="fade" onRequestClose={onCancelar}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center', padding: 16 }}>
        <View style={{ backgroundColor: tema.superficie, borderRadius: 16, padding: 18, width: '100%', maxWidth: 440, maxHeight: '88%' }}>
          <Text style={{ color: tema.texto, fontSize: 16, fontWeight: '700' }}>
            {nuevos ? `${uno ? 'Se va' : 'Se van'} a crear ${nuevos}` : hayAlgo ? 'Se van a actualizar datos' : 'No hay bloques para importar'}
          </Text>
          {r.desde && r.hasta && (
            <Text style={{ color: tema.textoSecundario, fontSize: 12, marginTop: 4 }}>
              Del {fechaCorta(r.desde)} al {fechaCorta(r.hasta)} · {r.semanas} {r.semanas === 1 ? 'semana' : 'semanas'}
            </Text>
          )}
          {completadas > 0 && (
            <Text style={{ color: tema.textoSecundario, fontSize: 12, marginTop: 2 }}>
              {completadas === 1 ? 'Se actualiza 1 que ya tenías.' : `Se actualizan ${completadas} que ya tenías.`}
            </Text>
          )}
          {nota && hayAlgo && <Text style={{ color: tema.textoSecundario, fontSize: 12, marginTop: 2 }}>{nota}</Text>}
          <ScrollView style={{ flexGrow: 0, marginTop: 12 }}>
            {r.ordenados.map((b, i) => {
              const titulo = encabezadoSemana(b.fecha, r.ordenados[i - 1]?.fecha, i === 0, primerDia);
              return (
                <React.Fragment key={b.id}>
                  {titulo && !titulo.endsWith('(sigue)') && (
                    <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 12, fontWeight: '700', marginTop: i > 0 ? 8 : 0, marginBottom: 4 }}>{titulo}</Text>
                  )}
                  <View style={{ backgroundColor: tema.tarjeta, borderRadius: 8, paddingVertical: 7, paddingHorizontal: 10, marginBottom: 3 }}>
                    <Text style={{ color: tema.texto, fontSize: 13 }}>
                      {fechaLarga(b.fecha)}  {fmtMin(b.horaInicio)}–{fmtMin(b.horaFin)}
                    </Text>
                    <Text style={{ color: tema.textoSecundario, fontSize: 11 }}>
                      {cambios?.materiaDe[b.id] ? `${cambios.materiaDe[b.id]} · ` : ''}{etiquetaTipo(b.tipo)}{b.salon ? ` · ${b.salon}` : ''}
                    </Text>
                  </View>
                </React.Fragment>
              );
            })}
            {evaluaciones.length > 0 && (
              <Text style={{ color: tema.acentoTexto ?? tema.acento, fontSize: 12, fontWeight: '700', marginTop: r.cantidad > 0 ? 8 : 0, marginBottom: 4 }}>Evaluaciones</Text>
            )}
            {evaluaciones.map(e => (
              <View key={e.id} style={{ backgroundColor: tema.tarjeta, borderRadius: 8, paddingVertical: 7, paddingHorizontal: 10, marginBottom: 3 }}>
                <Text style={{ color: tema.texto, fontSize: 13 }}>
                  {fechaLarga(e.fecha)}{e.hora !== undefined ? `  ${fmtMin(e.hora)}${e.horaFin !== undefined ? `–${fmtMin(e.horaFin)}` : ''}` : ''}
                </Text>
                <Text style={{ color: tema.textoSecundario, fontSize: 11 }}>{e.materia} · {e.nombre}{e.salon ? ` · ${e.salon}` : ''}</Text>
              </View>
            ))}
          </ScrollView>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
            <TouchableOpacity onPress={onCancelar} accessibilityRole="button" style={{ flex: 1, padding: 12, borderRadius: 10, alignItems: 'center', backgroundColor: tema.tarjeta }}>
              <Text style={{ color: tema.texto, fontWeight: '600' }}>Cancelar</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => props.bloques && onImportar(props.bloques)}
              disabled={!hayAlgo}
              accessibilityRole="button"
              {...estadoA11y({ disabled: !hayAlgo })}
              style={{ flex: 1, padding: 12, borderRadius: 10, alignItems: 'center', backgroundColor: hayAlgo ? (tema.acentoFondo ?? tema.acento) : tema.tarjeta }}
            >
              <Text style={{ color: hayAlgo ? tema.sobreAcento : tema.textoSecundario, fontWeight: '700' }}>Importar</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}
