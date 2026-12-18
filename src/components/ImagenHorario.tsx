import React from 'react';
import { G, Line, Rect, Text } from 'react-native-svg';
import { Tema } from '../theme/colors';
import { ALTO_DIAS, ALTO_PIE, ALTO_TITULO, ANCHO_IMAGEN, COL_HORAS, DatosImagenHorario, MARGEN } from '../utils/imagenHorario';
import { FUENTE_SVG } from './CompartirImagenModal';

/** El horario semanal completo, para compartir. Va dentro de un <Svg>. */
export function ImagenHorario({ datos, subtitulo, tema }: { datos: DatosImagenHorario; subtitulo: string; tema: Tema }) {
  const acento = tema.acentoTexto ?? tema.acento;
  const fin = datos.alto - ALTO_PIE;
  return (
    <G fontFamily={FUENTE_SVG}>
      <Rect x={0} y={0} width={ANCHO_IMAGEN} height={datos.alto} fill={tema.fondo} />
      <Text x={MARGEN} y={78} fontSize={50} fontWeight="bold" fill={tema.texto} fontFamily={FUENTE_SVG}>Mi horario</Text>
      <Text x={MARGEN} y={120} fontSize={28} fill={tema.textoSecundario} fontFamily={FUENTE_SVG}>{subtitulo}</Text>

      {datos.horas.map(h => (
        <G key={h.hora}>
          <Line x1={MARGEN + COL_HORAS} y1={h.y} x2={ANCHO_IMAGEN - MARGEN} y2={h.y} stroke={tema.borde} strokeWidth={1.5} />
          <Text x={MARGEN + COL_HORAS - 12} y={h.y + 7} fontSize={20} textAnchor="end" fill={tema.textoSecundario} fontFamily={FUENTE_SVG}>{h.hora}</Text>
        </G>
      ))}
      {datos.dias.map(d => (
        <G key={d.fecha}>
          <Line x1={d.x} y1={ALTO_TITULO + ALTO_DIAS} x2={d.x} y2={fin} stroke={tema.borde} strokeWidth={1.5} />
          <Text x={d.x + d.ancho / 2} y={ALTO_TITULO + 42} fontSize={26} fontWeight="bold" textAnchor="middle" fill={acento} fontFamily={FUENTE_SVG}>
            {`${d.nombre} ${d.numero}`}
          </Text>
        </G>
      ))}
      {datos.bloques.map(b => (
        <G key={b.id}>
          <Rect x={b.x} y={b.y} width={b.ancho} height={b.alto} rx={8} fill={b.fondo} />
          {b.textos.map((t, i) => (
            <Text key={i} x={b.x + 8} y={b.y + t.y} fontSize={t.letra} fontWeight={t.negrita ? 'bold' : 'normal'} fill={b.color} fontFamily={FUENTE_SVG}>
              {t.texto}
            </Text>
          ))}
        </G>
      ))}
      <Text x={ANCHO_IMAGEN - MARGEN} y={datos.alto - 26} fontSize={22} textAnchor="end" fill={tema.textoSecundario} fontFamily={FUENTE_SVG}>Hecho con Cursus</Text>
    </G>
  );
}
