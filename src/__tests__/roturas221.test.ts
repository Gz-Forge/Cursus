const mockMem = new Map<string, string>();
jest.mock('../utils/storage', () => ({
  storage: {
    getItem: async (k: string) => mockMem.get(k) ?? null,
    setItem: async (k: string, v: string) => { mockMem.set(k, v); },
    removeItem: async (k: string) => { mockMem.delete(k); },
    getAllKeys: async () => [...mockMem.keys()],
  },
}));

import { useStore, guardador, CONFIG_DEFAULT } from '../store/useStore';
import { datosAvance } from '../utils/avanceCarrera';
import { ayudaNotaExamen } from '../utils/ayudas';
import { coincideMateria } from '../utils/busqueda';
import {
  agruparPorTipo, ajustarFechaPlazo, creditosAcumulados, cuellosDeBotella, materiasDisponibles, materiasQueTraba, porcentajeAvance,
} from '../utils/calculos';
import { fechaCercana } from '../utils/calendario';
import { sanitizarConfigImportada } from '../utils/configImport';
import { fechaUltimaRegular, idCopia, idsABorrar } from '../utils/copias';
import { analizarUmbral, enEscala, porcentajeNecesario } from '../utils/cuantoNecesito';
import { dejarDeCursar, empezarACursar } from '../utils/cursando';
import { limpiarMateriaParaExportar } from '../utils/exportPayload';
import { generarICS, nombresTipoDe } from '../utils/exportarICS';
import { contarMateriasPorTipo } from '../utils/formulario';
import { repartirHorarios, sumarBloques } from '../utils/horarioImportExport';
import { jsonAMaterias } from '../utils/importExport';
import { actualizarLogros, avanceDe, logrosDeshechos, logrosGanados } from '../utils/logros';
import { barrasNotasObtenidas } from '../utils/metricas';
import { creditosPorTipo, evaluarMinimos } from '../utils/minimosTipo';
import { useAvisos } from '../utils/avisos';
import { borradoEvaluacion } from '../utils/deshacer';
import { periodosTerminadosPendientes } from '../utils/periodosExamen';
import { borrarEnMateria } from '../utils/useBorradoConDeshacer';
import { perfilesDanados, recortarNombre } from '../utils/perfiles';
import { repararMaterias } from '../utils/repararMaterias';
import type { BloqueHorario, Config, Evaluacion, Materia } from '../types';

const st = () => useStore.getState();
const mats = (...nombres: string[]): Materia[] => jsonAMaterias(nombres.map(nombre => ({ nombre, semestre: 1 })), 3);
const bloque = (fecha: string, extra: Partial<BloqueHorario> = {}): BloqueHorario =>
  ({ id: 'mismo', fecha, horaInicio: 480, horaFin: 540, tipo: 'teorica', ...extra });
const ev = (id: string, nota: number | null, pesoEnMateria = 50): Evaluacion =>
  ({ id, tipo: 'simple', nombre: id, pesoEnMateria, tipoNota: 'numero', nota, notaMaxima: 12 });

beforeEach(async () => { mockMem.clear(); await st().cargar(); });

describe('1 y 2: día y mes sin año', () => {
  it('conserva el año de la clase', () => {
    expect(fechaCercana(5, 3, '2027-03-05')).toBe('2027-03-05');
    expect(fechaCercana(6, 3, '2025-03-05')).toBe('2025-03-06');
  });
  it('pasa al año más cercano al cruzar fin de año', () => {
    expect(fechaCercana(4, 1, '2026-12-28')).toBe('2027-01-04');
    expect(fechaCercana(28, 12, '2027-01-04')).toBe('2026-12-28');
  });
  it('rechaza días que no existen', () => {
    expect(fechaCercana(31, 2, '2027-02-20')).toBeNull();
    expect(fechaCercana(0, 5, '2027-02-20')).toBeNull();
    expect(fechaCercana(29, 2, '2028-02-20')).toBe('2028-02-29');
  });
});

describe('3: cada materia con sus propios bloques', () => {
  it('el mismo horario en dos materias tiene ids distintos', () => {
    const [a, b] = mats('Alfa', 'Beta').map(m => sumarBloques(m, [bloque('2027-03-01')]));
    expect(a.bloques![0].id).not.toBe(b.bloques![0].id);
    expect(sumarBloques(a, [bloque('2027-03-01')])).toBe(a);
  });
  it('repara los ids repetidos ya guardados, siempre igual', () => {
    const lista = mats('Alfa', 'Beta').map(m => ({ ...m, bloques: [bloque('2027-03-01')] }));
    const una = repararMaterias(lista)!;
    expect(una[0].bloques![0].id).toBe('mismo');
    expect(una[1].bloques![0].id).not.toBe('mismo');
    expect(repararMaterias(lista)).toEqual(una);
    expect(repararMaterias(una)).toBe(una);
  });
});

describe('4, 5 y 22: importar horarios', () => {
  const imp = (id: string, numero: number, nombre: string, ...fechas: string[]) =>
    ({ id, numero, nombre, bloques: fechas.map(f => bloque(f)) });

  it('manda el nombre, no el número', () => {
    const lista = mats('Alfa', 'Beta');
    const r = repartirHorarios(lista, [imp('', 1, 'BETA', '2027-03-01')]);
    expect(r.cambiadas.map(m => m.nombre)).toEqual(['Beta']);
  });
  it('un número de otra carrera no alcanza', () => {
    const r = repartirHorarios(mats('Alfa'), [imp('', 1, 'Química', '2027-03-01')]);
    expect(r).toEqual({ cambiadas: [], encontradas: 0, sinMateria: ['Química'], repetidas: [] });
  });
  it('la misma materia repetida en el archivo suma todo', () => {
    const r = repartirHorarios(mats('Alfa'), [imp('', 1, 'Alfa', '2027-03-01'), imp('', 1, 'Alfa', '2027-03-02')]);
    expect(r.encontradas).toBe(1);
    expect(r.cambiadas).toHaveLength(1);
    expect(r.cambiadas[0].bloques!.map(b => b.fecha)).toEqual(['2027-03-01', '2027-03-02']);
  });
  it('reconoce por id una materia renombrada', () => {
    const [m] = mats('Alfa').map(x => ({ ...x, id: 'uuid-1' }));
    expect(repartirHorarios([m], [imp('uuid-1', 9, 'Nombre viejo', '2027-03-01')]).encontradas).toBe(1);
  });
});

describe('7: dos pestañas', () => {
  const clave = () => `@tabla_cursos_perfil_${st().perfilActivoId}`;
  it('toma lo que guardó la otra', async () => {
    st().guardarMateria(mats('Alfa')[0]);
    await guardador.vaciar();
    const guardado = JSON.parse(mockMem.get(clave())!);
    guardado.materias[0].nombre = 'De la otra';
    mockMem.set(clave(), JSON.stringify(guardado));
    await st().recargarDeOtraPestana(clave());
    expect(st().materias[0].nombre).toBe('De la otra');
  });
  it('no pisa lo que se está guardando acá', async () => {
    st().guardarMateria(mats('Alfa')[0]);
    await st().recargarDeOtraPestana(clave());
    expect(st().materias.map(m => m.nombre)).toEqual(['Alfa']);
  });
});

describe('8: perfil sin contenido', () => {
  it('se avisa en vez de mostrarlo vacío', async () => {
    mockMem.delete(`@tabla_cursos_perfil_${st().perfilActivoId}`);
    await st().cargar();
    expect(perfilesDanados()).toEqual([st().perfilActivoId]);
  });
  it('la primera vez que se abre la app no hay ningún aviso', () => {
    expect(perfilesDanados()).toEqual([]);
  });
  it('un perfil nuevo tampoco', async () => {
    await st().crearPerfil('Otro');
    await st().cargar();
    expect(perfilesDanados()).toEqual([]);
  });
});

describe('9: copias con fecha futura', () => {
  const ahora = new Date(2026, 11, 21).getTime();
  const futura = idCopia(ahora + 400 * 864e5, 'automatica');
  const hoy = idCopia(ahora, 'automatica');
  const ayer = idCopia(ahora - 864e5, 'automatica');
  it('la recién hecha no se borra', () => {
    expect(idsABorrar([futura, hoy], 1, ahora)).toEqual([futura]);
    expect(idsABorrar([futura, hoy, ayer], 2, ahora)).toEqual([futura]);
  });
  it('no cuenta como la última', () => {
    expect(fechaUltimaRegular([futura, ayer], ahora)).toBe(ahora - 864e5);
  });
});

describe('6, 10, 20 y 21: ajustes', () => {
  it('las oportunidades guardadas con decimales pasan a enteras', async () => {
    const clave = `@tabla_cursos_perfil_${st().perfilActivoId}`;
    const [m] = mats('Alfa');
    mockMem.set(clave, JSON.stringify({ materias: [{ ...m, oportunidadesExamen: 2.5 }], config: { ...CONFIG_DEFAULT, oportunidadesExamenDefault: 2.5 } }));
    await st().cargar();
    expect(st().config.oportunidadesExamenDefault).toBe(2);
    expect(st().materias[0].oportunidadesExamen).toBe(2);
  });
  it('un máximo enorme no arma millones de columnas', () => {
    expect(barrasNotasObtenidas([{ valor: 5, item: 1 }], { modo: 'exacta', redondeo: 'abajo', eje: 'completo', notaMaxima: 1e8 }).length).toBeLessThanOrEqual(1001);
  });
  const periodos = (...p: [string, string][]) => sanitizarConfigImportada({
    examenRepetirCiclo: true, periodosExamen: p.map(([inicio, fin]) => ({ inicio, fin })),
  }).config.periodosExamen;
  it('importa un período que cruza fin de año', () => {
    expect(periodos(['20-12', '10-01'])).toEqual([{ inicio: '20-12', fin: '10-01' }]);
  });
  it('descarta fechas que no existen', () => {
    expect(periodos(['31-02', '05-03'], ['10-02', '29-02'])).toEqual([{ inicio: '10-02', fin: '29-02' }]);
    expect(sanitizarConfigImportada({ fechasLimiteExamen: ['2027-02-31', '2027-02-28'] }).config.fechasLimiteExamen).toEqual(['2027-02-28']);
  });
});

describe('11: deshacer el borrado de una evaluación', () => {
  const borrarA = () => {
    const m: Materia = { ...mats('Alfa')[0], evaluaciones: [ev('a', 5), ev('b', 6)] };
    st().guardarMateria(m);
    borrarEnMateria(st().materias[0], borradoEvaluacion(m, 'a'), 'a: evaluación borrada');
    return useAvisos.getState().aviso!.accion!.onPress;
  };
  it('avisa si con la recuperada se pasa del 100%', () => {
    const deshacer = borrarA();
    st().guardarMateria({ ...st().materias[0], evaluaciones: [...st().materias[0].evaluaciones, ev('c', null)] });
    deshacer();
    expect(st().materias[0].evaluaciones.map(e => e.id)).toEqual(['a', 'b', 'c']);
    expect(useAvisos.getState().aviso!.mensaje).toContain('Sobran 50%');
  });
  it('si no sobra nada no dice nada', () => {
    borrarA()();
    expect(st().materias[0].evaluaciones).toHaveLength(2);
    expect(useAvisos.getState().aviso!.mensaje).not.toContain('Sobran');
  });
});

describe('14: un período ya descontado', () => {
  it('no vuelve a descontar al cargarlo de nuevo si queda la marca', () => {
    const cfg: Config = { ...CONFIG_DEFAULT, periodosExamen: [{ inicio: '2026-12-01', fin: '2026-12-10' }] };
    const hoy = '2026-12-21';
    expect(periodosTerminadosPendientes(cfg, hoy)).toEqual(['2026-12-10']);
    expect(periodosTerminadosPendientes({ ...cfg, fechasEjecutadas: ['2026-12-10'] }, hoy)).toEqual([]);
  });
});

describe('12: marcar y desmarcar Cursando', () => {
  const m = (): Materia => ({ ...mats('Alfa')[0], oportunidadesExamen: 1, evaluaciones: [ev('a', 5), ev('b', null)] });
  it('borrar o agregar una evaluación sin nota no regala oportunidades', () => {
    const c = empezarACursar(m(), 3);
    expect(dejarDeCursar({ ...c, evaluaciones: [c.evaluaciones[0]] }).oportunidadesExamen).toBe(1);
    expect(dejarDeCursar({ ...c, evaluaciones: [...c.evaluaciones, ev('c', null)] }).oportunidadesExamen).toBe(1);
  });
  it('una nota nueva sí cuenta', () => {
    const c = empezarACursar(m(), 3);
    expect(dejarDeCursar({ ...c, evaluaciones: [ev('a', 5), ev('b', 9)] }).oportunidadesExamen).toBe(3);
  });
  it('entiende lo guardado por la versión anterior', () => {
    const grupo: Evaluacion = {
      id: 'g', tipo: 'grupo', nombre: 'g', pesoEnMateria: 50,
      subEvaluaciones: [{ id: 's', nombre: 's', tipoNota: 'numero', nota: 7, notaMaxima: 12 }],
    } as Evaluacion;
    const c = empezarACursar({ ...m(), evaluaciones: [ev('a', 5), ev('b', null), grupo] }, 3);
    const viejo = JSON.stringify([c.usarNotaManual, c.notaManual, !!c.esNotaExamen, [[5, 12], [null, 12], [[7, 12]]]]);
    expect(dejarDeCursar({ ...c, antesDeCursar: { ...c.antesDeCursar!, notas: viejo } }).oportunidadesExamen).toBe(1);
  });
});

describe('13: el plazo no se reinicia', () => {
  it('cambiar "Aplica a" y volver conserva la fecha', () => {
    const cfg: Config = { ...CONFIG_DEFAULT, usarEstadoAprobado: true, plazoExamenAnios: 2, plazoExamenAplica: 'reprobadas' } as Config;
    const m: Materia = { ...mats('Alfa')[0], usarNotaManual: true, notaManual: cfg.umbralAprobacion, fechaInicioPlazo: '2025-01-10' };
    expect(ajustarFechaPlazo(m, cfg, new Date(2026, 11, 21)).fechaInicioPlazo).toBe('2025-01-10');
  });
});

describe('15, 16 y 18: cuánto necesitás', () => {
  it('no dice que no se llega por ruido de decimales', () => {
    const obtenido = (8 / 12) * 20 + (4 / 12) * 50;
    const a = analizarUmbral(obtenido, 30, 60);
    expect(a.tipo).toBe('posible');
    expect(a.necesario).toBeLessThanOrEqual(1);
    expect(analizarUmbral(29.99, 30, 60).tipo).toBe('imposible');
  });
  it('los mínimos se redondean hacia arriba', () => {
    expect(porcentajeNecesario(0.783)).toBe(79);
    expect(porcentajeNecesario(0.07 * 10)).toBe(70);
    expect(enEscala(0.783, { tipoNota: 'numero', notaMaxima: 12 })).toBe('9,4 / 12');
    expect(enEscala(0.77, { tipoNota: 'numero', notaMaxima: 12 })).toBe('9,3 / 12');
  });
  it('la ayuda no muestra una nota que no alcanza', () => {
    expect(ayudaNotaExamen(true, { ...CONFIG_DEFAULT, notaMaxima: 12, umbralExamenExoneracion: 87 })).toContain('10,44');
  });
});

describe('17: créditos con decimales', () => {
  const tres = () => mats('A', 'B', 'C').map(m => ({ ...m, creditosQueDA: 7.1, usarNotaManual: true, notaManual: 100, tipoFormacion: 'X' }));
  it('7,1 tres veces alcanza para 21,3', () => {
    const [d] = mats('D');
    const lista = [...tres(), { ...d, numero: 4, creditosNecesarios: 21.3 }];
    expect(creditosAcumulados(lista, CONFIG_DEFAULT)).toBe(21.3);
    expect(materiasDisponibles(lista, CONFIG_DEFAULT)).toEqual([4]);
    expect(evaluarMinimos([{ creditos: 21.3, tipos: ['x'] }], creditosPorTipo(tres(), () => 'exonerado'))[0].faltan).toBe(0);
  });
});

describe('19: exportar sin notas', () => {
  const m: Materia = {
    ...empezarACursar({ ...mats('Alfa')[0], oportunidadesExamen: 1, fechaInicioPlazo: '2025-01-10', evaluaciones: [ev('a', 3)] }, 3),
    historialOportunidades: [{ fecha: '2026-01-01', origen: 'manual' }],
  } as Materia;
  it('no deja rastros de cómo le fue', () => {
    const out = limpiarMateriaParaExportar({ ...m, fechaInicioPlazo: '2025-01-10', oportunidadesExamen: 1 },
      { inclNotas: false, inclEvaluaciones: true, inclHorarios: true }, CONFIG_DEFAULT);
    expect(out.antesDeCursar).toBeUndefined();
    expect(out.historialOportunidades).toBeUndefined();
    expect(out.fechaInicioPlazo).toBeUndefined();
    expect(out.oportunidadesExamen).toBe(CONFIG_DEFAULT.oportunidadesExamenDefault);
  });
  it('con todo incluido se conserva', () => {
    const out = limpiarMateriaParaExportar(m, { inclNotas: true, inclEvaluaciones: true, inclHorarios: true }, CONFIG_DEFAULT);
    expect(out.antesDeCursar).toEqual(m.antesDeCursar);
    expect(out.historialOportunidades).toHaveLength(1);
  });
});

describe('23 y 24: logros', () => {
  const a = (...l: [string, number, boolean][]) => avanceDe(l.map(([id, semestre, exonerada]) => ({ id, semestre, exonerada })));
  const antes = a(['x', 1, true], ['y', 1, false], ['z', 3, false]);
  it('borrar o mover la pendiente no es un logro', () => {
    expect(logrosGanados(antes, a(['x', 1, true], ['z', 3, false]))).toEqual([]);
    expect(logrosGanados(antes, a(['x', 1, true], ['y', 3, false], ['z', 3, false]))).toEqual([]);
    expect(logrosGanados(antes, a(['x', 1, true]))).toEqual([]);
  });
  it('exonerarla sí, y la última completa la carrera', () => {
    const uno = a(['x', 1, true], ['y', 1, true], ['z', 3, false]);
    expect(logrosGanados(antes, uno)).toEqual([{ tipo: 'semestre', numero: 1 }, { tipo: 'anio', numero: 1 }]);
    expect(logrosGanados(uno, a(['x', 1, true], ['y', 1, true], ['z', 3, true])).map(l => l.tipo)).toEqual(['semestre', 'anio', 'carrera']);
  });
  it('corregir una nota quita el logro de hoy, no los viejos; agregar o borrar materias no quita nada', () => {
    const lleno = a(['x', 1, true], ['y', 1, true], ['z', 3, false]);
    const des = logrosDeshechos(lleno, antes);
    expect(des).toEqual([{ tipo: 'semestre', numero: 1 }, { tipo: 'anio', numero: 1 }]);
    const logros = [{ tipo: 'semestre' as const, numero: 1, fecha: '2026-12-21' }, { tipo: 'anio' as const, numero: 1, fecha: '2026-01-01' }];
    expect(actualizarLogros(logros, [], des, '2026-12-21')).toEqual([logros[1]]);
    expect(logrosDeshechos(lleno, a(['x', 1, true], ['y', 1, true], ['n', 1, false], ['z', 3, false]))).toEqual([]);
    expect(logrosDeshechos(lleno, a(['z', 3, false]))).toEqual([]);
  });
});

describe('25, 26 y 27: métricas', () => {
  it('100% solo si no falta nada', () => {
    expect(porcentajeAvance(398, 400)).toBe(99);
    expect(porcentajeAvance(400, 400)).toBe(100);
    expect(porcentajeAvance(0, 0)).toBe(0);
    expect(datosAvance({ creditos: 399, creditosTotal: 400, exoneradas: 1, materias: 2, promedio: null, notaMaxima: 12, labelExonerado: 'E' }).pct).toBe(99);
  });
  it('la nota máxima con decimales tiene su barra', () => {
    const total = (b: unknown) => JSON.stringify(b);
    expect(total(barrasNotasObtenidas([{ valor: 7.5, item: 'tope' }], { modo: 'exacta', redondeo: 'arriba', eje: 'completo', notaMaxima: 7.5 }))).toContain('tope');
  });
  it('7,999999999999998 es un 8', () => {
    const b = barrasNotasObtenidas([{ valor: 7.999999999999998, item: 'ocho' }], { modo: 'exacta', redondeo: 'abajo', eje: 'con_datos', notaMaxima: 12 });
    expect(JSON.stringify(b)).toContain('"8"');
  });
});

describe('28: cuellos de botella con previas "una u otra"', () => {
  const lista = () => {
    const [a, b, c, d, e] = mats('A', 'B', 'C', 'D', 'E');
    return [a, b, ...[c, d, e].map(m => ({ ...m, semestre: 2, previasOpciones: [[a.numero, b.numero]] }))];
  };
  it('las cuenta mientras nadie cumplió el grupo', () => {
    const l = lista();
    expect(cuellosDeBotella(l, CONFIG_DEFAULT).map(m => m.nombre)).toEqual(['A', 'B']);
    expect(materiasQueTraba(l[0], l, CONFIG_DEFAULT).map(m => m.nombre)).toEqual(['C', 'D', 'E']);
  });
  it('si ya se cumplió con otra, deja de trabar', () => {
    const l = lista();
    l[0] = { ...l[0], usarNotaManual: true, notaManual: 100 };
    expect(cuellosDeBotella(l, CONFIG_DEFAULT)).toEqual([]);
  });
});

describe('29: el mismo tipo escrito distinto', () => {
  const lista = () => mats('A', 'B').map((m, i) => ({ ...m, tipoFormacion: ['Matemática', 'matematica'][i] }));
  it('se cuenta y se agrupa junto', () => {
    expect(contarMateriasPorTipo(lista())).toEqual({ matematica: 2 });
    expect(agruparPorTipo(lista()).map(g => [g.tipo, g.materias.length])).toEqual([['Matemática', 2]]);
  });
});

describe('menores', () => {
  it('nombre con emoji en el límite', () => {
    expect(recortarNombre('a'.repeat(19) + '😀')).toBe('a'.repeat(19));
  });
  it('búsqueda con doble espacio', () => {
    expect(coincideMateria({ nombre: 'Física 1', numero: 9 }, 'fisica  1')).toBe(true);
  });
  it('el calendario usa los nombres de tipo de Ajustes', () => {
    const m = { ...mats('A')[0], bloques: [bloque('2027-03-01')] };
    const cfg = { ...CONFIG_DEFAULT, labelTeorica: 'Clase' };
    expect(generarICS([m], { incluirEvaluaciones: false, nombresTipo: nombresTipoDe(cfg) })).toContain('A · Clase');
  });
});
