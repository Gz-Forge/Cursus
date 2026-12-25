import { temaOscuro, Tema, hexValido, hexOpcional, HEX_RE } from './colors';
import { legibleSobre, textoSobre } from './contraste';
import { ColoresSemestres, TemaPersonalizado } from '../types';

const NOMBRES: Record<string, string> = {
  fondo: 'Fondo', tarjeta: 'Tarjeta / panel', superficie: 'Barras y ventanas', texto: 'Texto principal',
  textoSecundario: 'Texto secundario', borde: 'Borde / separador', acento: 'Acento base', acentoTexto: 'Texto (acento)',
  acentoFondo: 'Rellenos', acentoLineas: 'Líneas', acentoGraficos: 'Gráficos', colorLabelsTab: 'Labels tab bar',
};
const OBLIGATORIOS = ['fondo', 'tarjeta', 'texto', 'textoSecundario', 'acento', 'borde'];

/** Nombres de los colores a medio escribir. Vacío vale en los opcionales: usan el general. */
export function coloresInvalidos(p: TemaPersonalizado): string[] {
  const mal: string[] = [];
  const revisar = (o: object | undefined, donde: string, obligatorios: string[] = []) => {
    for (const [k, nombre] of Object.entries(NOMBRES)) {
      const v = (o as Record<string, unknown> | undefined)?.[k];
      if (obligatorios.includes(k) ? !HEX_RE.test(String(v)) : !!v && !HEX_RE.test(String(v))) mal.push(nombre + donde);
    }
  };
  revisar(p, '', OBLIGATORIOS);
  revisar(p.coloresCarrera, ' de Carrera');
  revisar(p.coloresHorario, ' de Horarios');
  revisar(p.coloresMetricas, ' de Métricas');
  revisar(p.coloresConfig, ' de Ajustes');
  for (const [f, donde] of [[p.fondoCarrera, 'Carrera'], [p.fondoHorario, 'Horarios'], [p.fondoMetricas, 'Métricas'], [p.fondoConfig, 'Ajustes']] as const) {
    if (f?.tipo === 'color' && f.valor && !HEX_RE.test(f.valor)) mal.push(`Color de fondo de ${donde}`);
  }
  const cs = p.coloresSemestres;
  if (cs?.modo === 'unico' && cs.colorUnico && !HEX_RE.test(cs.colorUnico)) mal.push('Color único de semestres');
  if (cs?.modo === 'por_semestre') {
    for (const [s, v] of Object.entries(cs.porSemestre ?? {})) if (v && !HEX_RE.test(v)) mal.push(`Color del semestre ${s}`);
  }
  return mal;
}

/** Color del semestre `sem` (posición `i`): el elegido o el de fábrica, ajustado para leerse sobre `fondo`. */
export function colorSemestre(cs: ColoresSemestres | undefined, sem: number, i: number, paleta: string[], fondo: string): string {
  const deFabrica = legibleSobre(paleta[i % paleta.length], fondo);
  if (cs?.modo === 'unico') return hexOpcional(cs.colorUnico) ?? legibleSobre(paleta[0], fondo);
  if (cs?.modo === 'por_semestre') return hexOpcional(cs.porSemestre?.[String(sem)]) ?? deFabrica;
  return deFabrica;
}

/** Colores del tema personalizado validados (sin JSX: se puede probar con jest). */
export function sanitizarTema(p: TemaPersonalizado): Tema {
  const fondo = hexValido(p.fondo, temaOscuro.fondo);
  const acento = hexValido(p.acento, temaOscuro.acento);
  return {
    ...temaOscuro,
    fondo,
    // Barras de arriba y ventanas: si el tema no lo define, igual que el fondo (como en la vista previa del editor).
    superficie:      hexOpcional(p.superficie) ?? fondo,
    tarjeta:         hexValido(p.tarjeta,         temaOscuro.tarjeta),
    texto:           hexValido(p.texto,           temaOscuro.texto),
    textoSecundario: hexValido(p.textoSecundario, temaOscuro.textoSecundario),
    acento,
    sobreAcento:     textoSobre(hexOpcional(p.acentoFondo) ?? acento),
    borde:           hexValido(p.borde,           temaOscuro.borde),
    acentoTexto:    hexOpcional(p.acentoTexto),
    acentoFondo:    hexOpcional(p.acentoFondo),
    acentoLineas:   hexOpcional(p.acentoLineas),
    acentoGraficos: hexOpcional(p.acentoGraficos),
  };
}
