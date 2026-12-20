import { CONFIG_DEFAULT } from '../store/useStore';
import { Config, Materia } from '../types';
import { materiasDisponibles, renumerarMaterias } from '../utils/calculos';
import { restaurarMateria } from '../utils/deshacer';
import { reconstruirMaterias } from '../utils/importCompleto';
import { carreraAJson, jsonAMaterias, MateriaJson, mergeImportar, previsualizarImportacion } from '../utils/importExport';
import { cadenaDe, caminoA } from '../utils/mapaPrevias';
import { materiasRelacionadas } from '../utils/busquedaFiltros';
import { admiteOtraOpcion, cambiarPrevias, escribirGrupos, faltanRequisitos, leerGrupos, ordenarPrevias, previasCumplidas, requisitosFaltantes, textoGrupo, unirConO } from '../utils/previas';
import { decodeCarrera, encodeCarrera } from '../utils/qrPayload';

const config: Config = { ...CONFIG_DEFAULT };
const mat = (numero: number, nombre: string, extra: Partial<Materia> = {}): Materia => ({
  id: `m${numero}`, numero, nombre, semestre: numero, creditosQueDA: 10, creditosNecesarios: 0,
  previasNecesarias: [], esPreviaDe: [], cursando: false, usarNotaManual: false, notaManual: null,
  tipoNotaManual: 'numero', evaluaciones: [], oportunidadesExamen: 3, ...extra,
});
const salvada = { usarNotaManual: true, notaManual: 100 };
// 4 pide la 1 y además la 2 o la 3
const plan = (e1 = {}, e2 = {}, e3 = {}) => [
  mat(1, 'A', e1), mat(2, 'B', e2), mat(3, 'C', e3), mat(4, 'D', { previasNecesarias: [1], previasOpciones: [[2, 3]] }),
];
const nums = (l: { numero: number }[]) => l.map(x => x.numero);

describe('regla: todas las comunes y al menos una de cada grupo', () => {
  it.each([
    ['ninguna', {}, {}, {}, false], ['solo la común', salvada, {}, {}, false], ['solo una opción', {}, salvada, {}, false],
    ['común y B', salvada, salvada, {}, true], ['común y C', salvada, {}, salvada, true], ['todas', salvada, salvada, salvada, true],
  ])('%s', (_n, a, b, c, habilita) => {
    expect(materiasDisponibles(plan(a, b, c), config).includes(4)).toBe(habilita);
  });

  it('"A, o B y C juntas" se escribe con dos grupos', () => {
    const m = { previasNecesarias: [], previasOpciones: [[1, 2], [1, 3]] };
    const con = (...l: number[]) => previasCumplidas(m, n => l.includes(n));
    expect([con(1), con(2, 3), con(2), con(3), con()]).toEqual([true, true, false, false, false]);
  });

  it('el aviso lista el grupo solo si no hay ninguna cumplida', () => {
    const r = (l: Materia[]) => requisitosFaltantes(l[3], l, x => (x.usarNotaManual ? 'exonerado' : 'por_cursar'), 0, true);
    expect(r(plan()).opciones!.map(g => nums(g.sueltas))).toEqual([[2, 3]]);
    expect(faltanRequisitos(r(plan(salvada)))).toBe(true);
    expect(r(plan(salvada, salvada))).toEqual({ previas: [], creditosFaltan: 0 });
  });

  it('una opción sola pasa a previa común y los repetidos se van', () => {
    expect(ordenarPrevias([1], [[2], [3, 3], [4, 5, 4], [], [1]])).toEqual({ previasNecesarias: [1, 2, 3], previasOpciones: [[4, 5]] });
    expect(ordenarPrevias([1]).previasOpciones).toBeUndefined();
  });

  it('un grupo admite hasta 20 opciones; el "A y B, o C" ya está completo', () => {
    const de = (n: number) => ({ juntas: [], sueltas: [...Array(n)].map((_, i) => i) });
    expect([admiteOtraOpcion(de(19)), admiteOtraOpcion(de(20)), admiteOtraOpcion({ juntas: [1, 2], sueltas: [3] })]).toEqual([true, false, false]);
  });

  it('une los nombres con "o"', () => {
    expect([unirConO([]), unirConO(['A']), unirConO(['A', 'B']), unirConO(['A', 'B', 'C'])]).toEqual(['', 'A', 'A o B', 'A, B o C']);
  });
});

describe('cambios de número, borrar y deshacer', () => {
  it('al insertar una materia antes, los grupos siguen a sus materias', () => {
    const l = renumerarMaterias(plan(), mat(0, 'Nueva', { id: 'n', semestre: 1 }));
    const d = l.find(m => m.nombre === 'D')!;
    const nombre = (n: number) => l.find(m => m.numero === n)!.nombre;
    expect([d.previasNecesarias.map(nombre), d.previasOpciones!.map(g => g.map(nombre))]).toEqual([['A'], [['B', 'C']]]);
    // Una opción no traba: no cuenta en "es previa de"
    expect(l.find(m => m.nombre === 'B')!.esPreviaDe).toEqual([]);
  });

  const borrar = (l: Materia[], numero: number) => l.filter(m => m.numero !== numero)
    .map(m => ({ ...m, ...cambiarPrevias(m, n => (n === numero ? undefined : n)) }));
  const nombresDe = (l: Materia[]) => {
    const d = l.find(m => m.nombre === 'D')!; const nom = (n: number) => l.find(m => m.numero === n)!.nombre;
    return [d.previasNecesarias.map(nom).sort(), (d.previasOpciones ?? []).map(g => g.map(nom).sort())];
  };

  it('borrar una de dos opciones deja la otra como previa común, y deshacer rearma el grupo', () => {
    const antes = plan(); const sin = borrar(antes, 2);
    expect(nombresDe(sin)).toEqual([['A', 'C'], []]);
    const otra = renumerarMaterias(sin, mat(9, 'Nueva', { id: 'n', semestre: 1 }));
    expect(nombresDe(restaurarMateria(otra, antes, antes[1]))).toEqual([['A'], [['B', 'C']]]);
  });

  it('deshacer devuelve la opción a un grupo de tres y los grupos propios de la borrada', () => {
    const antes = plan(); antes[3] = { ...antes[3], previasOpciones: [[1, 2, 3]], previasNecesarias: [] };
    const sin = borrar(antes, 3);
    expect(nombresDe(sin)).toEqual([[], [['A', 'B']]]);
    expect(nombresDe(restaurarMateria([...sin], antes, antes[2]))).toEqual([[], [['A', 'B', 'C']]]);
    const p = plan();
    expect(nombresDe(restaurarMateria(p.slice(0, 3), p, p[3]))).toEqual([['A'], [['B', 'C']]]);
  });
});

describe('archivos y QR', () => {
  const json: MateriaJson[] = [
    { nombre: 'A', semestre: 1 }, { nombre: 'B', semestre: 2 }, { nombre: 'C', semestre: 3 },
    { nombre: 'D', semestre: 4, previas: ['A'], previas_una_de: [['B', 'C']] },
  ];
  it('ida y vuelta por archivo y por QR', () => {
    const m = jsonAMaterias(json, 3);
    expect([m[3].previasNecesarias, m[3].previasOpciones]).toEqual([[1], [[2, 3]]]);
    const salida = carreraAJson(m, []).materias;
    expect(salida[3]).toMatchObject({ previas: ['A'], previas_una_de: [['B', 'C']] });
    expect(salida[0].previas_una_de).toBeUndefined();
    expect(decodeCarrera(encodeCarrera(salida)).materias[3].previas_una_de).toEqual([['B', 'C']]);
  });

  it('las tres formas de importar resuelven los grupos', () => {
    for (const modo of ['reemplazar', 'solo_nuevas', 'actualizar'] as const) {
      const base = modo === 'reemplazar' ? [] : jsonAMaterias(json.slice(0, 3), 3);
      expect(mergeImportar(base, json, modo, 3).find(m => m.nombre === 'D')!.previasOpciones).toEqual([[2, 3]]);
    }
  });

  it('actualizar sin el campo conserva el grupo, y con el campo lo cambia y se ve en la vista previa', () => {
    const base = jsonAMaterias(json, 3);
    const igual = [{ nombre: 'D', semestre: 4 }];
    expect(mergeImportar(base, igual, 'actualizar', 3)[3].previasOpciones).toEqual([[2, 3]]);
    expect(previsualizarImportacion(base, igual, 'actualizar', 3).cambian).toEqual([]);
    const otro = [{ nombre: 'D', semestre: 4, previas_una_de: [['A', 'C']], previas: [] }];
    expect(mergeImportar(base, otro, 'actualizar', 3)[3]).toMatchObject({ previasNecesarias: [], previasOpciones: [[1, 3]] });
    expect(previsualizarImportacion(base, otro, 'actualizar', 3).cambian).toEqual(['D']);
  });

  it('rechaza un grupo mal armado y limpia una copia dañada', () => {
    expect(() => mergeImportar([], [{ nombre: 'X', semestre: 1, previas_una_de: ['A'] as any }], 'reemplazar', 3)).toThrow('previas_una_de');
    const copia = { materias: plan().map(m => (m.numero === 4 ? { ...m, previasOpciones: [[2, 3], [1], 'x', [2, 'y']] } : m)) };
    expect(reconstruirMaterias(copia, 3)[3].previasOpciones).toEqual([[2, 3]]);
  });
});

describe('mapa y búsqueda', () => {
  it('la cadena separa las opciones de las previas comunes', () => {
    const c = cadenaDe(plan(), 'm4')!;
    expect([nums(c.previas), c.opciones!.map(g => nums(g.sueltas)), nums(c.previasIndirectas)]).toEqual([[1], [[2, 3]], []]);
    const b = cadenaDe(plan(), 'm2')!;
    expect([nums(b.habilita), nums(b.habilitaComoOpcion!)]).toEqual([[4], [4]]);
    expect(cadenaDe(plan(), 'm1')!.habilitaComoOpcion).toBeUndefined();
  });

  it('el camino cuenta una opción, la que pide menos, y nombra la otra', () => {
    const l = plan(); l[1] = { ...l[1], previasNecesarias: [5] }; l.push(mat(5, 'E'));
    const c = caminoA(l, 'm4', () => false)!;
    expect(c.etapas.map(nums)).toEqual([[1, 3]]);
    expect(c.alternativas!.get('m3')!.map(nums)).toEqual([[2]]);
    expect(c.faltan).toBe(2);
  });

  it('elige la opción que igual hay que cursar, sin ofrecer otra', () => {
    const l = plan(); l[0] = { ...l[0], previasNecesarias: [3] };
    const c = caminoA(l, 'm4', () => false)!;
    expect([c.etapas.map(nums), c.alternativas]).toEqual([[[3], [1]], undefined]);
  });

  it('con una opción cumplida el grupo no pide nada', () => {
    const c = caminoA(plan(), 'm4', m => m.numero === 2)!;
    expect([c.etapas.map(nums), c.yaCumplidas, c.alternativas]).toEqual([[[1]], 1, undefined]);
  });

  it('no se cuelga con opciones circulares', () => {
    const l = [mat(1, 'A', { previasOpciones: [[2, 3]] }), mat(2, 'B', { previasOpciones: [[1, 3]] }), mat(3, 'C', { previasOpciones: [[1, 2]] })];
    expect(caminoA(l, 'm1', () => false)!.faltan).toBeGreaterThan(0);
    expect(cadenaDe(l, 'm1')).not.toBeNull();
  });

  it('la búsqueda por relación incluye las opciones', () => {
    const l = plan();
    expect(nums(materiasRelacionadas(l, l[1], 'previa_de'))).toEqual([4]);
    expect(nums(materiasRelacionadas(l, l[3], 'sus_previas'))).toEqual([1, 2, 3]);
  });
});

describe('"A y B, o C"', () => {
  // 4 pide (1 y 2) o 3
  const combo = (e1 = {}, e2 = {}, e3 = {}) => [
    mat(1, 'A', e1), mat(2, 'B', e2), mat(3, 'C', e3), mat(4, 'D', { previasOpciones: [[1, 3], [2, 3]] }),
  ];
  const deD = (l: Materia[]) => {
    const d = l.find(m => m.nombre === 'D')!; const nom = (n: number) => l.find(m => m.numero === n)!.nombre;
    return { comunes: d.previasNecesarias.map(nom), grupos: leerGrupos(d.previasOpciones).map(g => textoGrupo(g, nom)) };
  };
  const borrar = (l: Materia[], numero: number) => l.filter(m => m.numero !== numero)
    .map(m => ({ ...m, ...cambiarPrevias(m, n => (n === numero ? undefined : n)) }));

  it('se guarda como dos grupos y se lee como uno', () => {
    const g = [{ juntas: [1, 2], sueltas: [3] }, { juntas: [], sueltas: [4, 5] }];
    expect(escribirGrupos(g)).toEqual([[1, 3], [2, 3], [4, 5]]);
    expect(leerGrupos(escribirGrupos(g))).toEqual(g);
    expect(leerGrupos([[1, 2], [3, 4], [1, 2, 3]]).every(x => x.juntas.length === 0)).toBe(true);
  });

  it.each([
    ['nada', {}, {}, {}, false], ['solo A', salvada, {}, {}, false], ['solo B', {}, salvada, {}, false],
    ['A y B', salvada, salvada, {}, true], ['solo C', {}, {}, salvada, true],
  ])('habilita con %s', (_n, a, b, c, habilita) => {
    expect(materiasDisponibles(combo(a, b, c), config).includes(4)).toBe(habilita);
  });

  it('el aviso pide las dos o la otra, y con una hecha pide lo que queda', () => {
    const r = (l: Materia[]) => requisitosFaltantes(l[3], l, x => (x.usarNotaManual ? 'exonerado' : 'por_cursar'), 0, true).opciones!;
    expect(r(combo()).map(g => [nums(g.juntas), nums(g.sueltas)])).toEqual([[[1, 2], [3]]]);
    expect(r(combo(salvada)).map(g => [nums(g.juntas), nums(g.sueltas)])).toEqual([[[], [2, 3]]]);
  });

  it('al borrar A queda "B o C"; al borrar C quedan A y B; deshacer lo rearma', () => {
    for (const [numero, comunes, grupos] of [[1, [], ['B o C']], [2, [], ['A o C']], [3, ['A', 'B'], []]] as const) {
      const antes = combo(); const sin = borrar(antes, numero);
      expect(deD(sin)).toEqual({ comunes, grupos });
      const despues = renumerarMaterias(sin, mat(9, 'Nueva', { id: 'n', semestre: 1 }));
      expect(deD(restaurarMateria(despues, antes, antes[numero - 1]))).toEqual({ comunes: [], grupos: ['A y B, o C'] });
    }
  });

  it('ida y vuelta por archivo y QR; si falta una materia en el archivo, no se vuelve obligatoria la otra', () => {
    const json: MateriaJson[] = carreraAJson(combo(), []).materias;
    expect(json[3].previas_una_de).toEqual([['A', 'C'], ['B', 'C']]);
    expect(deD(jsonAMaterias(decodeCarrera(encodeCarrera(json)).materias, 3)).grupos).toEqual(['A y B, o C']);
    expect(deD(jsonAMaterias(json.filter(m => m.nombre !== 'A'), 3))).toEqual({ comunes: [], grupos: ['B o C'] });
    expect(deD(mergeImportar(combo(), json, 'actualizar', 3)).grupos).toEqual(['A y B, o C']);
  });

  it('el camino compara las dos juntas contra la otra sola', () => {
    const corto = caminoA(combo(), 'm4', () => false)!;
    expect([corto.etapas.map(nums), corto.alternativas!.get('m3')!.map(nums)]).toEqual([[[3]], [[1, 2]]]);
    // La 3 pide dos más: conviene 1 y 2
    const l = combo(); l[2] = { ...l[2], previasNecesarias: [5, 6] }; l.push(mat(5, 'E'), mat(6, 'F'));
    const largo = caminoA(l, 'm4', () => false)!;
    expect([largo.etapas.map(nums), largo.alternativas!.get('m1')!.map(nums)]).toEqual([[[1, 2]], [[3]]]);
    // Con la 1 hecha, la 2 sola alcanza
    expect(caminoA(l, 'm4', m => m.numero === 1)!.etapas.map(nums)).toEqual([[2]]);
  });

  it('la cadena la muestra entera', () => {
    expect(cadenaDe(combo(), 'm4')!.opciones!.map(g => [nums(g.juntas), nums(g.sueltas)])).toEqual([[[1, 2], [3]]]);
  });
});
