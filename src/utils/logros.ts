import { Logro } from '../types';

const PESO_TIPO: Record<Logro['tipo'], number> = { carrera: 3, anio: 2, semestre: 1 };

/** Agrega un logro si no existe ya uno igual (mismo tipo y número). Devuelve un array nuevo. */
export function registrarLogro(logros: Logro[] | undefined, nuevo: Logro): Logro[] {
  const actuales = logros ?? [];
  const existe = actuales.some(l => l.tipo === nuevo.tipo && l.numero === nuevo.numero);
  return existe ? [...actuales] : [...actuales, nuevo];
}

type Hito = Pick<Logro, 'tipo' | 'numero'>;

/** Qué está completo (todo exonerado) en la carrera, para comparar antes y después de un cambio. */
export interface Avance {
  semestres: Set<number>;
  anios: Set<number>;
  /** Todo exonerado, con más de un año cargado: con menos, lo normal es que falte cargar el resto. */
  carrera: boolean;
  /** Semestre de cada materia, por id, y si está exonerada. */
  materias: Map<string, { semestre: number; exonerada: boolean }>;
}

export const anioDe = (semestre: number): number => Math.ceil(semestre / 2);

export function avanceDe(lista: { id: string; semestre: number; exonerada: boolean }[]): Avance {
  const completos = (grupo: (s: number) => number) => {
    const faltan = new Set(lista.filter(m => !m.exonerada).map(m => grupo(m.semestre)));
    return new Set(lista.map(m => grupo(m.semestre)).filter(g => !faltan.has(g)).sort((a, b) => a - b));
  };
  return {
    semestres: completos(s => s),
    anios: completos(anioDe),
    carrera: new Set(lista.map(m => anioDe(m.semestre))).size > 1 && lista.every(m => m.exonerada),
    materias: new Map(lista.map(m => [m.id, { semestre: m.semestre, exonerada: m.exonerada }])),
  };
}

/** Lo que se completó en `a` y no en `b`, si fue por exonerar una materia: borrar o mover la que faltaba no cuenta. */
function diferencia(a: Avance, b: Avance): Hito[] {
  const exoneradas = [...a.materias].filter(([id, m]) => m.exonerada && !b.materias.get(id)?.exonerada).map(([, m]) => m.semestre);
  const nuevos = (tipo: Logro['tipo'], de: Set<number>, en: Set<number>, grupo: (s: number) => number): Hito[] =>
    [...de].filter(n => !en.has(n) && exoneradas.some(s => grupo(s) === n)).map(numero => ({ tipo, numero }));
  return [
    ...nuevos('semestre', a.semestres, b.semestres, s => s),
    ...nuevos('anio', a.anios, b.anios, anioDe),
    ...(a.carrera && !b.carrera && exoneradas.length > 0 ? [{ tipo: 'carrera' as const, numero: 1 }] : []),
  ];
}

export const logrosGanados = (antes: Avance, ahora: Avance): Hito[] => diferencia(ahora, antes);

/** Lo que dejó de estar completo porque una materia que sigue en la carrera ya no está exonerada. */
export function logrosDeshechos(antes: Avance, ahora: Avance): Hito[] {
  const siguen = new Map([...antes.materias].filter(([id]) => ahora.materias.has(id)));
  return diferencia({ ...antes, materias: siguen }, ahora);
}

/** Registra los ganados y quita los deshechos que se habían ganado hoy (se marcó por error y se corrigió). */
export function actualizarLogros(logros: Logro[] | undefined, ganados: Hito[], deshechos: Hito[], hoy: string): Logro[] {
  const quedan = (logros ?? []).filter(l =>
    !(l.fecha === hoy && deshechos.some(d => d.tipo === l.tipo && d.numero === l.numero)));
  return ganados.reduce((acc, g) => registrarLogro(acc, { ...g, fecha: hoy }), quedan);
}

/** Ordenados de más nuevo a más viejo (por fecha y, a igual fecha, carrera > año > semestre, número desc). */
export function logrosOrdenados(logros: Logro[] | undefined): Logro[] {
  return [...(logros ?? [])].sort((a, b) => {
    if (a.fecha !== b.fecha) return a.fecha < b.fecha ? 1 : -1;
    if (a.tipo !== b.tipo) return PESO_TIPO[b.tipo] - PESO_TIPO[a.tipo];
    return b.numero - a.numero;
  });
}

/** Texto: "2° semestre completo", "Año 1° completo", "Carrera completa". */
export function textoLogro(l: Logro): string {
  if (l.tipo === 'semestre') return `${l.numero}° semestre completo`;
  if (l.tipo === 'anio') return `Año ${l.numero}° completo`;
  return 'Carrera completa';
}
