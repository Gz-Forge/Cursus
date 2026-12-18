import { Materia } from '../types';

/** Cálculos del Mapa de previas. Funciones puras: toleran previas circulares y números que no existen. */

type Nodo = Pick<Materia, 'id' | 'numero' | 'previasNecesarias'>;

export interface Cadena<T> {
  previas: T[];
  previasIndirectas: T[];
  habilita: T[];
  habilitaIndirectas: T[];
}

const porNumero = <T extends Nodo>(lista: Iterable<T>): T[] => [...lista].sort((a, b) => a.numero - b.numero);

/** Todo lo que se alcanza desde `inicio` (sin incluirlo) siguiendo `vecinos`. */
function alcanzar<T extends Nodo>(inicio: T, vecinos: (m: T) => T[]): Set<T> {
  const vistas = new Set<T>();
  const cola = vecinos(inicio);
  while (cola.length > 0) {
    const m = cola.pop()!;
    if (m === inicio || vistas.has(m)) continue;
    vistas.add(m);
    cola.push(...vecinos(m));
  }
  return vistas;
}

function previasDe<T extends Nodo>(materias: T[]): (m: T) => T[] {
  const indice = new Map(materias.map(m => [m.numero, m]));
  return m => [...new Set(m.previasNecesarias)]
    .map(n => indice.get(n))
    .filter((p): p is T => p !== undefined && p !== m);
}

/** Lo que una materia pide antes y lo que habilita después, separando lo directo de lo indirecto. */
export function cadenaDe<T extends Nodo>(materias: T[], id: string): Cadena<T> | null {
  const materia = materias.find(m => m.id === id);
  if (!materia) return null;
  const previas = previasDe(materias);
  const habilitadas = new Map<T, T[]>();
  for (const m of materias) for (const p of previas(m)) habilitadas.set(p, [...(habilitadas.get(p) ?? []), m]);
  const habilita = (m: T) => [...(habilitadas.get(m) ?? [])];

  const directasAntes = new Set(previas(materia));
  const directasDespues = new Set(habilita(materia));
  return {
    previas: porNumero(directasAntes),
    previasIndirectas: porNumero([...alcanzar(materia, previas)].filter(m => !directasAntes.has(m))),
    habilita: porNumero(directasDespues),
    habilitaIndirectas: porNumero([...alcanzar(materia, habilita)].filter(m => !directasDespues.has(m))),
  };
}

export interface Camino<T> {
  /** Materias que faltan, agrupadas: cada etapa se puede cursar cuando están cumplidas las anteriores. */
  etapas: T[][];
  faltan: number;
  yaCumplidas: number;
  /** Hay previas que se piden entre sí: esas van todas juntas en la última etapa. */
  circular: boolean;
}

/** Qué falta cumplir, y en qué orden, para poder cursar una materia. Mira solo las previas. */
export function caminoA<T extends Nodo>(materias: T[], id: string, cumplida: (m: T) => boolean): Camino<T> | null {
  const meta = materias.find(m => m.id === id);
  if (!meta) return null;
  const previas = previasDe(materias);
  // Las previas de una materia ya cumplida no hacen falta.
  let pendientes = [...alcanzar(meta, m => (m !== meta && cumplida(m) ? [] : previas(m)))].filter(m => !cumplida(m));
  const faltan = pendientes.length;
  const yaCumplidas = [...alcanzar(meta, previas)].filter(cumplida).length;
  const etapas: T[][] = [];
  let circular = false;
  while (pendientes.length > 0) {
    const faltantes = new Set(pendientes);
    let etapa = pendientes.filter(m => previas(m).every(p => !faltantes.has(p)));
    if (etapa.length === 0) { etapa = pendientes; circular = true; }
    etapas.push(porNumero(etapa));
    const hechas = new Set(etapa);
    pendientes = pendientes.filter(m => !hechas.has(m));
  }
  return { etapas, faltan, yaCumplidas, circular };
}

// ── Dibujo de la vista Completo ───────────────────────────────────────────────

export interface Caja { id: string; x: number; y: number; ancho: number; alto: number }
export interface DibujoMapa {
  cajas: Map<string, Caja>;
  semestres: { semestre: number; x: number; y: number }[];
  ancho: number;
  alto: number;
}

type NodoMapa = Nodo & Pick<Materia, 'semestre'>;

function porSemestre<T extends NodoMapa>(materias: T[]): [number, T[]][] {
  const semestres = [...new Set(materias.map(m => m.semestre))].sort((a, b) => a - b);
  return semestres.map(s => [s, porNumero(materias.filter(m => m.semestre === s))]);
}

export const CUADRO = 34;
const SEPARACION = 6;
const ENTRE_FILAS = 16;
const ETIQUETA = 30;

/** Celular: una fila por semestre; las que no entran siguen en otro renglón. */
export function dibujoFilas(materias: NodoMapa[], ancho: number): DibujoMapa {
  const porFila = Math.max(1, Math.floor((ancho - ETIQUETA + SEPARACION) / (CUADRO + SEPARACION)));
  const cajas = new Map<string, Caja>();
  const semestres: DibujoMapa['semestres'] = [];
  let y = 4;
  for (const [semestre, lista] of porSemestre(materias)) {
    semestres.push({ semestre, x: 0, y });
    lista.forEach((m, i) => cajas.set(m.id, {
      id: m.id, ancho: CUADRO, alto: CUADRO,
      x: ETIQUETA + (i % porFila) * (CUADRO + SEPARACION),
      y: y + Math.floor(i / porFila) * (CUADRO + SEPARACION),
    }));
    const renglones = Math.ceil(lista.length / porFila);
    y += renglones * (CUADRO + SEPARACION) - SEPARACION + ENTRE_FILAS;
  }
  return { cajas, semestres, ancho, alto: y };
}

const TARJETA = { ancho: 150, alto: 52, separacion: 10, entreColumnas: 34, titulo: 30 };

/** Escritorio: una columna por semestre, con los nombres. */
export function dibujoColumnas(materias: NodoMapa[]): DibujoMapa {
  const cajas = new Map<string, Caja>();
  const grupos = porSemestre(materias);
  const paso = TARJETA.alto + TARJETA.separacion;
  grupos.forEach(([, lista], col) => lista.forEach((m, i) => cajas.set(m.id, {
    id: m.id, ancho: TARJETA.ancho, alto: TARJETA.alto,
    x: 4 + col * (TARJETA.ancho + TARJETA.entreColumnas),
    y: TARJETA.titulo + i * paso,
  })));
  const maximo = Math.max(0, ...grupos.map(([, lista]) => lista.length));
  return {
    cajas,
    semestres: grupos.map(([semestre], col) => ({ semestre, x: 4 + col * (TARJETA.ancho + TARJETA.entreColumnas), y: 0 })),
    ancho: 8 + grupos.length * (TARJETA.ancho + TARJETA.entreColumnas) - TARJETA.entreColumnas,
    alto: TARJETA.titulo + maximo * paso,
  };
}

/** Curva entre dos cajas: de abajo hacia arriba en filas, de derecha a izquierda en columnas. */
export function curva(desde: Caja, hasta: Caja, columnas: boolean): string {
  if (columnas) {
    const [x1, y1, x2, y2] = [desde.x + desde.ancho, desde.y + desde.alto / 2, hasta.x, hasta.y + hasta.alto / 2];
    return `M${x1} ${y1} C${x1 + 18} ${y1} ${x2 - 18} ${y2} ${x2} ${y2}`;
  }
  const [x1, y1, x2, y2] = [desde.x + desde.ancho / 2, desde.y + desde.alto, hasta.x + hasta.ancho / 2, hasta.y];
  return `M${x1} ${y1} C${x1} ${y1 + 12} ${x2} ${y2 - 12} ${x2} ${y2}`;
}
