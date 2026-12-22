import { Evaluacion, GrupoEvaluacion, Materia, SubEvaluacion } from '../types';
import { renumerarMaterias } from './calculos';
import { cambiarPrevias, ordenarPrevias } from './previas';

/** Vuelve a poner un elemento borrado donde estaba. Si ya está en la lista, no lo duplica. */
export function reinsertar<T extends { id: string }>(lista: T[], item: T, indice: number): T[] {
  if (indice < 0 || lista.some(x => x.id === item.id)) return lista;
  const i = Math.min(indice, lista.length);
  return [...lista.slice(0, i), item, ...lista.slice(i)];
}

/** Un borrado dentro de una materia: cómo quitar y cómo devolver solo eso. */
export interface Borrado {
  quitar: (m: Materia) => Materia;
  restaurar: (m: Materia) => Materia;
}

export function borradoBloque(materia: Materia, id: string): Borrado | null {
  const lista = materia.bloques ?? [];
  const i = lista.findIndex(b => b.id === id);
  if (i < 0) return null;
  return {
    quitar: m => ({ ...m, bloques: (m.bloques ?? []).filter(b => b.id !== id) }),
    restaurar: m => ({ ...m, bloques: reinsertar(m.bloques ?? [], lista[i], i) }),
  };
}

export function borradoFalta(materia: Materia, id: string): Borrado | null {
  const lista = materia.faltas ?? [];
  const i = lista.findIndex(f => f.id === id);
  if (i < 0) return null;
  return {
    quitar: m => ({ ...m, faltas: (m.faltas ?? []).filter(f => f.id !== id) }),
    restaurar: m => ({ ...m, faltas: reinsertar(m.faltas ?? [], lista[i], i) }),
  };
}

/** `id` puede ser el de una evaluación, un grupo o una prueba dentro de un grupo. */
export function borradoEvaluacion(materia: Materia, id: string): (Borrado & { nombre: string; tipo: Evaluacion['tipo'] | 'prueba' }) | null {
  const i = materia.evaluaciones.findIndex(e => e.id === id);
  if (i >= 0) {
    const ev = materia.evaluaciones[i];
    return {
      nombre: ev.nombre.trim(),
      tipo: ev.tipo,
      quitar: m => ({ ...m, evaluaciones: m.evaluaciones.filter(e => e.id !== id) }),
      restaurar: m => ({ ...m, evaluaciones: reinsertar(m.evaluaciones, ev, i) }),
    };
  }
  const grupo = materia.evaluaciones.find(
    (e): e is GrupoEvaluacion => e.tipo === 'grupo' && e.subEvaluaciones.some(s => s.id === id),
  );
  if (!grupo) return null;
  const j = grupo.subEvaluaciones.findIndex(s => s.id === id);
  const sub = grupo.subEvaluaciones[j];
  const enGrupo = (m: Materia, f: (subs: SubEvaluacion[]) => SubEvaluacion[]): Materia => ({
    ...m,
    evaluaciones: m.evaluaciones.map(e =>
      e.tipo === 'grupo' && e.id === grupo.id ? { ...e, subEvaluaciones: f(e.subEvaluaciones) } : e),
  });
  return {
    nombre: sub.nombre?.trim() || `Prueba ${j + 1}`,
    tipo: 'prueba',
    quitar: m => enGrupo(m, subs => subs.filter(s => s.id !== id)),
    restaurar: m => enGrupo(m, subs => reinsertar(subs, sub, j)),
  };
}

/**
 * Devuelve una materia borrada a una lista que pudo cambiar después (notas, orden, materias nuevas).
 * Las previas se guardan por número y los números se corren al guardar, así que se rearman por id.
 */
export function restaurarMateria(actuales: Materia[], antes: Materia[], borrada: Materia): Materia[] {
  if (actuales.some(m => m.id === borrada.id)) return actuales;
  const idDe = new Map(antes.map(m => [m.numero, m.id]));
  const numeroDe = new Map(actuales.map(m => [m.id, m.numero]));
  const laNecesitaban = new Set(
    antes.filter(m => m.id !== borrada.id && m.previasNecesarias.includes(borrada.numero)).map(m => m.id),
  );

  // Va detrás de la última materia de su semestre que tenía adelante y que sigue ahí, o primera si no queda ninguna.
  const anteriores = antes
    .filter(m => m.semestre === borrada.semestre && m.numero < borrada.numero && m.id !== borrada.id)
    .map(m => actuales.find(a => a.id === m.id && a.semestre === borrada.semestre)?.numero)
    .filter((n): n is number => n !== undefined);
  const numero = anteriores.length > 0 ? Math.max(...anteriores) + 0.5 : 0.5;

  const vuelta: Materia = {
    ...borrada,
    numero,
    colorBase: borrada.colorBase ?? borrada.numero,
    ...cambiarPrevias(borrada, n => numeroDe.get(idDe.get(n) ?? '')),
  };
  const mismas = (a: Pick<Materia, 'previasNecesarias' | 'previasOpciones' | 'previasSimultaneas'>, b: typeof a) => {
    const clave = (x: typeof a) => [x.previasNecesarias, ...(x.previasOpciones ?? [])]
      .map((l, i) => `${i === 0 ? 'c' : 'g'}${[...l].sort((p, q) => p - q).join(',')}`).sort().join('|')
      + `|v${[...(x.previasSimultaneas ?? [])].sort((p, q) => p - q).join(',')}`;
    return clave(a) === clave(b);
  };
  const teniaGrupo = new Map(antes.filter(m => m.id !== borrada.id).map(m => [m.id, m]));
  const lista = actuales.map(m => {
    const previa = teniaGrupo.get(m.id);
    if (previa?.previasOpciones?.some(g => g.includes(borrada.numero))) {
      // Si sus previas no se tocaron desde que se borró, vuelven exactamente como estaban.
      const numeroActual = (n: number) => numeroDe.get(idDe.get(n) ?? '');
      if (mismas(m, cambiarPrevias(previa, n => (n === borrada.numero ? undefined : numeroActual(n))))) {
        return { ...m, ...cambiarPrevias(previa, n => (n === borrada.numero ? numero : numeroActual(n))) };
      }
    }
    let comunes = laNecesitaban.has(m.id) ? [...m.previasNecesarias, numero] : m.previasNecesarias;
    let grupos = m.previasOpciones ?? [];
    for (const g of previa?.previasOpciones ?? []) {
      if (!g.includes(borrada.numero)) continue;
      const resto = g.filter(n => n !== borrada.numero);
      const ahora = resto.map(n => numeroDe.get(idDe.get(n) ?? '')).filter((n): n is number => n !== undefined);
      const i = grupos.findIndex(x => x.length === ahora.length && ahora.every(n => x.includes(n)));
      if (i >= 0) grupos = grupos.map((x, k) => (k === i ? [...x, numero] : x));
      // Al borrarla quedó una sola opción y pasó a previa común: vuelve a ser un grupo.
      else if (ahora.length === 1 && comunes.includes(ahora[0]) && !previa!.previasNecesarias.includes(resto[0])) {
        comunes = comunes.filter(n => n !== ahora[0]);
        grupos = [...grupos, [ahora[0], numero]];
      }
    }
    return comunes === m.previasNecesarias && grupos === (m.previasOpciones ?? grupos) ? m
      : { ...m, ...ordenarPrevias(comunes, grupos, [
        ...(m.previasSimultaneas ?? []),
        ...(previa?.previasSimultaneas?.includes(borrada.numero) ? [numero] : []),
      ]) };
  });
  return renumerarMaterias([...lista, vuelta], vuelta);
}
