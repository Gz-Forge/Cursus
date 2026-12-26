/** Contraste entre colores (WCAG): 1 = iguales, 21 = negro sobre blanco. */
const RE = /^#[0-9a-f]{6}$/i;

function luminancia(hex: string): number {
  const [r, g, b] = [1, 3, 5].map(i => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contraste(a: string, b: string): number {
  if (!RE.test(a) || !RE.test(b)) return 21;
  const [x, y] = [luminancia(a), luminancia(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/**
 * Color del texto sobre un `fondo` de color: blanco, salvo que no se lea (amarillo, celeste…).
 * Con letra chica conviene pedir más contraste: `minimo` 3.
 */
export function textoSobre(fondo: string, minimo = 2.5): string {
  return contraste('#FFFFFF', fondo) < minimo ? '#121212' : '#FFFFFF';
}

/** El mismo color, aclarado u oscurecido lo justo para leerse sobre `fondo` (contraste `minimo` o más). */
export function legibleSobre(color: string, fondo: string, minimo = 3): string {
  if (!RE.test(color) || !RE.test(fondo)) return color;
  const hacia = luminancia(fondo) < 0.18 ? 255 : 0;
  let c = color;
  for (let k = 1; k <= 20 && contraste(c, fondo) < minimo; k++) {
    c = `#${[1, 3, 5].map(i => {
      const v = parseInt(color.slice(i, i + 2), 16);
      return Math.round(v + (hacia - v) * (k / 20)).toString(16).padStart(2, '0');
    }).join('')}`.toUpperCase();
  }
  return c;
}

/** true si sobre ese fondo se lee mejor el negro que el blanco. */
export const esClaro = (fondo: string): boolean => contraste('#000000', fondo) > contraste('#FFFFFF', fondo);

/** Riel de un interruptor apagado: el borde del tema, oscurecido si la bolita blanca se perdía encima. */
export const rielApagado = (borde: string): string => legibleSobre(borde, '#FFFFFF', 1.8);

/** Verde de "está bien" en texto, oscurecido lo justo sobre los fondos claros. */
export const verdeBien = (fondo: string): string => legibleSobre('#4CAF50', fondo, 4.5);

/** Naranja de los avisos en texto chico, oscurecido lo justo sobre los fondos claros. */
export const naranjaAviso = (fondo: string): string => legibleSobre('#FF9800', fondo, 4.5);
