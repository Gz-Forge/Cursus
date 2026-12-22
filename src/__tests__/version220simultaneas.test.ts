import { CONFIG_DEFAULT } from '../store/useStore';
import { Config, EstadoMateria, Materia } from '../types';
import { materiasDisponibles, renumerarMaterias } from '../utils/calculos';
import { restaurarMateria } from '../utils/deshacer';
import { reconstruirMaterias } from '../utils/importCompleto';
import { carreraAJson, jsonAMaterias, MateriaJson, mergeImportar, previsualizarImportacion } from '../utils/importExport';
import { caminoA } from '../utils/mapaPrevias';
import { cambiarPrevias, faltanRequisitos, ordenarPrevias, requisitosFaltantes } from '../utils/previas';
import { decodeCarrera, encodeCarrera } from '../utils/qrPayload';

const config: Config = { ...CONFIG_DEFAULT };
const mat = (numero: number, nombre: string, extra: Partial<Materia> = {}): Materia => ({
  id: `m${numero}`, numero, nombre, semestre: numero, creditosQueDA: 10, creditosNecesarios: 0,
  previasNecesarias: [], esPreviaDe: [], cursando: false, usarNotaManual: false, notaManual: null,
  tipoNotaManual: 'numero', evaluaciones: [], oportunidadesExamen: 3, ...extra,
});
const salvada = { usarNotaManual: true, notaManual: 100 };
const cursando = { cursando: true };
const nums = (l: { numero: number }[]) => l.map(x => x.numero);
// 3 pide la 1 salvada, y la 2 salvada o cursándose
const plan = (e1 = {}, e2 = {}) => [
  mat(1, 'A', e1), mat(2, 'B', e2), mat(3, 'C', { previasNecesarias: [1, 2], previasSimultaneas: [2] }),
];

describe('regla: alcanza con estar cursándola', () => {
  it.each([
    ['nada', {}, {}, false], ['la común y nada más', salvada, {}, false], ['la común y B cursando', salvada, cursando, true],
    ['las dos salvadas', salvada, salvada, true], ['la común solo cursando no alcanza', cursando, cursando, false],
  ])('%s', (_n, a, b, habilita) => {
    expect(materiasDisponibles(plan(a, b), config).includes(3)).toBe(habilita);
  });

  it('también dentro de un grupo, y solo para la marcada', () => {
    const con = (e1: object, e2: object) => materiasDisponibles(
      [mat(1, 'A', e1), mat(2, 'B', e2), mat(3, 'C', { previasOpciones: [[1, 2]], previasSimultaneas: [2] })], config).includes(3);
    expect([con({}, cursando), con(cursando, {}), con(salvada, {})]).toEqual([true, false, true]);
  });

  it('el aviso marca cuál se puede cursar a la vez; "aprobada" alcanza aunque no habilite previas', () => {
    const r = (e2: EstadoMateria) => requisitosFaltantes(plan()[2], plan(), m => (m.numero === 2 ? e2 : 'exonerado'), 0, false);
    expect(r('por_cursar').previas.map(p => [p.numero, p.aLaVez])).toEqual([[2, true]]);
    expect([r('cursando'), r('aprobado'), r('recursar')].map(faltanRequisitos)).toEqual([false, false, true]);
  });
});

describe('cambios de números, borrar y deshacer', () => {
  it('ordenarPrevias descarta marcas de materias que ya no son previas', () => {
    expect(ordenarPrevias([1], [[2, 3]], [3, 1, 9, 1]).previasSimultaneas).toEqual([3, 1]);
    expect(ordenarPrevias([1], [], [2]).previasSimultaneas).toBeUndefined();
  });
  it('la marca sigue a la materia al renumerar', () => {
    const l = renumerarMaterias(plan(), mat(99, 'Nueva', { id: 'n', semestre: 1 }));
    const n = (nombre: string) => l.find(m => m.nombre === nombre)!.numero;
    expect(l.find(m => m.nombre === 'C')!.previasSimultaneas).toEqual([n('B')]);
  });
  it.each([
    ['previa común', { previasNecesarias: [1, 2], previasSimultaneas: [2] }, {}],
    ['en un grupo', { previasNecesarias: [], previasOpciones: [[1, 2]], previasSimultaneas: [2] }, {}],
    ['si después se tocó otra previa', { previasNecesarias: [1, 2], previasSimultaneas: [2] }, { nombre: 'C2' }],
  ])('borrar y deshacer la devuelve marcada: %s', (_n, extra, despues) => {
    const antes = [mat(1, 'A'), mat(2, 'B'), mat(3, 'C', extra)];
    const sin = antes.filter(m => m.numero !== 2).map(m => ({ ...m, ...cambiarPrevias(m, n => (n === 2 ? undefined : n)) }));
    expect(sin[1].previasSimultaneas).toBeUndefined();
    const vuelta = restaurarMateria(sin.map(m => (m.id === 'm3' ? { ...m, ...despues } : m)), antes, antes[1]);
    const c = vuelta.find(m => m.id === 'm3')!;
    expect(c.previasSimultaneas).toEqual([vuelta.find(m => m.id === 'm2')!.numero]);
  });
});

describe('archivos y QR', () => {
  const conGrupo = [...plan(), mat(4, 'D', { previasOpciones: [[1, 2]], previasSimultaneas: [1] })];
  it('van aparte de "previas", para que una versión anterior no las exija', () => {
    const json = JSON.parse(JSON.stringify(carreraAJson(conGrupo, []))).materias as MateriaJson[];
    expect([json[2].previas, json[2].previas_a_la_vez]).toEqual([['A'], ['B']]);
    expect([json[3].previas_una_de, json[3].previas_a_la_vez]).toEqual([[['A', 'B']], ['A']]);
    for (const l of [json, decodeCarrera(encodeCarrera(json)).materias]) {
      const r = jsonAMaterias(l, 3);
      expect([r[2].previasNecesarias, r[2].previasSimultaneas]).toEqual([[1, 2], [2]]);
      expect([r[3].previasNecesarias, r[3].previasOpciones, r[3].previasSimultaneas]).toEqual([[], [[1, 2]], [1]]);
      expect(r[1].esPreviaDe).toEqual([3]);
    }
  });

  it('si el archivo la repite en "previas", queda una sola y marcada', () => {
    const r = jsonAMaterias([{ nombre: 'A', semestre: 1 }, { nombre: 'B', semestre: 2, previas: ['A'], previas_a_la_vez: ['A', 'No existe'] }], 3);
    expect([r[1].previasNecesarias, r[1].previasSimultaneas]).toEqual([[1], [1]]);
  });

  it('actualizar: sin el campo se conserva, vacío la quita', () => {
    const de = (j: Partial<MateriaJson>) => {
      const c = mergeImportar(plan(), [{ nombre: 'C', semestre: 3, ...j }], 'actualizar', 3).find(m => m.nombre === 'C')!;
      return [c.previasNecesarias, c.previasSimultaneas];
    };
    expect(de({})).toEqual([[1, 2], [2]]);
    expect(de({ previas: ['A'] })).toEqual([[1, 2], [2]]);
    expect(de({ previas_a_la_vez: [] })).toEqual([[1], undefined]);
    expect(de({ previas: ['A', 'B'], previas_a_la_vez: [] })).toEqual([[1, 2], undefined]);
    const cambian = (j: Partial<MateriaJson>) => previsualizarImportacion(plan(), [{ nombre: 'C', semestre: 3, ...j }], 'actualizar', 3).cambian;
    expect([cambian({}), cambian({ previas: ['A', 'B'], previas_a_la_vez: [] })]).toEqual([[], ['C']]);
  });

  it('rechaza el campo mal escrito y limpia las copias', () => {
    expect(() => mergeImportar([], [{ nombre: 'A', semestre: 1, previas_a_la_vez: 'B' as any }], 'reemplazar', 3)).toThrow('previas_a_la_vez');
    const leer = (previasSimultaneas: any) => reconstruirMaterias({ materias: [plan()[0], plan()[1], { ...plan()[2], previasSimultaneas }] }, 3)[2].previasSimultaneas;
    expect([leer([2, 'x']), leer('roto')]).toEqual([[2], undefined]);
  });
});

describe('camino', () => {
  const nunca = () => false;
  it('la que se cursa a la vez va aparte de las etapas', () => {
    const c = caminoA(plan(), 'm3', nunca)!;
    expect([c.etapas.map(nums), c.faltan, nums(c.aLaVez!)]).toEqual([[[1]], 1, [2]]);
  });
  it('si ya se está cursando, no falta', () => {
    const c = caminoA(plan(), 'm3', m => m.numero === 1, m => m.numero === 2)!;
    expect([c.etapas, c.faltan, c.aLaVez]).toEqual([[], 0, undefined]);
  });
  it('lo que esa pide antes sí va en las etapas', () => {
    const l = [mat(1, 'A'), mat(2, 'B', { previasNecesarias: [1] }), mat(3, 'C', { previasNecesarias: [2], previasSimultaneas: [2] })];
    const c = caminoA(l, 'm3', nunca)!;
    expect([c.etapas.map(nums), nums(c.aLaVez!)]).toEqual([[[1]], [2]]);
  });
  it('si otra la necesita antes, va en las etapas', () => {
    const l = [mat(1, 'A'), mat(2, 'B', { previasNecesarias: [1] }), mat(3, 'C', { previasNecesarias: [1, 2], previasSimultaneas: [1] })];
    const c = caminoA(l, 'm3', nunca)!;
    expect([c.etapas.map(nums), c.aLaVez]).toEqual([[[1], [2]], undefined]);
  });
  it('dos que se cursan a la vez comparten etapa, aunque se pidan entre sí', () => {
    const l = [mat(1, 'A', { previasNecesarias: [2], previasSimultaneas: [2] }), mat(2, 'B', { previasNecesarias: [1], previasSimultaneas: [1] }), mat(3, 'C', { previasNecesarias: [1, 2] })];
    const c = caminoA(l, 'm3', nunca)!;
    expect([c.etapas.map(nums), c.circular]).toEqual([[[1, 2]], false]);
  });
});
