import { Config, Evaluacion, Materia } from '../types';
import {
  cerrarAviso, duracionAviso, DURACION_AVISO, DURACION_AVISO_CON_ACCION, showAviso, usarAccion, useAvisos,
  agregarCapa, quitarCapa, extenderAviso,
} from '../utils/avisos';
import { borradoBloque, borradoEvaluacion, borradoFalta, reinsertar, restaurarMateria } from '../utils/deshacer';
import { renumerarMaterias } from '../utils/calculos';
import { datosImagenHorario, tituloSemana } from '../utils/imagenHorario';
import { anchoTexto, recortarLineas } from '../utils/textoSvg';
import { datosAvance } from '../utils/avanceCarrera';

const materia = (id: string, numero: number, extra: Partial<Materia> = {}): Materia => ({
  id, numero, nombre: `Materia ${id}`, semestre: 1, creditosQueDA: 10, creditosNecesarios: 0,
  previasNecesarias: [], esPreviaDe: [], cursando: true, usarNotaManual: false, notaManual: null,
  tipoNotaManual: 'numero', evaluaciones: [], oportunidadesExamen: 3, bloques: [], ...extra,
});

describe('avisos breves', () => {
  beforeEach(() => { jest.useFakeTimers(); cerrarAviso(); });
  afterEach(() => { cerrarAviso(); jest.useRealTimers(); });
  const actual = () => useAvisos.getState().aviso;

  it('se va solo; con acción dura más', () => {
    showAviso('Copiado');
    jest.advanceTimersByTime(DURACION_AVISO - 1);
    expect(actual()?.titulo).toBe('Copiado');
    jest.advanceTimersByTime(1);
    expect(actual()).toBeNull();

    showAviso('Falta borrada', '', { label: 'Deshacer', onPress: () => {} });
    jest.advanceTimersByTime(DURACION_AVISO_CON_ACCION - 1);
    expect(actual()).not.toBeNull();
    jest.advanceTimersByTime(1);
    expect(actual()).toBeNull();
  });

  it('el nuevo reemplaza al anterior y tiene su propio tiempo', () => {
    showAviso('Uno');
    jest.advanceTimersByTime(2000);
    showAviso('Dos');
    jest.advanceTimersByTime(2000);
    expect(actual()?.titulo).toBe('Dos');
  });

  it('la acción corre una sola vez y cierra el aviso', () => {
    const onPress = jest.fn();
    showAviso('Borrada', '', { label: 'Deshacer', onPress });
    const a = actual()!;
    usarAccion(a);
    usarAccion(a);
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(actual()).toBeNull();
  });

  it('un texto largo dura más, con tope, y el sistema puede pedir más tiempo', () => {
    expect(duracionAviso({ titulo: 'a'.repeat(70), mensaje: '' })).toBe(4200);
    expect(duracionAviso({ titulo: 'a'.repeat(500), mensaje: '' })).toBe(DURACION_AVISO_CON_ACCION);
    showAviso('Hola');
    extenderAviso(actual()!.id, 10000);
    jest.advanceTimersByTime(9999);
    expect(actual()).not.toBeNull();
  });

  it('las capas se apilan y se quitan en cualquier orden', () => {
    const a = agregarCapa();
    const b = agregarCapa();
    quitarCapa(a);
    expect(useAvisos.getState().capas).toEqual([b]);
    quitarCapa(b);
  });
});

describe('deshacer dentro de una materia', () => {
  const simple = (id: string): Evaluacion => ({ id, tipo: 'simple', nombre: id, pesoEnMateria: 10, tipoNota: 'numero', nota: 7, notaMaxima: 12 });
  const grupo: Evaluacion = {
    id: 'g', tipo: 'grupo', nombre: 'Prácticos', pesoEnMateria: 30,
    subEvaluaciones: ['s1', 's2', 's3'].map(id => ({ id, nombre: '', tipoNota: 'numero', nota: 5, notaMaxima: 10 })),
  };
  const bloque = (id: string) => ({ id, fecha: '2026-12-14', horaInicio: 480, horaFin: 600, tipo: 'teorica' as const });
  const m = materia('a', 1, {
    evaluaciones: [simple('e1'), grupo, simple('e2')], bloques: ['b1', 'b2', 'b3'].map(bloque),
    faltas: [{ id: 'f1', fecha: '2026-12-01', tipo: 'teorica' }, { id: 'f2', fecha: '2026-12-02', tipo: 'teorica' }],
  } as Partial<Materia>);

  it.each([
    ['evaluación', borradoEvaluacion(m, 'e1')],
    ['grupo', borradoEvaluacion(m, 'g')],
    ['prueba', borradoEvaluacion(m, 's2')],
    ['bloque', borradoBloque(m, 'b2')],
    ['falta', borradoFalta(m, 'f1')],
  ])('%s: quitar y restaurar deja todo igual', (_, b) => {
    const sin = b!.quitar(m);
    expect(sin).not.toEqual(m);
    expect(b!.restaurar(sin)).toEqual(m);
    expect(b!.restaurar(m)).toEqual(m); // no duplica
  });

  it('conserva lo que cambió después', () => {
    const b = borradoEvaluacion(m, 's2')!;
    const despues = { ...b.quitar(m), nombre: 'Otro nombre', evaluaciones: [b.quitar(m).evaluaciones[1], simple('nueva')] };
    const r = b.restaurar(despues);
    expect(r.nombre).toBe('Otro nombre');
    expect(r.evaluaciones.map(e => e.id)).toEqual(['g', 'nueva']);
    expect((r.evaluaciones[0] as any).subEvaluaciones.map((s: any) => s.id)).toEqual(['s1', 's2', 's3']);
  });

  it('si también se borró el grupo, la prueba no vuelve sola', () => {
    const b = borradoEvaluacion(m, 's2')!;
    const sinGrupo = { ...m, evaluaciones: [simple('e1')] };
    expect(b.restaurar(sinGrupo)).toEqual(sinGrupo);
  });

  it('un id que no existe no borra nada', () => {
    expect(borradoEvaluacion(m, 'x')).toBeNull();
    expect(borradoBloque(m, 'x')).toBeNull();
    expect(borradoFalta(m, 'x')).toBeNull();
    expect(reinsertar([{ id: 'a' }], { id: 'b' }, 9)).toEqual([{ id: 'a' }, { id: 'b' }]);
  });
});

describe('deshacer al borrar una materia', () => {
  // a → b → c: b necesita a, c necesita b
  const antes = [
    materia('a', 1, { esPreviaDe: [2] }),
    materia('b', 2, { previasNecesarias: [1], esPreviaDe: [3] }),
    materia('c', 3, { previasNecesarias: [2] }),
    materia('d', 4, { semestre: 2 }),
  ];
  const sinB = () => antes.filter(m => m.id !== 'b').map(m => ({
    ...m, previasNecesarias: m.previasNecesarias.filter(n => n !== 2), esPreviaDe: m.esPreviaDe.filter(n => n !== 2),
  }));
  const previasPorId = (ms: Materia[]) => Object.fromEntries(
    ms.map(m => [m.id, m.previasNecesarias.map(n => ms.find(x => x.numero === n)?.id)]));

  it('vuelve a su lugar con las previas en los dos sentidos', () => {
    expect(restaurarMateria(sinB(), antes, antes[1])).toEqual(antes);
  });

  it('aunque los números se hayan corrido y haya materias nuevas', () => {
    let ahora = sinB();
    ahora = renumerarMaterias(ahora, { ...ahora.find(m => m.id === 'a')!, nombre: 'A cambiada' });
    ahora = renumerarMaterias(ahora, materia('n', 0));
    const r = restaurarMateria(ahora, antes, antes[1]);
    expect(r.map(m => m.id)).toEqual(['a', 'b', 'c', 'n', 'd']);
    expect(r.map(m => m.numero)).toEqual([1, 2, 3, 4, 5]);
    expect(previasPorId(r)).toEqual({ a: [], b: ['a'], c: ['b'], n: [], d: [] });
    expect(r[0].nombre).toBe('A cambiada');
    expect(r[1].esPreviaDe).toEqual([3]);
  });

  it('si ya no está una de sus previas, vuelve sin ella', () => {
    const r = restaurarMateria(sinB().filter(m => m.id !== 'a'), antes, antes[1]);
    expect(previasPorId(r)).toEqual({ b: [], c: ['b'], d: [] });
  });

  it('no duplica si ya está', () => {
    expect(restaurarMateria(antes, antes, antes[1])).toBe(antes);
  });
});

describe('imagen del horario', () => {
  const config = {
    notaMaxima: 12, umbralExoneracion: 85, umbralAprobacion: 60, umbralPorExamen: 45, usarEstadoAprobado: true,
    horarioMostrarEvaluaciones: true, horarioFiltroOcultos: [], horarioFiltroOcultarEvaluaciones: false, coloresHorario: {},
  } as unknown as Config;
  const semana = ['14', '15', '16', '17', '18', '19', '20'].map(d => `2026-12-${d}`); // lunes a domingo
  const b = (id: string, fecha: string, horaInicio: number, horaFin: number, salon?: string) =>
    ({ id, fecha, horaInicio, horaFin, tipo: 'teorica' as const, salon });

  it('una semana sin nada no genera imagen', () => {
    expect(datosImagenHorario([materia('a', 1)], config, semana)).toBeNull();
  });

  it('muestra el fin de semana solo si tiene algo y ajusta las horas', () => {
    const d = datosImagenHorario([materia('a', 1, { bloques: [b('1', semana[0], 510, 600, 'Aula 4')] })], config, semana)!;
    expect(d.dias.map(x => x.nombre)).toEqual(['Lun', 'Mar', 'Mié', 'Jue', 'Vie']);
    expect(d.horas.map(h => h.hora)).toEqual(['08:00', '09:00', '10:00']);
    expect(d.bloques[0].textos.map(t => t.texto)).toEqual(['Materia a', '08:30-10:00', 'Aula 4']);
    const s = datosImagenHorario([materia('a', 1, { bloques: [b('1', semana[5], 480, 600)] })], config, semana)!;
    expect(s.dias.map(x => x.nombre)).toContain('Sáb');
    expect(s.dias.map(x => x.nombre)).not.toContain('Dom');
  });

  it('los bloques que coinciden no se pisan y el texto queda dentro', () => {
    const d = datosImagenHorario([materia('a', 1, {
      nombre: 'Introducción a la Programación Orientada a Objetos',
      bloques: [b('1', semana[0], 480, 540), b('2', semana[0], 510, 660), b('3', semana[0], 600, 720), b('4', semana[0], 630, 640)],
    })], config, semana)!;
    for (const x of d.bloques) {
      for (const y of d.bloques) {
        if (x.id >= y.id) continue;
        const separados = x.x + x.ancho <= y.x || y.x + y.ancho <= x.x || x.y + x.alto <= y.y || y.y + y.alto <= x.y;
        expect(separados).toBe(true);
      }
      for (const t of x.textos) {
        expect(t.y).toBeLessThanOrEqual(x.alto);
        expect(anchoTexto(t.texto, t.letra, t.negrita)).toBeLessThanOrEqual(x.ancho);
      }
    }
  });

  it('respeta los filtros e incluye las evaluaciones con hora', () => {
    const m = materia('a', 1, {
      bloques: [b('1', semana[0], 480, 600)],
      evaluaciones: [{ id: 'e', tipo: 'simple', nombre: 'Parcial', pesoEnMateria: 10, tipoNota: 'numero', nota: null, notaMaxima: 12, fecha: semana[1], hora: 600, salon: 'Aula 9' }],
    } as Partial<Materia>);
    expect(datosImagenHorario([m], config, semana)!.bloques[1].textos.map(t => t.texto)).toEqual(['Materia a', 'Parcial', '10:00-11:00']);
    expect(datosImagenHorario([m], { ...config, horarioFiltroOcultarEvaluaciones: true }, semana)!.bloques).toHaveLength(1);
    expect(datosImagenHorario([m], { ...config, horarioFiltroOcultos: ['teorica'] }, semana)!.bloques).toHaveLength(1);
  });

  it('título de la semana', () => {
    expect(tituloSemana(semana)).toBe('Semana del 14 al 20 de diciembre');
    expect(tituloSemana(['2026-12-28', '2027-01-03'])).toBe('Semana del 28 de diciembre al 3 de enero');
  });
});

describe('texto en renglones', () => {
  it('parte por palabras y corta con puntos suspensivos', () => {
    expect(recortarLineas('Cálculo', 200, 22, 2)).toEqual(['Cálculo']);
    const r = recortarLineas('Probabilidad y Estadística para Ingeniería', 160, 22, 2);
    expect(r).toHaveLength(2);
    expect(r[1].endsWith('…')).toBe(true);
    expect(recortarLineas('Introducción', 90, 22, 2)).toEqual(['Introd-', 'ucción']);
    expect(recortarLineas('', 100, 22, 2)).toEqual([]);
  });
});

describe('imagen del avance', () => {
  const base = { creditos: 120, creditosTotal: 360, exoneradas: 14, materias: 40, promedio: 8.456, notaMaxima: 12, labelExonerado: 'Exoneradas' };
  it('con créditos, el % es sobre los créditos', () => {
    const d = datosAvance(base);
    expect(d.pct).toBe(33);
    expect(d.cifras).toEqual([{ valor: '120 / 360', etiqueta: 'Créditos' }, { valor: '14 / 40', etiqueta: 'Exoneradas' }]);
    expect(d.promedio).toEqual({ valor: '8,46 / 12', etiqueta: 'Promedio' });
  });
  it('sin créditos usa las materias; sin notas no hay promedio', () => {
    const d = datosAvance({ ...base, creditos: 0, creditosTotal: 0, promedio: null });
    expect(d.pct).toBe(35);
    expect(d.cifras).toHaveLength(1);
    expect(d.promedio).toBeNull();
    expect(datosAvance({ ...base, creditosTotal: 0, exoneradas: 0, materias: 0 }).pct).toBe(0);
  });
});
