import { Config, Materia, PeriodoExamen } from '../types';
import { esIsoValida } from './calendario';

/**
 * Períodos de examen por rango (2.0.0). Funciones puras.
 * Las fechas son 'YYYY-MM-DD', o 'DD-MM' cuando `examenRepetirCiclo` está activo
 * (el período se repite todos los años).
 */

const RE_DDMM = /^\d{2}-\d{2}$/;

/** Clave comparable: 'DD-MM' pasa a 'MM-DD' (orden de calendario dentro del año); ISO queda igual. */
export function claveFecha(f: string): string {
  return RE_DDMM.test(f) ? `${f.slice(3, 5)}-${f.slice(0, 2)}` : f;
}

/** Fecha ISO de una fecha de período. Con ciclo, 'DD-MM' + año => 'YYYY-MM-DD' (29/02 pasa a 28/02 si el año no lo tiene). */
export function fechaPeriodoAIso(f: string, ciclo: boolean, anio: number | string): string {
  if (!ciclo || !RE_DDMM.test(f)) return f;
  const iso = `${anio}-${f.slice(3, 5)}-${f.slice(0, 2)}`;
  return f === '29-02' && !esIsoValida(iso) ? `${anio}-02-28` : iso;
}

export function finAIso(fin: string, ciclo: boolean, anio: number | string): string {
  return fechaPeriodoAIso(fin, ciclo, anio);
}

export function inicioAIso(inicio: string, ciclo: boolean, anio: number | string): string {
  return fechaPeriodoAIso(inicio, ciclo, anio);
}

/** Período anual que empieza un año y termina el siguiente (20-12 a 10-01). */
export function cruzaAnio(p: PeriodoExamen, ciclo: boolean): boolean {
  return ciclo && RE_DDMM.test(p.inicio) && RE_DDMM.test(p.fin) && claveFecha(p.fin) < claveFecha(p.inicio);
}

/**
 * ISO del fin que corresponde a `hoyIso`. Con ciclo es el de este año, salvo que el período
 * cruce fin de año y ya haya empezado: ahí termina el año que viene.
 */
export function finVigente(p: PeriodoExamen, ciclo: boolean, hoyIso: string): string {
  const anio = parseInt(hoyIso.slice(0, 4), 10);
  const enCurso = cruzaAnio(p, ciclo) && hoyIso >= inicioAIso(p.inicio, ciclo, anio);
  return finAIso(p.fin, ciclo, enCurso ? anio + 1 : anio);
}

/**
 * Un período anual pasado a fechas con año: el que está en curso o el próximo. Con el año actual a secas,
 * uno de febrero que viene volvía al febrero pasado y descontaba una oportunidad.
 */
export function periodoSinCiclo(p: PeriodoExamen, hoyIso: string): PeriodoExamen {
  if (!RE_DDMM.test(p.inicio) || !RE_DDMM.test(p.fin)) return p;
  const anio = parseInt(hoyIso.slice(0, 4), 10);
  const conAnio = (f: string, a: number) => fechaPeriodoAIso(f, true, a);
  const cruza = cruzaAnio(p, true) ? 1 : 0;
  const en = (a: number) => ({ inicio: conAnio(p.inicio, a), fin: conAnio(p.fin, a + cruza) });
  return [anio - 1, anio].map(en).find(x => x.fin >= hoyIso) ?? en(anio + 1);
}

/** Copia ordenada por inicio (y por fin si empatan), en orden de calendario. */
export function ordenarPeriodos(p: PeriodoExamen[]): PeriodoExamen[] {
  return [...p].sort((a, b) => {
    const ka = claveFecha(a.inicio);
    const kb = claveFecha(b.inicio);
    if (ka !== kb) return ka < kb ? -1 : 1;
    const fa = claveFecha(a.fin);
    const fb = claveFecha(b.fin);
    return fa < fb ? -1 : fa > fb ? 1 : 0;
  });
}

/**
 * Migración 1.x -> 2.0.0: cada fecha límite suelta pasa a ser un período de un solo día.
 * Idempotente: si `periodosExamen` ya existe (aunque esté vacío) no hace nada y devuelve null.
 */
export function migrarPeriodosExamen(config: Config): Partial<Config> | null {
  if (config.periodosExamen !== undefined) return null;
  const fechas = Array.isArray(config.fechasLimiteExamen) ? config.fechasLimiteExamen : [];
  return { periodosExamen: fechas.map(f => ({ inicio: f, fin: f })) };
}

/**
 * ISO del `fin` de cada período ya terminado (fin < hoy: el último día todavía se puede dar examen) que todavía no está en `fechasEjecutadas`.
 * Con ciclo se usa el año de `hoyIso` y, si se sabe hasta cuándo se revisó, también los que terminaron
 * ese día o después aunque sean de otro año. Sin repetidos, en el orden de la configuración.
 */
export function periodosTerminadosPendientes(config: Config, hoyIso: string): string[] {
  const ciclo = config.examenRepetirCiclo ?? false;
  const ejecutadas = config.fechasEjecutadas ?? [];
  const desde = config.examenRevisadoHasta;
  const out: string[] = [];
  const agregar = (iso: string) => {
    // Antes el fin 29/02 se anotaba así aunque el año no lo tuviera.
    const yaDescontado = ejecutadas.includes(iso) || (iso.endsWith('-02-28') && ejecutadas.includes(iso.replace(/28$/, '29')));
    if (iso < hoyIso && !yaDescontado && !out.includes(iso)) out.push(iso);
  };
  for (const p of config.periodosExamen ?? []) {
    if (ciclo && desde) {
      for (let a = parseInt(desde.slice(0, 4), 10); a <= parseInt(hoyIso.slice(0, 4), 10); a++) {
        const iso = finAIso(p.fin, ciclo, a);
        // El que terminaba el mismo día de la revisión estaba en curso: recién cuenta ahora.
        if (iso >= desde) agregar(iso);
      }
    }
    agregar(finVigente(p, ciclo, hoyIso));
  }
  return out;
}

/** Pasar a automático cuenta desde hoy: lo que ya terminó se descontó a mano y se anota como hecho. */
export function pasarAAutomatico(config: Config, hoyIso: string): Partial<Config> {
  const hechas = [...(config.fechasEjecutadas ?? []), ...periodosTerminadosPendientes(config, hoyIso)];
  return { modoExamen: 'automatico', examenRevisadoHasta: hoyIso, fechasEjecutadas: [...new Set(hechas)] };
}

/** Aviso de lo que descontó el modo automático al abrir la app; vacío si no cambió ninguna materia. */
export function textoDescuento(antes: Materia[], ahora: Materia[]): string {
  const previas = new Map(antes.map(m => [m.id, m.oportunidadesExamen]));
  const usadas = ahora
    .map(m => ({ nombre: m.nombre, n: (previas.get(m.id) ?? m.oportunidadesExamen) - m.oportunidadesExamen }))
    .filter(u => u.n > 0);
  if (usadas.length === 0) return '';
  const max = Math.max(...usadas.map(u => u.n));
  const cuantas = usadas.every(u => u.n === max) ? (max === 1 ? '1 oportunidad' : `${max} oportunidades`) : `hasta ${max} oportunidades`;
  const verbo = cuantas.startsWith('1') || cuantas.startsWith('h') ? 'Se descontó' : 'Se descontaron';
  if (usadas.length > 3) return `${verbo} ${cuantas} de examen a ${usadas.length} materias.`;
  return `${verbo} ${cuantas} de examen a: ${usadas.map(u => u.nombre).join(', ')}.`;
}

/**
 * Cuántas oportunidades descontar por los períodos pendientes: una por cada uno que terminó desde la
 * última revisión. Los que ya habían terminado al cargarlos cuentan, todos juntos, como uno.
 */
export function vecesADescontar(config: Config, pendientes: string[]): number {
  if (pendientes.length === 0) return 0;
  const desde = config.examenRevisadoHasta;
  return Math.max(1, desde ? pendientes.filter(f => f >= desde).length : 0);
}

/**
 * Próximo período (en ISO) cuyo fin es >= hoy, ordenado por inicio.
 * Con ciclo, si ya pasaron todos los de este año devuelve el primero del año que viene.
 */
export function proximoPeriodo(config: Config, hoyIso: string): { inicio: string; fin: string } | null {
  const periodos = ordenarPeriodos(config.periodosExamen ?? []);
  if (periodos.length === 0) return null;
  const ciclo = config.examenRepetirCiclo ?? false;
  const anio = parseInt(hoyIso.slice(0, 4), 10);
  const aIso = (p: PeriodoExamen, a: number) => ({
    inicio: inicioAIso(p.inicio, ciclo, a),
    fin: finAIso(p.fin, ciclo, cruzaAnio(p, ciclo) ? a + 1 : a),
  });
  // Uno que cruza fin de año puede haber empezado el año pasado y seguir en curso.
  for (const a of ciclo ? [anio - 1, anio, anio + 1] : [anio]) {
    const r = periodos.map(p => aIso(p, a)).find(x => x.fin >= hoyIso);
    if (r) return r;
  }
  return null;
}
