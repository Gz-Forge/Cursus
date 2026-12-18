import React from 'react';
import { Circle, G, Rect, Text } from 'react-native-svg';
import { Tema } from '../theme/colors';
import { DatosAvance } from '../utils/avanceCarrera';
import { FUENTE_SVG } from './CompartirImagenModal';

export const LADO_AVANCE = 1080;

/** El avance de la carrera, para compartir. Va dentro de un <Svg>. */
export function ImagenAvance({ datos, conPromedio, tema }: { datos: DatosAvance; conPromedio: boolean; tema: Tema }) {
  const r = 210;
  const cy = 440;
  const vuelta = 2 * Math.PI * r;
  const cifras = [
    ...datos.cifras,
    ...(conPromedio && datos.promedio ? [datos.promedio] : []),
  ];
  const ancho = (LADO_AVANCE - 80) / cifras.length;
  return (
    <G>
      <Rect x={0} y={0} width={LADO_AVANCE} height={LADO_AVANCE} fill={tema.fondo} />
      <Text x={540} y={130} fontSize={56} fontWeight="bold" textAnchor="middle" fill={tema.texto} fontFamily={FUENTE_SVG}>Mi avance en la carrera</Text>
      <Circle cx={540} cy={cy} r={r} stroke={tema.borde} strokeWidth={44} fill="none" />
      {datos.pct > 0 && (
        <Circle
          cx={540} cy={cy} r={r} stroke={tema.acentoGraficos ?? tema.acento} strokeWidth={44} fill="none"
          strokeLinecap={datos.pct < 100 ? 'round' : 'butt'}
          strokeDasharray={`${vuelta} ${vuelta}`} strokeDashoffset={vuelta * (1 - Math.min(100, datos.pct) / 100)}
          transform={`rotate(-90 540 ${cy})`}
        />
      )}
      <Text x={540} y={cy + 24} fontSize={110} fontWeight="bold" textAnchor="middle" fill={tema.texto} fontFamily={FUENTE_SVG}>{`${datos.pct}%`}</Text>
      <Text x={540} y={cy + 72} fontSize={30} textAnchor="middle" fill={tema.textoSecundario} fontFamily={FUENTE_SVG}>{datos.base}</Text>
      {cifras.map((c, i) => {
        const x = 40 + i * ancho;
        return (
          <G key={c.etiqueta}>
            <Rect x={x + 10} y={760} width={ancho - 20} height={190} rx={24} fill={tema.tarjeta} stroke={tema.borde} strokeWidth={2} />
            <Text x={x + ancho / 2} y={855} fontSize={cifras.length > 2 ? 48 : 60} fontWeight="bold" textAnchor="middle" fill={tema.acentoTexto ?? tema.acento} fontFamily={FUENTE_SVG}>{c.valor}</Text>
            <Text x={x + ancho / 2} y={908} fontSize={28} textAnchor="middle" fill={tema.textoSecundario} fontFamily={FUENTE_SVG}>{c.etiqueta}</Text>
          </G>
        );
      })}
      <Text x={LADO_AVANCE - 50} y={1038} fontSize={24} textAnchor="end" fill={tema.textoSecundario} fontFamily={FUENTE_SVG}>Hecho con Cursus</Text>
    </G>
  );
}
