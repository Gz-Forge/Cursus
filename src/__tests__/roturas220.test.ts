const mockMem = new Map<string, string>();
jest.mock('../utils/storage', () => ({
  storage: {
    getItem: async (k: string) => mockMem.get(k) ?? null,
    setItem: async (k: string, v: string) => { mockMem.set(k, v); },
    removeItem: async (k: string) => { mockMem.delete(k); },
    getAllKeys: async () => [...mockMem.keys()],
  },
}));

import { useStore, CONFIG_DEFAULT } from '../store/useStore';
import { aplicarEnPerfil } from '../utils/aplicarEnPerfil';
import { calcularEstadoFinal, conNumerosDe, renumerarMaterias } from '../utils/calculos';
import { creditosPorTipo } from '../utils/minimosTipo';
import { empezarACursar, dejarDeCursar } from '../utils/cursando';
import { jsonAMaterias, mergeImportar, repartirEvaluaciones } from '../utils/importExport';
import { leerExportacionCompleta } from '../utils/importCompleto';
import { cambioDeMaximo } from '../utils/numerosNotas';
import { finVigente, periodosTerminadosPendientes, proximoPeriodo, vecesADescontar } from '../utils/periodosExamen';
import { perfilesDanados } from '../utils/perfiles';
import { repararMaterias } from '../utils/repararMaterias';
import type { Config, Materia } from '../types';

const st = () => useStore.getState();
const previasDe = (ms: Materia[], nombre: string) =>
  ms.find(m => m.nombre === nombre)!.previasNecesarias.map(n => ms.find(m => m.numero === n)?.nombre);

beforeEach(async () => { mockMem.clear(); await st().cargar(); });

describe('1: editar una materia no cambia las previas de otra', () => {
  const base = () => jsonAMaterias([
    { nombre: 'Alfa', semestre: 1 }, { nombre: 'Beta', semestre: 1 },
    { nombre: 'Gama', semestre: 2 }, { nombre: 'Eco', semestre: 3, previas: ['Beta'] },
  ], 3);

  it('dos guardados seguidos con el número viejo del formulario', () => {
    let ms = base();
    let form = { ...ms[0], semestre: 2 };
    ms = renumerarMaterias(ms, form);
    form = { ...form, creditosQueDA: 8 };
    ms = renumerarMaterias(ms, form);
    expect(previasDe(ms, 'Eco')).toEqual(['Beta']);
    expect(ms.map(m => m.numero)).toEqual([1, 2, 3, 4]);
  });

  it('una previa agregada después de mover la materia es la que se eligió', () => {
    let ms = base();
    let form: Materia = { ...ms[0], semestre: 4 };
    ms = renumerarMaterias(ms, form);
    form = conNumerosDe(form, ms.find(m => m.id === form.id)!);
    form = { ...form, previasNecesarias: [ms.find(m => m.nombre === 'Beta')!.numero] };
    ms = renumerarMaterias(ms, form);
    expect(previasDe(ms, 'Alfa')).toEqual(['Beta']);
  });

  it('las previas del formulario siguen a la materia cuando pasa por delante de ellas', () => {
    let ms = base();
    let form: Materia = ms.find(m => m.nombre === 'Eco')!;
    for (const semestre of [1, 12]) {
      form = { ...form, semestre };
      ms = renumerarMaterias(ms, form);
      form = conNumerosDe(form, ms.find(m => m.id === form.id)!);
    }
    expect(previasDe(ms, 'Eco')).toEqual(['Beta']);
    expect(conNumerosDe(form, ms.find(m => m.id === form.id)!)).toBe(form);
  });
});

describe('2: agregar materias de un archivo no pisa las que ya están', () => {
  it('ids repetidos entre archivos', () => {
    const viejas = jsonAMaterias([{ nombre: 'Matemática', semestre: 1 }, { nombre: 'Física', semestre: 2, previas: ['Matemática'] }], 3)
      .map(m => ({ ...m, usarNotaManual: true, notaManual: 95 }));
    // El número de la nueva coincide con el que tiene el id de una vieja
    viejas[0].id = 'importada_3_0';
    const ms = mergeImportar(viejas, [{ nombre: 'Química', semestre: 1 }], 'solo_nuevas', 3);
    expect(new Set(ms.map(m => m.id)).size).toBe(3);
    const final = renumerarMaterias(ms, ms[0]);
    expect(final.map(m => [m.nombre, m.notaManual])).toEqual([['Matemática', 95], ['Química', null], ['Física', 95]]);
    expect(previasDe(final, 'Física')).toEqual(['Matemática']);
  });

  it('ids de evaluaciones repetidos dentro del archivo', () => {
    const ev = () => ({ id: '1', tipo: 'simple' as const, nombre: 'P', pesoEnMateria: 100, tipoNota: 'numero' as const, nota: 5, notaMaxima: 10 });
    const ms = mergeImportar([], [{ nombre: 'A', semestre: 1, evaluaciones: [ev()] }, { nombre: 'B', semestre: 1, evaluaciones: [ev()] }], 'solo_nuevas', 3);
    expect(ms[0].evaluaciones[0].id).not.toBe(ms[1].evaluaciones[0].id);
  });
});

describe('3 y 4: datos con la forma equivocada no dejan la app sin abrir', () => {
  const archivo = (extra: object) => ({
    version: 2,
    perfiles: [{ nombre: 'P', materias: [{ id: 'x', cursando: false, numero: 1, nombre: 'X', semestre: 1, creditosQueDA: 5, oportunidadesExamen: 3, evaluaciones: [], ...extra }] }],
  });
  const sinTipo = { evaluaciones: [{ nombre: 'Parcial', pesoEnMateria: 100, nota: 9, notaMaxima: 10 }] };

  it('importar en otro perfil y borrar el actual', async () => {
    await st().crearPerfil('Actual');
    const actual = st().perfilActivoId;
    const [perfil] = leerExportacionCompleta(archivo(sinTipo), 3);
    await aplicarEnPerfil('p1', perfil, { nombre: 'P', renombrar: true });
    await st().eliminarPerfil(actual);
    await st().cargar();
    expect(st().perfilActivoId).toBe('p1');
    expect(calcularEstadoFinal(st().materias[0], st().config)).toBe('exonerado');
  });

  it('un perfil que ya quedó guardado así vuelve a abrir', async () => {
    mockMem.set('@tabla_cursos_perfil_p1', JSON.stringify({ materias: archivo({ ...sinTipo, tipoFormacion: 5 }).perfiles[0].materias, config: {} }));
    await st().cargar();
    expect(st().materias[0].evaluaciones[0]).toMatchObject({ tipo: 'simple', nota: 9 });
    expect(() => creditosPorTipo(st().materias, () => 'exonerado')).not.toThrow();
  });

  it('una materia ilegible marca el perfil como dañado en vez de trabar el arranque', async () => {
    mockMem.set('@tabla_cursos_perfil_p1', JSON.stringify({ materias: [null], config: {} }));
    await st().cargar();
    expect(perfilesDanados()).toEqual(['p1']);
    expect(mockMem.get('@tabla_cursos_perfil_p1')).toContain('null');
  });

  it('tipo de formación numérico: se descarta al importar', () => {
    expect(leerExportacionCompleta(archivo({ tipoFormacion: 5 }), 3)[0].materias[0].tipoFormacion).toBeUndefined();
    expect(jsonAMaterias([{ nombre: 'A', semestre: 1, tipo_formacion: 5 as any }], 3)[0].tipoFormacion).toBeUndefined();
  });

  it('una evaluación sin nota queda pendiente', () => {
    const [m] = leerExportacionCompleta(archivo({ evaluaciones: [{ tipo: 'simple', nombre: 'P', pesoEnMateria: 100, notaMaxima: 10 }] }), 3)[0].materias;
    expect(calcularEstadoFinal(m, CONFIG_DEFAULT)).toBe('por_cursar');
  });

  it('lo que está bien no se toca', () => {
    const ms = jsonAMaterias([{ nombre: 'A', semestre: 1, tipo_formacion: 'Básica' }], 3);
    expect(repararMaterias(ms)).toBe(ms);
  });
});

describe('7 y 8: cambiar el máximo no infla la nota', () => {
  it('0 y vacío no se aplican', () => {
    expect(cambioDeMaximo(0, 1, true)).toBeNull();
    expect(cambioDeMaximo(null, 1, true)).toBeNull();
  });
  it('menor que la nota: espera a terminar y ahí ajusta la nota', () => {
    expect(cambioDeMaximo(1, 10, false)).toBeNull();
    expect(cambioDeMaximo(12, 10, false)).toEqual({ notaMaxima: 12, nota: 10 });
    expect(cambioDeMaximo(5, 10, true)).toEqual({ notaMaxima: 5, nota: 5 });
    expect(cambioDeMaximo(5, null, false)).toEqual({ notaMaxima: 5, nota: null });
  });
});

describe('12: período anual que cruza fin de año', () => {
  const p = { inicio: '20-12', fin: '10-01' };
  const cfg = (ejec: string[] = []): Config => ({ ...CONFIG_DEFAULT, examenRepetirCiclo: true, periodosExamen: [p], fechasEjecutadas: ejec });

  it('no descuenta mientras está en curso y sí al terminar', () => {
    expect(periodosTerminadosPendientes(cfg(), '2026-12-21')).toEqual([]);
    expect(periodosTerminadosPendientes(cfg(), '2027-01-09')).toEqual([]);
    expect(periodosTerminadosPendientes(cfg(), '2027-01-11')).toEqual(['2027-01-10']);
    expect(periodosTerminadosPendientes(cfg(['2027-01-10']), '2027-12-19')).toEqual([]);
    expect(finVigente(p, true, '2026-12-20')).toBe('2027-01-10');
  });

  it('próximo período', () => {
    expect(proximoPeriodo(cfg(), '2026-12-21')).toEqual({ inicio: '2026-12-20', fin: '2027-01-10' });
    expect(proximoPeriodo(cfg(), '2027-01-05')).toEqual({ inicio: '2026-12-20', fin: '2027-01-10' });
    expect(proximoPeriodo(cfg(), '2027-02-01')).toEqual({ inicio: '2027-12-20', fin: '2028-01-10' });
  });
});

describe('6: importar evaluaciones con la materia repetida', () => {
  const ev = (nombre: string): any => ({ id: 'e1', tipo: 'simple', nombre, pesoEnMateria: 50, nota: null, notaMaxima: 10 });

  it('se juntan todas, sin ids repetidos', () => {
    const ms = jsonAMaterias([{ nombre: 'Física', semestre: 1 }, { nombre: 'Química', semestre: 1 }], 3);
    const { porMateria, procesadas } = repartirEvaluaciones(ms, [
      { materia: 'Física', evaluaciones: [ev('Parcial 1')] },
      { materia: ' física ', evaluaciones: [ev('Parcial 2')] },
      { materia: 2, evaluaciones: [ev('Oral')] },
      { materia: 'No existe', evaluaciones: [ev('X')] },
    ]);
    const fisica = porMateria.get(ms[0].id)!;
    expect(fisica.map(e => e.nombre)).toEqual(['Parcial 1', 'Parcial 2']);
    expect(fisica[0].id).not.toBe(fisica[1].id);
    expect(porMateria.get(ms[1].id)!.map(e => e.nombre)).toEqual(['Oral']);
    expect(procesadas).toBe(3);
  });
});

describe('10: marcar y desmarcar Cursando no regala oportunidades', () => {
  const base = (): Materia => ({
    ...jsonAMaterias([{ nombre: 'A', semestre: 1 }], 0)[0], usarNotaManual: true, notaManual: 65, fechaInicioPlazo: '2025-03-01',
  });

  it('sin notas nuevas vuelve a como estaba', () => {
    const m = base();
    const cursando = empezarACursar(m, 3);
    expect(cursando).toMatchObject({ cursando: true, oportunidadesExamen: 3 });
    expect(dejarDeCursar(cursando)).toEqual(m);
    expect(calcularEstadoFinal(dejarDeCursar(cursando), CONFIG_DEFAULT)).toBe('recursar');
  });

  it('marcar dos veces no pierde lo anterior', () => {
    expect(dejarDeCursar(empezarACursar(empezarACursar(base(), 3), 3)).oportunidadesExamen).toBe(0);
  });

  it('con una nota nueva quedan las repuestas', () => {
    const fin = dejarDeCursar({ ...empezarACursar(base(), 3), notaManual: 70 });
    expect(fin.oportunidadesExamen).toBe(3);
    expect(fin).not.toHaveProperty('antesDeCursar');
    expect(fin.fechaInicioPlazo).toBeUndefined();
  });

  it('respeta las oportunidades cambiadas a mano', () => {
    expect(dejarDeCursar({ ...empezarACursar(base(), 3), oportunidadesExamen: 1 }).oportunidadesExamen).toBe(1);
  });
});

describe('13 y 14: cada período terminado descuenta una vez', () => {
  const cfg = (x: Partial<Config>): Config => ({ ...CONFIG_DEFAULT, modoExamen: 'automatico', examenRepetirCiclo: true, ...x });
  const revisar = (c: Config, hoy: string) => {
    const p = periodosTerminadosPendientes(c, hoy);
    return [p, vecesADescontar(c, p)];
  };
  const dic = { inicio: '10-12', fin: '31-12' };
  const jul = { inicio: '01-07', fin: '15-07' };

  it('terminó el 31/12 y se abre en enero', () => {
    expect(revisar(cfg({ periodosExamen: [dic], examenRevisadoHasta: '2026-12-20' }), '2027-01-02')).toEqual([['2026-12-31'], 1]);
    expect(revisar(cfg({ periodosExamen: [dic], examenRevisadoHasta: '2027-01-02', fechasEjecutadas: ['2026-12-31'] }), '2027-01-03')).toEqual([[], 0]);
  });

  it('el que cruza fin de año no se cuenta dos veces', () => {
    const cruza = { inicio: '20-12', fin: '10-01' };
    expect(revisar(cfg({ periodosExamen: [cruza], examenRevisadoHasta: '2026-12-21' }), '2027-01-11')).toEqual([['2027-01-10'], 1]);
  });

  it('dos períodos sin abrir la app descuentan dos', () => {
    expect(revisar(cfg({ periodosExamen: [jul, dic], examenRevisadoHasta: '2026-06-01' }), '2027-01-02')[1]).toBe(2);
  });

  it('cargar varios ya terminados descuenta uno, como antes', () => {
    const fechas = [{ inicio: '2026-02-01', fin: '2026-02-10' }, { inicio: '2026-07-01', fin: '2026-07-10' }];
    expect(revisar(cfg({ examenRepetirCiclo: false, periodosExamen: fechas, examenRevisadoHasta: '2026-12-20' }), '2026-12-21')[1]).toBe(1);
    expect(revisar(cfg({ examenRepetirCiclo: false, periodosExamen: fechas }), '2026-12-21')[1]).toBe(1);
  });

  it('el descuento no baja de 0 y deja un uso por oportunidad', async () => {
    const m = (id: string, op: number) => ({ ...jsonAMaterias([{ nombre: id, semestre: 1 }], op)[0], id, usarNotaManual: true, notaManual: 65 });
    mockMem.set('@tabla_cursos_perfil_p1', JSON.stringify({ materias: [m('a', 3), m('b', 1)], config: {} }));
    await st().cargar();
    expect(st().decrementarPeriodoExamen(2).map(x => x.id)).toEqual(['b']);
    expect(st().materias.map(x => [x.oportunidadesExamen, x.historialOportunidades?.length])).toEqual([[1, 2], [0, 1]]);
  });
});
