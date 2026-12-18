/** Cuentas de la ventana flotante. Funciones puras, en coordenadas de la capa que la dibuja. */
export interface Caja { x: number; y: number; ancho: number; alto: number }

export interface Espacio {
  /** Alto disponible, sin lo que ocupa el teclado. */
  alto: number;
  arriba: number;
  abajo: number;
}

const AIRE = 12;

/**
 * Dónde poner la ventana para no tapar `elemento`: donde haya más lugar, prefiriendo abajo.
 * `arribaPrimero`: sobre una hoja que sube desde abajo, para no tapar el resto de sus opciones.
 */
export function topVentana(espacio: Espacio, altoVentana: number, elemento: Caja | null, arribaPrimero = false): number {
  const minimo = espacio.arriba + AIRE;
  const pegadaAbajo = Math.max(minimo, espacio.alto - espacio.abajo - AIRE - altoVentana);
  if (!elemento) return arribaPrimero ? minimo : pegadaAbajo;
  const libreAbajo = espacio.alto - espacio.abajo - (elemento.y + elemento.alto);
  const libreArriba = elemento.y - espacio.arriba;
  const necesita = altoVentana + AIRE * 2;
  if (arribaPrimero && libreArriba >= necesita) return minimo;
  if (libreAbajo >= necesita) return pegadaAbajo;
  // Pegada al borde de arriba, o justo encima del elemento si está cerca.
  if (libreArriba >= necesita) return minimo;
  // Un elemento más alto que la pantalla (el mapa, la grilla): se deja libre su parte de arriba.
  return libreAbajo >= libreArriba || elemento.alto > espacio.alto / 2 ? pegadaAbajo : minimo;
}

/** Si el elemento quedó fuera de la vista, hacia dónde hay que deslizar. */
export function dondeEsta(espacio: Espacio, e: Caja, fija: boolean): 'visible' | 'arriba' | 'abajo' {
  if (fija) return 'visible';
  const desde = espacio.arriba + 56;
  const hasta = espacio.alto - espacio.abajo - 40;
  if (e.y >= hasta) return 'abajo';
  if (e.y + e.alto <= desde) return 'arriba';
  return 'visible';
}

/** El borde se recorta a la capa, para que un elemento más grande que la pantalla se siga viendo marcado. */
export function marco(e: Caja, anchoCapa: number, espacio: Espacio): Caja {
  const x = Math.max(2, e.x - 4);
  const y = Math.max(espacio.arriba + 2, e.y - 4);
  return {
    x, y,
    ancho: Math.min(anchoCapa - 2, e.x + e.ancho + 4) - x,
    alto: Math.max(8, Math.min(espacio.alto - espacio.abajo - 2, e.y + e.alto + 4) - y),
  };
}
