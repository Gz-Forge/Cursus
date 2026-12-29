import { sinInvisibles } from './texto';

/** El texto de un SVG no se corta solo: se estima el ancho de cada letra para partirlo en renglones. */
function anchoLetra(c: string): number {
  if (/[ilj.,:;'|!¡íì ()]/.test(c)) return 0.32;
  if (/[mwMW@%]/.test(c)) return 0.92;
  if (/[A-ZÁÉÍÓÚÑÜ]/.test(c)) return 0.68;
  return /[\x20-\xff]/.test(c) ? 0.55 : 1;
}

export function anchoTexto(texto: string, letra: number, negrita = false): number {
  return [...texto].reduce((a, c) => a + anchoLetra(c), 0) * letra * (negrita ? 1.06 : 1);
}

/** Parte `texto` en hasta `maxLineas` renglones que entren en `ancho`; si no alcanza, termina en "…". */
export function recortarLineas(texto: string, ancho: number, letra: number, maxLineas: number, negrita = false): string[] {
  const entra = (t: string) => anchoTexto(t, letra, negrita) <= ancho;
  const cortar = (t: string) => {
    let letras = [...t];
    while (letras.length > 1 && !entra(`${letras.join('').trimEnd()}…`)) letras = letras.slice(0, -1);
    return `${letras.join('').trimEnd()}…`;
  };
  // Con un carácter de control la imagen no se puede crear.
  const palabras = sinInvisibles(texto).trim().split(/\s+/).filter(Boolean);
  const lineas: string[] = [];
  while (palabras.length > 0) {
    if (lineas.length === maxLineas - 1) {
      const resto = palabras.join(' ');
      lineas.push(entra(resto) ? resto : cortar(resto));
      break;
    }
    let linea = palabras.shift()!;
    if (!entra(linea)) {
      // Palabra más larga que el renglón: se parte con guion y sigue abajo.
      // Una de dos letras va entera: partida dejaba un guion suelto y un renglón vacío.
      let letras = [...linea].slice(0, -1);
      if (letras.length < 2) { lineas.push(linea); continue; }
      while (letras.length > 2 && !entra(`${letras.join('')}-`)) letras = letras.slice(0, -1);
      lineas.push(`${letras.join('')}-`);
      palabras.unshift([...linea].slice(letras.length).join(''));
      continue;
    }
    while (palabras.length > 0 && entra(`${linea} ${palabras[0]}`)) linea += ` ${palabras.shift()}`;
    lineas.push(linea);
  }
  return lineas;
}
