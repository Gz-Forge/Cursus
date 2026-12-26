/**
 * Deja calculables las materias que vienen de un archivo o del almacenamiento.
 * Un solo dato con la forma equivocada (una evaluación sin `tipo`, un tipo de formación numérico)
 * hacía fallar el cálculo de estados y la app no volvía a abrir.
 * Devuelve la misma referencia si no hay nada que corregir.
 */
import { Evaluacion, Materia } from '../types';
import { leerBloque, MINUTOS_DIA } from './bloques';
import { esIsoValida } from './calendario';
import { limpiarMinimos } from './minimosTipo';
import { esObjeto } from './validar';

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

const esNumero = (v: unknown): v is number => typeof v === 'number' && isFinite(v);

/** Nota, máximo, forma de anotarla y fecha: con otra forma, la nota final daba NaN o no se podía exportar. */
function conNota(x: Record<string, any>): Record<string, any> {
  const cambios: Record<string, any> = {};
  if (x.tipoNota !== 'numero' && x.tipoNota !== 'porcentaje') cambios.tipoNota = 'numero';
  const maximo = aNumero(x.notaMaxima);
  const valido = maximo !== null && maximo > 0;
  const notaMaxima = valido ? maximo : x.tipoNota === 'porcentaje' ? 100 : 10;
  if (notaMaxima !== x.notaMaxima) cambios.notaMaxima = notaMaxima;
  let nota = aNumero(x.nota);
  // Sin un máximo válido no se sabe cuánto vale una nota que no entra en el de repuesto.
  if (!valido && nota !== null && nota > notaMaxima) nota = null;
  if (nota !== x.nota) cambios.nota = nota;
  if (x.fecha !== undefined && !esIsoValida(x.fecha)) cambios.fecha = undefined;
  if (x.maximoNumero !== undefined && !(esNumero(x.maximoNumero) && x.maximoNumero > 0)) cambios.maximoNumero = undefined;
  if (Object.keys(cambios).length === 0) return x;
  const out = { ...x, ...cambios };
  for (const k of ['fecha', 'maximoNumero']) if (out[k] === undefined) delete out[k];
  return out;
}

/** Una clase guardada. Sin un día o una hora de inicio que existan no hay dónde mostrarla. */
function repararBloque(b: unknown, id: string): any {
  if (!esObjeto(b) || !esIsoValida(b.fecha)) return null;
  const horaInicio = aMinutos(b.horaInicio, MINUTOS_DIA - 1);
  if (horaInicio === undefined) return null;
  const horaFin = esNumero(b.horaFin) ? b.horaFin : aMinutos(b.horaFin, MINUTOS_DIA) ?? Math.min(MINUTOS_DIA, horaInicio + 60);
  const bien = (v: unknown) => v === undefined || typeof v === 'string';
  const sano = typeof b.id === 'string' && b.id && horaInicio === b.horaInicio && horaFin === b.horaFin
    && ['teorica', 'practica', 'parcial', 'otro'].includes(b.tipo) && bien(b.salon) && bien(b.descripcion);
  return sano ? b : leerBloque({ ...b, horaInicio, horaFin }, id);
}

const esLista = (v: unknown): v is number[] => Array.isArray(v) && v.every(esNumero);
/** Lista de números importada: sin repetidos ni lo que no es un número. */
export const listaDeNumeros = (v: unknown): number[] =>
  (Array.isArray(v) ? [...new Set(v.map(aNumero))].filter((n): n is number => n !== null) : []);

/** Previas, mínimos e historial. Con otra forma la app no abría. */
function repararRequisitos(m: Record<string, any>): Record<string, any> {
  const cambios: Record<string, any> = {};
  for (const k of ['previasNecesarias', 'esPreviaDe']) if (!esLista(m[k])) cambios[k] = listaDeNumeros(m[k]);
  if (m.previasSimultaneas !== undefined && !esLista(m.previasSimultaneas)) cambios.previasSimultaneas = Array.isArray(m.previasSimultaneas) ? listaDeNumeros(m.previasSimultaneas) : undefined;
  const opciones = m.previasOpciones;
  if (opciones !== undefined && !(Array.isArray(opciones) && opciones.every(g => esLista(g) && g.length > 1))) {
    const grupos = (Array.isArray(opciones) ? opciones.map(listaDeNumeros) : []).filter(g => g.length > 0);
    // Un grupo con una sola materia es una previa común.
    const solas = grupos.filter(g => g.length === 1).flat();
    if (solas.length > 0) cambios.previasNecesarias = [...new Set([...(cambios.previasNecesarias ?? m.previasNecesarias), ...solas])];
    const varias = grupos.filter(g => g.length > 1);
    cambios.previasOpciones = varias.length > 0 ? varias : undefined;
  }
  if (m.creditosPorTipo !== undefined && !(Array.isArray(m.creditosPorTipo) && m.creditosPorTipo.every((x: any) =>
    esObjeto(x) && esNumero(x.creditos) && x.creditos > 0 && Array.isArray(x.tipos) && x.tipos.length > 0 && x.tipos.every((t: unknown) => typeof t === 'string')))) {
    cambios.creditosPorTipo = limpiarMinimos(m.creditosPorTipo);
  }
  if (m.historialOportunidades !== undefined) {
    const usos = Array.isArray(m.historialOportunidades)
      ? mapear(m.historialOportunidades, u => (esObjeto(u) && esIsoValida(u.fecha) && (u.origen === 'periodo' || u.origen === 'manual') ? u : null)) : [];
    if (usos !== m.historialOportunidades) cambios.historialOportunidades = usos;
  }
  return cambios;
}

/** Minutos desde las 00:00: acepta "08:00". undefined si no es una hora del día. */
function aMinutos(v: unknown, max: number): number | undefined {
  const hm = typeof v === 'string' ? /^\s*(\d{1,2}):(\d{2})\s*$/.exec(v) : null;
  const n = hm ? (Number(hm[2]) < 60 ? Number(hm[1]) * 60 + Number(hm[2]) : null) : aNumero(v);
  return n !== null && n >= 0 && n <= max ? Math.round(n) : undefined;
}

/** Nombre, hora y salón de una evaluación o de una prueba: con otra forma, Horarios no se podía abrir. */
function conTextosYHora(x: Record<string, any>): Record<string, any> {
  const cambios: Record<string, any> = {};
  if (typeof x.nombre !== 'string') cambios.nombre = typeof x.nombre === 'number' ? String(x.nombre) : '';
  if (x.salon != null && typeof x.salon !== 'string') cambios.salon = typeof x.salon === 'number' ? String(x.salon) : undefined;
  const hora = x.hora == null ? undefined : aMinutos(x.hora, 1439);
  const fin = x.horaFin == null ? undefined : aMinutos(x.horaFin, 1440);
  const horaFin = hora !== undefined && fin !== undefined && fin > hora ? fin : undefined;
  if (hora !== (x.hora ?? undefined)) cambios.hora = hora;
  if (horaFin !== (x.horaFin ?? undefined)) cambios.horaFin = horaFin;
  if (Object.keys(cambios).length === 0) return x;
  const out = { ...x, ...cambios };
  for (const k of ['salon', 'hora', 'horaFin']) if (out[k] === undefined) delete out[k];
  return out;
}

/** Registro de faltas: solo las que tienen una fecha que existe. */
function repararFaltas(faltas: unknown, materiaId: unknown): any[] {
  if (!Array.isArray(faltas)) return [];
  let n = 0;
  return mapear(faltas, f => {
    n++;
    if (!esObjeto(f) || !esIsoValida(f.fecha)) return null;
    const cambios: Record<string, any> = {};
    if (typeof f.id !== 'string') cambios.id = `${materiaId}_f${n}`;
    if (f.tipo !== 'teorica' && f.tipo !== 'practica') cambios.tipo = 'teorica';
    if (f.nota !== undefined && typeof f.nota !== 'string') cambios.nota = undefined;
    return Object.keys(cambios).length > 0 ? { ...f, ...cambios } : f;
  });
}

function repararEvaluacion(ev: unknown): Record<string, any> | null {
  if (!esObjeto(ev)) return null;
  let e = conTextosYHora(ev);
  // Sin un tipo válido se deduce: si trae pruebas es un grupo; si no, una evaluación simple.
  if (e.tipo !== 'simple' && e.tipo !== 'grupo') e = { ...e, tipo: Array.isArray(e.subEvaluaciones) ? 'grupo' : 'simple' };
  if (!esNumero(e.pesoEnMateria)) e = { ...e, pesoEnMateria: aNumero(e.pesoEnMateria) ?? 0 };
  if (e.topeOpcional !== undefined && !esObjeto(e.topeOpcional)) { const { topeOpcional: _tope, ...sinTope } = e; e = sinTope; }
  if (e.tipo === 'simple') return conNota(e);
  const subs = Array.isArray(e.subEvaluaciones)
    ? mapear(e.subEvaluaciones, s => (esObjeto(s) ? conNota(conTextosYHora(s)) : null))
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
      const base = typeof x.id === 'string' && x.id ? x.id : esNumero(x.id) ? String(x.id) : 'x';
      let id = base;
      for (let n = 1; usados.has(id); n++) id = `${base}_${m.id}${n > 1 ? `_${n}` : ''}`;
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
    if (m.bloques !== undefined) {
      let n = 0;
      const bloques = Array.isArray(m.bloques) ? mapear(m.bloques, b => repararBloque(b, `${m.id}_b${++n}`)) : [];
      if (bloques !== m.bloques) cambios.bloques = bloques;
    }
    if (m.faltas !== undefined) {
      const faltas = repararFaltas(m.faltas, m.id);
      if (faltas !== m.faltas) cambios.faltas = faltas;
    }
    // Lo que se guarda al volver a cursar, para poder deshacerlo.
    if (m.antesDeCursar !== undefined) {
      if (!esObjeto(m.antesDeCursar)) cambios.antesDeCursar = undefined;
      else if (m.antesDeCursar.faltas !== undefined) {
        const faltas = repararFaltas(m.antesDeCursar.faltas, `${m.id}_a`);
        if (faltas !== m.antesDeCursar.faltas) cambios.antesDeCursar = { ...m.antesDeCursar, faltas };
      }
    }
    Object.assign(cambios, repararRequisitos(m));
    for (const k of ['colorBase', 'usosAnteriores', 'faltasMaxTeorica', 'faltasMaxPractica', 'asistenciaMinTeorica', 'asistenciaMinPractica']) {
      if (m[k] !== undefined && !esNumero(m[k])) cambios[k] = undefined;
    }
    for (const k of ['fechaInicioPlazo', 'clasesDesde']) if (m[k] !== undefined && !esIsoValida(m[k])) cambios[k] = undefined;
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
