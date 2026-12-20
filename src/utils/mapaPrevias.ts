import { Materia } from '../types';
import { esALaVez, GrupoPrevias, leerGrupos, todasLasPrevias } from './previas';

/** Cálculos del Mapa de previas. Funciones puras: toleran previas circulares y números que no existen. */

type Nodo = Pick<Materia, 'id' | 'numero' | 'previasNecesarias' | 'previasOpciones' | 'previasSimultaneas'>;

export interface Cadena<T> {
  previas: T[];
  previasIndirectas: T[];
  habilita: T[];
  habilitaIndirectas: T[];
  /** Grupos de opciones que pide la materia. Solo está si hay. */
  opciones?: GrupoPrevias<T>[];
  /** De `habilita`, las que la aceptan como opción y no como previa obligatoria. Solo está si hay. */
  habilitaComoOpcion?: T[];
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

/** Busca materias por número: sin repetidos, sin las que no existen y sin la propia. */
function buscador<T extends Nodo>(materias: T[]): (m: T, numeros: number[]) => T[] {
  const indice = new Map(materias.map(m => [m.numero, m]));
  return (m, numeros) => [...new Set(numeros)].map(n => indice.get(n)).filter((p): p is T => p !== undefined && p !== m);
}

/** Lo que una materia pide antes y lo que habilita después, separando lo directo de lo indirecto. */
export function cadenaDe<T extends Nodo>(materias: T[], id: string): Cadena<T> | null {
  const materia = materias.find(m => m.id === id);
  if (!materia) return null;
  const buscar = buscador(materias);
  const previas = (m: T) => buscar(m, todasLasPrevias(m));
  const habilitadas = new Map<T, T[]>();
  for (const m of materias) for (const p of previas(m)) habilitadas.set(p, [...(habilitadas.get(p) ?? []), m]);
  const habilita = (m: T) => [...(habilitadas.get(m) ?? [])];

  const directasAntes = new Set(previas(materia));
  const directasDespues = new Set(habilita(materia));
  const opciones = leerGrupos(materia.previasOpciones)
    .map(g => ({ juntas: buscar(materia, g.juntas), sueltas: porNumero(buscar(materia, g.sueltas)) }))
    .filter(g => g.juntas.length + g.sueltas.length > 0);
  const comoOpcion = porNumero(directasDespues).filter(m => !m.previasNecesarias.includes(materia.numero));
  return {
    previas: porNumero(buscar(materia, materia.previasNecesarias)),
    ...(opciones.length > 0 ? { opciones } : {}),
    ...(comoOpcion.length > 0 ? { habilitaComoOpcion: comoOpcion } : {}),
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
  /** Para las que se eligieron de un grupo: con qué otras opciones (una materia, o dos juntas) se cumple. Solo está si hay. */
  alternativas?: Map<string, T[][]>;
  /** Las que faltan pero se pueden cursar junto con la materia: no están en `etapas` ni en `faltan`. Solo está si hay. */
  aLaVez?: T[];
}

/**
 * Qué falta cumplir, y en qué orden, para poder cursar una materia. Mira solo las previas.
 * De cada grupo sin cumplir cuenta una sola opción: la que suma menos materias pendientes.
 * `cursada` (ver `cumpleALaVez`) vale solo para las previas que se pueden cursar a la vez.
 */
export function caminoA<T extends Nodo>(
  materias: T[], id: string, cumplida: (m: T) => boolean, cursada: (m: T) => boolean = () => false,
): Camino<T> | null {
  const meta = materias.find(m => m.id === id);
  if (!meta) return null;
  const buscar = buscador(materias);
  /** ¿`p` ya le alcanza a `m`? */
  const alcanza = (m: T, p: T) => cumplida(p) || (esALaVez(m, p.numero) && cursada(p));
  const comunes = (m: T) => buscar(m, m.previasNecesarias).filter(p => cumplida(p) || !alcanza(m, p));
  const alternativas = new Map<string, T[][]>();
  const elegidas = new Map<T, T[]>();
  const sinCumplidas = (vecinos: (m: T) => T[]) => (m: T) => (m !== meta && cumplida(m) ? [] : vecinos(m));
  const obligadas = new Set([...alcanzar(meta, sinCumplidas(comunes))].filter(m => !cumplida(m)));
  const enCurso = new Set<T>();

  /** Opciones elegidas para los grupos de `m` que siguen sin cumplir. */
  const elegir = (m: T): T[] => {
    const hecha = elegidas.get(m);
    if (hecha) return hecha;
    if (enCurso.has(m)) return [];
    enCurso.add(m);
    const picks: T[] = [];
    /** Cuántas materias suma una opción, sin contar lo cumplido ni lo que igual hay que hacer. */
    const costo = (opcion: T[]) => {
      if (opcion.some(o => enCurso.has(o))) return Infinity;
      const suma = new Set(opcion);
      for (const o of opcion) for (const x of alcanzar(o, sinCumplidas(y => [...comunes(y), ...elegir(y)]))) suma.add(x);
      return [...suma].filter(x => !cumplida(x) && !obligadas.has(x) && !picks.includes(x)).length;
    };
    for (const g of leerGrupos(m.previasOpciones)) {
      const juntas = buscar(m, g.juntas);
      const opciones = [
        ...(juntas.length === 2 ? [juntas] : []),
        ...porNumero(buscar(m, g.sueltas)).map(o => [o]),
      ];
      if (opciones.length === 0 || opciones.some(o => o.every(p => alcanza(m, p)))) continue;
      const pick = opciones.map(o => ({ o, c: costo(o) })).reduce((a, b) => (b.c < a.c ? b : a)).o;
      const otras = opciones.filter(o => o !== pick);
      for (const p of pick) {
        if (alcanza(m, p)) continue;
        if (!picks.includes(p)) picks.push(p);
        // Si otra materia la pide sí o sí, no hay nada para elegir.
        if (!obligadas.has(p) && otras.length > 0) alternativas.set(p.id, [...(alternativas.get(p.id) ?? []), ...otras]);
      }
    }
    enCurso.delete(m);
    elegidas.set(m, picks);
    return picks;
  };
  const opcionesCumplidas = (m: T) => buscar(m, (m.previasOpciones ?? []).flat()).filter(cumplida);
  const previas = (m: T) => [...new Set([...comunes(m), ...opcionesCumplidas(m), ...elegir(m)])];
  // Las previas de una materia ya cumplida no hacen falta.
  let pendientes = [...alcanzar(meta, m => (m !== meta && cumplida(m) ? [] : previas(m)))].filter(m => !cumplida(m));
  // Las que solo hacen falta "a la vez" que la meta (o que otra de estas) no van antes.
  let juntas = new Set(pendientes);
  for (let antes = -1; antes !== juntas.size;) {
    antes = juntas.size;
    juntas = new Set([...juntas].filter(p => [meta, ...pendientes].every(m =>
      m === p || !previas(m).includes(p) || (esALaVez(m, p.numero) && (m === meta || juntas.has(m))))));
  }
  pendientes = pendientes.filter(m => !juntas.has(m));
  const faltan = pendientes.length;
  const yaCumplidas = [...alcanzar(meta, previas)].filter(cumplida).length;
  const etapas: T[][] = [];
  let circular = false;
  while (pendientes.length > 0) {
    const faltantes = new Set(pendientes);
    let etapa = pendientes.filter(m => previas(m).every(p => !faltantes.has(p) || esALaVez(m, p.numero)));
    // Una previa "a la vez" puede ir en la misma etapa, pero no en una posterior.
    for (let antes = -1; antes !== etapa.length;) {
      antes = etapa.length;
      const enEtapa = new Set(etapa);
      etapa = etapa.filter(m => previas(m).every(p => !faltantes.has(p) || enEtapa.has(p)));
    }
    if (etapa.length === 0) { etapa = pendientes; circular = true; }
    etapas.push(porNumero(etapa));
    const hechas = new Set(etapa);
    pendientes = pendientes.filter(m => !hechas.has(m));
  }
  const enCamino = new Map([...alternativas].filter(([idM]) => [...juntas, ...etapas.flat()].some(m => m.id === idM)));
  return { etapas, faltan, yaCumplidas, circular, ...(enCamino.size > 0 ? { alternativas: enCamino } : {}), ...(juntas.size > 0 ? { aLaVez: porNumero(juntas) } : {}) };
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
