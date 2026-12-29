// 2.1.6: "Cuánto necesitás". Cálculo puro (sin React) de lo que hay que sacar en las evaluaciones
// que faltan para llegar a cada estado, y ayudas para el simulador de notas.
import { Evaluacion, TipoNota } from '../types';
import { pesoSubEvaluacion, redondearNota } from './calculos';
import { fmtNum } from './ayudas';
import { hoyIso } from './calendario';

export interface UmbralesNecesito {
  umbralPorExamen: number;
  umbralAprobacion: number;
  umbralExoneracion: number;
  usarEstadoAprobado?: boolean;
  /** Estados que ya no se alcanzan porque no puede dar examen: con esa nota queda en recursar. */
  sinExamen?: ('aprobado' | 'reprobado')[];
}

export type EstadoObjetivo = 'exonerado' | 'aprobado' | 'reprobado';
export type EstadoResultado = 'exonerado' | 'aprobado' | 'reprobado' | 'recursar';

/** Una evaluación simple o una prueba de un grupo, con su peso (% de la materia) y su escala propia. */
export interface ItemNota {
  id: string;
  nombre: string;
  peso: number;
  tipoNota: TipoNota;
  notaMaxima: number;
  nota: number | null;
  fecha?: string;
  hora?: number;
}

export interface ItemsConstruidos {
  items: ItemNota[];
  hayOpcionales: boolean;
}

/** Aplana las evaluaciones en items; las opcionales (simples o grupos) quedan fuera por completo. */
export function construirItems(evaluaciones: Evaluacion[]): ItemsConstruidos {
  const items: ItemNota[] = [];
  let hayOpcionales = false;
  for (const ev of evaluaciones) {
    if (ev.opcional) { hayOpcionales = true; continue; }
    if (ev.tipo === 'simple') {
      items.push({
        id: ev.id, nombre: ev.nombre, peso: ev.pesoEnMateria, tipoNota: ev.tipoNota,
        notaMaxima: ev.notaMaxima, nota: ev.nota, fecha: ev.fecha, hora: ev.hora,
      });
    } else {
      for (const sub of ev.subEvaluaciones) {
        items.push({
          id: sub.id, nombre: `${ev.nombre} · ${sub.nombre}`, peso: pesoSubEvaluacion(ev, sub),
          tipoNota: sub.tipoNota, notaMaxima: sub.notaMaxima, nota: sub.nota, fecha: sub.fecha, hora: sub.hora,
        });
      }
      // La parte del grupo que todavía no tiene pruebas también se puede sacar.
      const resto = ev.pesoEnMateria - ev.subEvaluaciones.reduce((a, s) => a + pesoSubEvaluacion(ev, s), 0);
      if (resto > 0.01) {
        const nombre = ev.nombre.trim() || 'Grupo sin nombre';
        items.push({
          id: `${ev.id}_resto`, nombre: ev.subEvaluaciones.length > 0 ? `${nombre} · lo que falta cargar` : nombre,
          peso: resto, tipoNota: 'porcentaje', notaMaxima: 100, nota: null,
        });
      }
    }
  }
  return { items, hayOpcionales };
}

const fraccion = (item: ItemNota): number =>
  item.nota === null || !(item.notaMaxima > 0) ? 0 : item.nota / item.notaMaxima;

export interface ResumenNotas {
  obtenido: number;          // % de la materia ya obtenido (0..100)
  pendientes: ItemNota[];
  pesoPendiente: number;     // % de la materia que falta evaluar
}

export function resumirItems(items: ItemNota[]): ResumenNotas {
  const obtenido = items.reduce((a, it) => a + (it.nota === null ? 0 : fraccion(it) * it.peso), 0);
  // Las de peso 0 no cambian la nota: no cuentan como algo que haya que sacar.
  const pendientes = items.filter(it => it.nota === null && it.peso > 0);
  const pesoPendiente = pendientes.reduce((a, it) => a + it.peso, 0);
  return { obtenido, pendientes, pesoPendiente };
}

/** Estados a los que se puede apuntar, en orden: exonerado, aprobado (si se usa) y reprobado (= va a examen). */
export function estadosObjetivo(u: UmbralesNecesito): EstadoObjetivo[] {
  const conExamen = [...(u.usarEstadoAprobado ? ['aprobado' as const] : []), 'reprobado' as const];
  return ['exonerado', ...conExamen.filter(e => !u.sinExamen?.includes(e))];
}

export function umbralDe(estado: EstadoObjetivo, u: UmbralesNecesito): number {
  return estado === 'exonerado' ? u.umbralExoneracion : estado === 'aprobado' ? u.umbralAprobacion : u.umbralPorExamen;
}

export function estadoDePorcentaje(porcentaje: number, u: UmbralesNecesito): EstadoResultado {
  const pct = redondearNota(porcentaje);
  if (pct >= u.umbralExoneracion) return 'exonerado';
  const estado = u.usarEstadoAprobado && pct >= u.umbralAprobacion ? 'aprobado' : pct >= u.umbralPorExamen ? 'reprobado' : 'recursar';
  return estado !== 'recursar' && u.sinExamen?.includes(estado) ? 'recursar' : estado;
}

export interface AnalisisObjetivo {
  tipo: 'asegurado' | 'imposible' | 'posible';
  /** Fracción (0..1) de cada evaluación pendiente que hay que sacar. */
  necesario: number;
  dificultad?: 'accesible' | 'exigente';
  /** Porcentaje máximo alcanzable con todo lo que falta (obtenido + pesoPendiente). */
  maximo: number;
}

/** La nota de la materia se calcula con 3 decimales: acá se compara igual, para no decir que no se llega por ruido. */
const redondo = (n: number) => Math.round(n * 1000) / 1000;

/** Cuánto hay que sacar (fracción de cada evaluación pendiente) para llegar al umbral U (%). */
export function analizarUmbral(obtenido: number, pesoPendiente: number, U: number): AnalisisObjetivo {
  const maximo = obtenido + pesoPendiente;
  if (redondo(obtenido) >= U) return { tipo: 'asegurado', necesario: 0, maximo };
  if (!(pesoPendiente > 0)) return { tipo: 'imposible', necesario: Infinity, maximo };
  const exacto = (U - obtenido) / pesoPendiente;
  if (exacto > 1 && redondo(maximo) < U) return { tipo: 'imposible', necesario: exacto, maximo };
  const necesario = Math.min(1, exacto);
  return { tipo: 'posible', necesario, dificultad: necesario <= 0.8 ? 'accesible' : 'exigente', maximo };
}

/** Primera pendiente por fecha desde hoy; las sin fecha van después, en el orden de la lista, y al final las que ya pasaron. */
export function ordenarPendientes(pendientes: ItemNota[], hoy: string = hoyIso()): ItemNota[] {
  const indexado = pendientes.map((it, i) => ({ it, i, paso: !!it.fecha && it.fecha < hoy }));
  indexado.sort((a, b) => {
    if (a.paso !== b.paso) return a.paso ? 1 : -1;
    const fa = a.it.fecha, fb = b.it.fecha;
    if (fa && fb) {
      if (fa !== fb) return fa < fb ? -1 : 1;
      const ha = a.it.hora ?? 0, hb = b.it.hora ?? 0;
      return ha !== hb ? ha - hb : a.i - b.i;
    }
    if (fa) return -1;
    if (fb) return 1;
    return a.i - b.i;
  });
  return indexado.map(x => x.it);
}

export interface AnalisisProxima {
  proxima: ItemNota;
  resto: ItemNota[];
  necesario: number;
  /** Mínimo (fracción) en la próxima suponiendo el máximo en todas las demás; solo útil si hay resto y es > 0. */
  minimo: number;
  hayMinimo: boolean;
}

export function analizarProxima(pendientes: ItemNota[], obtenido: number, U: number, hoy?: string): AnalisisProxima | null {
  const ord = ordenarPendientes(pendientes, hoy);
  if (ord.length === 0) return null;
  const proxima = ord[0];
  const resto = ord.slice(1);
  const pesoTotal = ord.reduce((a, it) => a + it.peso, 0);
  const pesoResto = resto.reduce((a, it) => a + it.peso, 0);
  const necesario = pesoTotal > 0 ? (U - obtenido) / pesoTotal : Infinity;
  const minimo = proxima.peso > 0 ? (U - obtenido - pesoResto) / proxima.peso : Infinity;
  return { proxima, resto, necesario, minimo, hayMinimo: resto.length > 0 && minimo > 0 };
}

/** Hacia arriba con `dec` decimales: un mínimo redondeado hacia abajo no alcanza. */
const haciaArriba = (n: number, dec: number) => Math.ceil(n * 10 ** dec - 1e-6) / 10 ** dec;

/** Fracción mínima como porcentaje entero: 0,783 → 79. */
export const porcentajeNecesario = (frac: number): number => haciaArriba(frac * 100, 0);

/** Nota mínima en la escala propia de la evaluación: "73%" o "36,7 / 50". */
export function enEscala(frac: number, item: Pick<ItemNota, 'tipoNota' | 'notaMaxima'>): string {
  if (item.tipoNota === 'porcentaje') return `${porcentajeNecesario(frac)}%`;
  // Nunca más que el máximo: con 7,25 pedía "7,3 / 7,3".
  const nota = Math.min(item.notaMaxima, haciaArriba(frac * item.notaMaxima, 1));
  return `${fmtNum(nota)} / ${fmtNum(item.notaMaxima)}`;
}

/** Paso del deslizador: 1 para porcentaje; 0,5 con escala numérica hasta 20; 1 si es mayor. */
export function pasoDe(item: Pick<ItemNota, 'tipoNota' | 'notaMaxima'>): number {
  if (item.tipoNota === 'porcentaje') return 1;
  return item.notaMaxima <= 20 ? 0.5 : 1;
}

/** Valor (en la escala del item) redondeado hacia arriba al paso, para no quedar por debajo del umbral. */
export function redondearArriba(frac: number, item: Pick<ItemNota, 'tipoNota' | 'notaMaxima'>): number {
  const paso = pasoDe(item);
  return Math.min(item.notaMaxima, Math.max(0, Math.ceil((frac * item.notaMaxima) / paso - 1e-9)) * paso);
}

export interface FilaSimulada {
  item: ItemNota;
  /** Valor simulado, en la escala propia del item. */
  valor: number;
  fijo: boolean;
}

/** Porcentaje total (de la materia) si las pendientes sacaran los valores simulados. */
export function totalSimulado(obtenido: number, filas: FilaSimulada[]): number {
  return obtenido + filas.reduce((a, f) => a + (f.item.notaMaxima > 0 ? (f.valor / f.item.notaMaxima) * f.item.peso : 0), 0);
}

export interface ResultadoCompletar {
  valores: number[];   // un valor por fila (las fijas no cambian)
  estado: 'ok' | 'sinLibres' | 'yaLlega' | 'noSeLlega';
  /** Con 'noSeLlega': máximo alcanzable (%) con lo fijado y el máximo en las libres. */
  maximo?: number;
}

/** Pone todas las evaluaciones libres en lo justo (redondeado hacia arriba) para llegar al umbral U (%). */
export function completarLoJusto(U: number, obtenido: number, filas: FilaSimulada[]): ResultadoCompletar {
  const valoresActuales = filas.map(f => f.valor);
  const libres = filas.filter(f => !f.fijo);
  if (libres.length === 0) return { valores: valoresActuales, estado: 'sinLibres' };
  const base = totalSimulado(obtenido, filas.filter(f => f.fijo));
  const pesoLibre = libres.reduce((a, f) => a + f.item.peso, 0);
  const n = pesoLibre > 0 ? (U - base) / pesoLibre : (U - base <= 0 ? 0 : Infinity);
  const clamp = Math.max(0, Math.min(1, n));
  const valores = filas.map(f => (f.fijo ? f.valor : redondearArriba(clamp, f.item)));
  if (n > 1 + 1e-9 && redondo(base + pesoLibre) < U) return { valores, estado: 'noSeLlega', maximo: base + pesoLibre };
  if (redondo(base) >= U) return { valores: filas.map(f => (f.fijo ? f.valor : 0)), estado: 'yaLlega' };
  return { valores, estado: 'ok' };
}
