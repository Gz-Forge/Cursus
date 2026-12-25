/** Correcciones de la ronda 9 (ver Registro_test-vul.md). */
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
import { CONFIG_DEFAULT } from '../store/useStore';
import { migrarTemas, sumarTemas } from '../theme/temasGuardados';
import { notaCorta } from '../utils/numerosNotas';
import { ayudaNotaExamen } from '../utils/ayudas';
import { materiasAJson, mergeImportar } from '../utils/importExport';
import { tituloFaltantes, unirCambios } from '../utils/formulario';
import { buscarPrevias, loQueFalta } from '../utils/previas';

const M = (n: number, o: any = {}): any => ({
  id: 'm' + n, numero: n, nombre: 'Materia ' + n, semestre: 1, creditosQueDA: 6, creditosNecesarios: 0, previasNecesarias: [], esPreviaDe: [],
  cursando: false, usarNotaManual: false, notaManual: null, tipoNotaManual: 'porcentaje', evaluaciones: [], oportunidadesExamen: 3, bloques: [], faltas: [], ...o,
});
const E = (id: string, o: any = {}): any => ({ id, tipo: 'simple', nombre: id, pesoEnMateria: 50, tipoNota: 'numero', nota: null, notaMaxima: 12, ...o });

describe('R9-1: los temas del tutorial se suman a los propios', () => {
  const fabrica = migrarTemas({ tema: 'oscuro' })!.temasGuardados!;
  const colores: any = { fondo: '#101010', acento: '#ff0000' };
  const con = (id: string, cambio: object) => fabrica.map(t => (t.id === id ? { ...t, ...cambio } : t));
  const mio: any = { id: 'mi-tema', nombre: 'Mi tema', base: null, modo: 'personalizado', colores };

  it('conserva el propio y agrega el cambiado', () => {
    const r = sumarTemas([...fabrica, mio], con(fabrica[2].id, { modo: 'personalizado', colores }), fabrica[2].id);
    expect(r.temasGuardados).toHaveLength(fabrica.length + 1);
    expect(r.temasGuardados).toContainEqual(mio);
    expect(r.temasGuardados[2].colores).toEqual(colores);
    expect(r.temaGuardadoActivoId).toBe(fabrica[2].id);
  });
  it('si los dos cambiaron el mismo, quedan los dos', () => {
    const id = fabrica[2].id;
    const propios = con(id, { modo: 'personalizado', colores: { ...colores, acento: '#00ff00' } });
    const r = sumarTemas(propios, con(id, { modo: 'personalizado', colores }), id);
    expect(r.temasGuardados[2]).toEqual(propios[2]);
    expect(r.temasGuardados).toHaveLength(fabrica.length + 1);
    const nuevo = r.temasGuardados[fabrica.length];
    expect(nuevo.colores).toEqual(colores);
    expect(nuevo.nombre).not.toBe(propios[2].nombre);
    expect(r.temaGuardadoActivoId).toBe(nuevo.id);
  });
  it('sin cambios no agrega nada', () => {
    expect(sumarTemas([...fabrica, mio], fabrica, 'claro')).toEqual({ temasGuardados: [...fabrica, mio], temaGuardadoActivoId: 'claro' });
  });
});

it('R9-2 y R9-3: la nota corta no parece alcanzar lo que no alcanza', () => {
  expect(notaCorta(84.6, 12, [85, 60, 45])).toBe('10,15');
  expect(notaCorta(85, 12, [85, 60, 45])).toBe('10,2');
  expect(notaCorta(74.61, 12, [85, 60, 45])).toBe('9');
  expect(notaCorta(0, 12, [85])).toBe('0');
});

describe('R9-4: exportar e importar conserva la previa obligatoria que además está en un grupo', () => {
  const ms = [M(1), M(2), M(3, { previasNecesarias: [2], previasOpciones: [[1, 2]], previasSimultaneas: [2] })];
  it.each(['reemplazar', 'actualizar'] as const)('%s', modo => {
    const r = mergeImportar(ms, materiasAJson(ms), modo, 3)[2];
    expect([r.previasNecesarias, r.previasOpciones, r.previasSimultaneas]).toEqual([[2], [[1, 2]], [2]]);
  });
  it('al actualizar con un archivo que no trae las comunes', () => {
    const [{ previas: _p, ...d }] = materiasAJson(ms).slice(2);
    expect(mergeImportar(ms, [d], 'actualizar', 3)[2].previasNecesarias).toEqual([2]);
  });
});

it('R9-5: el mínimo de la ayuda alcanza', () => {
  const ayuda = ayudaNotaExamen(false, { ...CONFIG_DEFAULT, notaMaxima: 1.5 });
  expect(ayuda).toContain('85% (1,28 / 1,5)');
  expect(ayudaNotaExamen(false, { ...CONFIG_DEFAULT, notaMaxima: 12 })).toContain('85% (10,2 / 12)');
});

describe('R9-6: se junta lo cargado en dos ventanas', () => {
  const base = M(1, { evaluaciones: [E('a'), E('b'), E('c')], faltas: [{ id: 'f1' }] });
  const notas = (m: any) => m.evaluaciones.map((e: any) => [e.id, e.nota]);
  it('cada una con su nota', () => {
    const r = unirCambios(base, { ...base, evaluaciones: [E('a', { nota: 10 }), E('b'), E('c')] }, { ...base, evaluaciones: [E('a'), E('b', { nota: 7 }), E('c')] });
    expect(notas(r)).toEqual([['a', 10], ['b', 7], ['c', null]]);
  });
  it('borrar en una y agregar en la otra', () => {
    const r = unirCambios(base, { ...base, evaluaciones: [E('a'), E('c', { nota: 3 })] }, { ...base, evaluaciones: [E('a'), E('b'), E('c'), E('d', { nota: 1 })] });
    expect(notas(r)).toEqual([['a', null], ['c', 3], ['d', 1]]);
  });
  it('la misma nota en las dos: queda la de acá', () => {
    const r = unirCambios(base, { ...base, evaluaciones: [E('a', { nota: 10 })] }, { ...base, evaluaciones: [E('a', { nota: 2 }), E('b'), E('c')] });
    expect(notas(r)).toEqual([['a', 10]]);
  });
  it('sin cambios de la otra, no toca nada', () => {
    const editada = { ...base, evaluaciones: [E('a', { nota: 10 })] };
    expect(unirCambios(base, editada, base)).toBe(editada);
  });
});

it('R9-7: buscar una previa como en Carrera', () => {
  const ms = [M(1, { nombre: 'Análisis Matemático I' }), M(21, { nombre: 'Física' })];
  for (const q of ['matematico analisis', 'analisis  mate', '1 análisis', '#1', 'ANÁLISIS']) expect(buscarPrevias(ms, q, undefined, []).map(m => m.numero)).toEqual([1]);
  expect(buscarPrevias(ms, 'análisis física', undefined, [])).toEqual([]);
  expect(buscarPrevias(ms, '#', undefined, [])).toEqual([]);
});

it('R9-9: lo que falta de un grupo', () => {
  expect(loQueFalta({ juntas: [3, 2], sueltas: [1] }, n => n === 2)).toEqual({ juntas: [], sueltas: [3, 1] });
  expect(loQueFalta({ juntas: [3, 2], sueltas: [1] }, () => false)).toEqual({ juntas: [3, 2], sueltas: [1] });
});

it('R9-11: "e" delante de "i"', () => {
  expect(tituloFaltantes(['% del grupo "Prácticos"', '% del grupo "Informes"'])).toBe('Revisá el % de los grupos Prácticos e Informes');
  expect(tituloFaltantes(['Nombre', 'Semestre'])).toBe('Faltan el nombre y el semestre');
});
