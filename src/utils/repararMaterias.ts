/**
 * Deja calculables las materias que vienen de un archivo o del almacenamiento.
 * Un solo dato con la forma equivocada (una evaluación sin `tipo`, un tipo de formación numérico)
 * hacía fallar el cálculo de estados y la app no volvía a abrir.
 * Devuelve la misma referencia si no hay nada que corregir.
 */
import { Evaluacion, Materia } from '../types';

const esObjeto = (v: unknown): v is Record<string, any> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Número de un dato importado: acepta "8" y "7,5". null si no es un número. */
export function aNumero(v: unknown): number | null {
  const n = typeof v === 'string' && v.trim() ? Number(v.trim().replace(',', '.')) : v;
  return typeof n === 'number' && isFinite(n) ? n : null;
}

/** `lista.map(f)` sin los null; conserva la referencia si nada cambió. */
function mapear(lista: any[], f: (x: any) => any): any[] {
  const out = lista.map(f).filter(x => x !== null);
  return out.length === lista.length && out.every((x, i) => x === lista[i]) ? lista : out;
}

const conNota = (x: Record<string, any>) => (x.nota === undefined ? { ...x, nota: null } : x);

function repararEvaluacion(ev: unknown): Record<string, any> | null {
  if (!esObjeto(ev)) return null;
  let e = ev;
  // Sin un tipo válido se deduce: si trae pruebas es un grupo; si no, una evaluación simple.
  if (e.tipo !== 'simple' && e.tipo !== 'grupo') e = { ...e, tipo: Array.isArray(e.subEvaluaciones) ? 'grupo' : 'simple' };
  if (typeof e.pesoEnMateria !== 'number') e = { ...e, pesoEnMateria: aNumero(e.pesoEnMateria) ?? 0 };
  if (e.tipo === 'simple') return conNota(e);
  const subs = Array.isArray(e.subEvaluaciones)
    ? mapear(e.subEvaluaciones, s => (esObjeto(s) ? conNota(s) : null))
    : [];
  return subs === e.subEvaluaciones ? e : { ...e, subEvaluaciones: subs };
}

export function repararEvaluaciones(evaluaciones: unknown): Evaluacion[] {
  return Array.isArray(evaluaciones) ? mapear(evaluaciones, repararEvaluacion) : [];
}

/**
 * Las importaciones viejas dejaban el mismo id de clase o de evaluación en varias materias, y al editar o
 * borrar una se tocaba la de otra. El primero conserva el id y los demás reciben uno propio, siempre el mismo.
 */
function sinIdsRepetidos(materias: any[]): any[] {
  const usados = new Set<string>();
  return mapear(materias, m => {
    const propio = (x: any) => {
      if (!esObjeto(x)) return null;
      let id = x.id;
      for (let n = 1; usados.has(id); n++) id = `${x.id}_${m.id}${n > 1 ? `_${n}` : ''}`;
      usados.add(id);
      return id === x.id ? x : { ...x, id };
    };
    const bloques = Array.isArray(m.bloques) ? mapear(m.bloques, propio) : m.bloques;
    const evaluaciones = mapear(m.evaluaciones, e => {
      const ev = propio(e);
      if (ev?.tipo !== 'grupo') return ev;
      const subs = mapear(ev.subEvaluaciones, propio);
      return subs === ev.subEvaluaciones ? ev : { ...ev, subEvaluaciones: subs };
    });
    return bloques === m.bloques && evaluaciones === m.evaluaciones ? m : { ...m, bloques, evaluaciones };
  });
}

/** null si alguna materia ni siquiera es un objeto: ahí no se puede reparar sin perder datos. */
export function repararMaterias(materias: unknown[], oportunidades = 3): Materia[] | null {
  if (!materias.every(esObjeto)) return null;
  return sinIdsRepetidos(mapear(materias as any[], m => {
    const cambios: Record<string, any> = {};
    const evaluaciones = repararEvaluaciones(m.evaluaciones);
    if (evaluaciones !== m.evaluaciones) cambios.evaluaciones = evaluaciones;
    if (!Array.isArray(m.previasNecesarias)) cambios.previasNecesarias = [];
    if (!Array.isArray(m.esPreviaDe)) cambios.esPreviaDe = [];
    // Un número entre comillas pegaba los totales: "8" + "8" daba "088".
    const porDefecto = { numero: 0, semestre: 1, creditosQueDA: 0, creditosNecesarios: 0, oportunidadesExamen: oportunidades };
    for (const [k, v] of Object.entries(porDefecto)) {
      if (typeof m[k] !== 'number' || !isFinite(m[k])) cambios[k] = aNumero(m[k]) ?? v;
    }
    if (m.notaManual !== null && (typeof m.notaManual !== 'number' || !isFinite(m.notaManual))) cambios.notaManual = aNumero(m.notaManual);
    if (typeof m.nombre !== 'string') cambios.nombre = String(m.nombre ?? '');
    if (m.tipoFormacion != null && typeof m.tipoFormacion !== 'string') cambios.tipoFormacion = undefined;
    // Un valor con decimales nunca llegaba justo a cero y las oportunidades no se terminaban.
    const oport = Math.max(0, Math.floor(cambios.oportunidadesExamen ?? m.oportunidadesExamen));
    if (oport !== m.oportunidadesExamen) cambios.oportunidadesExamen = oport;
    return Object.keys(cambios).length > 0 ? { ...m, ...cambios } : m;
  }));
}
