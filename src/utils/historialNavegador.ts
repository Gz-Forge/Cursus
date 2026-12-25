/**
 * Atrás del navegador (web): cada pantalla abierta sobre las pestañas suma una entrada al historial,
 * así Atrás vuelve a la pantalla anterior en vez de salir de Cursus.
 */
export interface HistorialWeb {
  state: any;
  pushState(estado: any, titulo: string): void;
  replaceState(estado: any, titulo: string): void;
  go(pasos: number): void;
}

export function crearSincronizador(
  historial: HistorialWeb,
  /** Cuántas pantallas hay abiertas sobre las pestañas. */
  profundidad: () => number,
  cerrar: (pantallas: number) => void,
) {
  let anotadas = 0;
  /** Movimientos hechos por la app: su aviso no es del usuario. */
  let propios = 0;
  // Al recargar con una pantalla abierta queda su marca, pero la app vuelve a empezar desde las pestañas.
  if (historial.state?.cursus) historial.replaceState({ ...historial.state, cursus: 0 }, '');

  const mover = (pasos: number) => { propios++; historial.go(pasos); };

  /** Se abrió o se cerró una pantalla desde la app. */
  const alNavegar = () => {
    const n = profundidad();
    while (anotadas < n) historial.pushState({ cursus: ++anotadas }, '');
    if (anotadas > n) {
      const pasos = n - anotadas;
      anotadas = n;
      mover(pasos);
    }
  };

  /** El usuario tocó Atrás o Adelante en el navegador. */
  const alVolver = (estado: any) => {
    if (propios > 0) { propios--; return; }
    const destino = typeof estado?.cursus === 'number' ? estado.cursus : 0;
    const n = profundidad();
    // Adelante: la pantalla ya se cerró y no se puede volver a abrir igual.
    if (destino > n) { mover(n - destino); return; }
    anotadas = destino;
    if (destino < n) {
      cerrar(n - destino);
      // Si la pantalla no se cerró (preguntó por datos sin completar), se vuelve a anotar.
      setTimeout(alNavegar, 0);
    }
  };

  return { alNavegar, alVolver };
}
