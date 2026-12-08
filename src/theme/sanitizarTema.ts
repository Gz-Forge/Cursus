import { temaOscuro, Tema, hexValido, hexOpcional } from './colors';
import { TemaPersonalizado } from '../types';

/** Colores del tema personalizado validados (sin JSX: se puede probar con jest). */
export function sanitizarTema(p: TemaPersonalizado): Tema {
  const fondo = hexValido(p.fondo, temaOscuro.fondo);
  return {
    ...temaOscuro,
    fondo,
    // Barras de arriba y ventanas: si el tema no lo define, igual que el fondo (como en la vista previa del editor).
    superficie:      hexOpcional(p.superficie) ?? fondo,
    tarjeta:         hexValido(p.tarjeta,         temaOscuro.tarjeta),
    texto:           hexValido(p.texto,           temaOscuro.texto),
    textoSecundario: hexValido(p.textoSecundario, temaOscuro.textoSecundario),
    acento:          hexValido(p.acento,          temaOscuro.acento),
    borde:           hexValido(p.borde,           temaOscuro.borde),
    acentoTexto:    hexOpcional(p.acentoTexto),
    acentoFondo:    hexOpcional(p.acentoFondo),
    acentoLineas:   hexOpcional(p.acentoLineas),
    acentoGraficos: hexOpcional(p.acentoGraficos),
  };
}
