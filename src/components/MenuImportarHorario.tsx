import React, { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useAlert } from '../contexts/AlertContext';
import { useTema } from '../theme/ThemeContext';
import { EXTENSIONES_HORARIO, FORMATOS_HORARIO } from '../utils/archivoHorario';
import { copiarConAviso } from '../utils/copiar';
import { estadoA11y } from '../utils/estadoA11y';
import { compartirArchivo, generarEjemploCSV, generarEjemploJSONMateria, leerArchivo } from '../utils/horarioImportExport';
import { ZonaArchivo } from './ZonaArchivo';

interface Props {
  onTexto: () => void;
  /** El contenido del archivo elegido o soltado. */
  onArchivo: (texto: string) => void;
  onCancelar: () => void;
}

const COLUMNAS = [
  ['Fecha', '15/03/2026 o 2026-03-15'],
  ['Hora inicio', '08:00'],
  ['Hora fin', '10:00'],
  ['Tipo (opcional)', 'Teorica, Practica, Parcial u Otro'],
  ['Salón (opcional)', 'Aula 3'],
];

/** Las dos formas de importar un horario, iguales en Horarios y dentro de la materia. */
export function MenuImportarHorario({ onTexto, onArchivo, onCancelar }: Props) {
  const tema = useTema();
  const { showAlert } = useAlert();
  const [ayuda, setAyuda] = useState(false);

  const elegir = async () => {
    try {
      const texto = await leerArchivo(['*/*']);
      if (texto) onArchivo(texto);
    } catch (e: any) { showAlert('No se pudo abrir el archivo', e.message); }
  };
  const descargar = async (nombre: string, contenido: string, tipo: string) => {
    try { await compartirArchivo(nombre, contenido, tipo); } catch (e: any) { showAlert('Error al descargar ejemplo', e.message); }
  };
  const acento = tema.acentoTexto ?? tema.acento;

  return (
    <View>
      <TouchableOpacity accessibilityRole="button" onPress={onTexto}
        style={{ padding: 14, backgroundColor: tema.tarjeta, borderRadius: 10, marginBottom: 10 }}>
        <Text style={{ color: tema.texto, fontWeight: '600', fontSize: 14 }}>Pegar texto</Text>
        <Text style={{ color: tema.textoSecundario, fontSize: 12 }}>Filas de Excel o Google Sheets, o lo que copiaste de Cursus</Text>
      </TouchableOpacity>
      <ZonaArchivo compacta extensiones={EXTENSIONES_HORARIO} detalle={FORMATOS_HORARIO} etiquetaBoton="Elegir archivo" onElegir={elegir} onArchivo={onArchivo} />

      <TouchableOpacity accessibilityRole="button" {...estadoA11y({ expanded: ayuda })} onPress={() => setAyuda(v => !v)}
        style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 12 }}>
        <Text style={{ color: acento, fontSize: 12 }}>¿Cómo armar una tabla?</Text>
        <Text style={{ color: acento }}>{ayuda ? '▲' : '▼'}</Text>
      </TouchableOpacity>
      {ayuda && (
        <View style={{ backgroundColor: tema.tarjeta, borderRadius: 8, padding: 10, marginBottom: 10 }}>
          <Text style={{ color: tema.texto, fontSize: 12, marginBottom: 6 }}>Una clase por fila, con estas columnas en orden:</Text>
          {COLUMNAS.map(([nombre, ejemplo]) => (
            <View key={nombre} style={{ flexDirection: 'row', gap: 8, marginBottom: 3 }}>
              <Text style={{ color: tema.texto, fontSize: 11, fontWeight: '600', width: 96 }}>{nombre}</Text>
              <Text style={{ color: tema.textoSecundario, fontSize: 11, flex: 1 }}>{ejemplo}</Text>
            </View>
          ))}
          {([
            ['.csv', 'ejemplo_horario.csv', generarEjemploCSV, 'text/csv'],
            ['.json', 'ejemplo_horario.json', generarEjemploJSONMateria, 'application/json'],
          ] as const).map(([ext, nombre, generar, tipo]) => (
            <View key={ext} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }}>
              <Text style={{ color: tema.textoSecundario, fontSize: 11, flex: 1 }}>Ejemplo {ext}</Text>
              {([['Descargar', () => descargar(nombre, generar(), tipo)], ['Copiar', () => copiarConAviso(generar())]] as const).map(([accion, hacer]) => (
                <TouchableOpacity key={accion} accessibilityRole="button" accessibilityLabel={`${accion} ejemplo ${ext}`} onPress={hacer}
                  style={{ backgroundColor: tema.fondo, borderRadius: 6, paddingVertical: 7, paddingHorizontal: 12, borderWidth: 1, borderColor: tema.acentoLineas ?? tema.acento }}>
                  <Text style={{ color: acento, fontSize: 11, fontWeight: '600' }}>{accion}</Text>
                </TouchableOpacity>
              ))}
            </View>
          ))}
        </View>
      )}

      <TouchableOpacity accessibilityRole="button" onPress={onCancelar} style={{ padding: 12, backgroundColor: tema.tarjeta, borderRadius: 8, alignItems: 'center' }}>
        <Text style={{ color: tema.textoSecundario }}>Cancelar</Text>
      </TouchableOpacity>
    </View>
  );
}
