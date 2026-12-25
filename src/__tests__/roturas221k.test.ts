/** Correcciones de la ronda 11 (ver Registro_test-vul.md). */
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
import AS from '@react-native-async-storage/async-storage';
import LZString from 'lz-string';
import { CONFIG_DEFAULT, useStore } from '../store/useStore';
import { repararConfig, sanitizarConfigImportada } from '../utils/configImport';
import { leerCopia } from '../utils/copias';
import { repartirEvaluaciones } from '../utils/importExport';
import { cargarMeta, cargarPerfilEstado, perfilesDanados } from '../utils/perfiles';
import { paraArchivo } from '../utils/texto';

(global as any).__DEV__ = false;
import { aplicarPerfilSync, descomprimirPayload } from '../utils/deviceSnapshot';

const M = (n: number, o: any = {}): any => ({
  id: 'm' + n, numero: n, nombre: 'Materia ' + n, semestre: 1, creditosQueDA: 6, creditosNecesarios: 0, previasNecesarias: [], esPreviaDe: [],
  cursando: false, usarNotaManual: false, notaManual: null, tipoNotaManual: 'porcentaje', evaluaciones: [], oportunidadesExamen: 3, bloques: [], faltas: [], ...o,
});
const E = (id: string, o: any = {}): any => ({ id, tipo: 'simple', nombre: id, pesoEnMateria: 50, tipoNota: 'numero', nota: null, notaMaxima: 12, ...o });
const col = { fondo: '#000', tarjeta: '#111', texto: '#fff', textoSecundario: '#ccc', acento: '#f00', borde: '#222' };
const base = async (config: any = CONFIG_DEFAULT) => {
  await AS.clear();
  await AS.setItem('@tabla_cursos_perfiles_meta', JSON.stringify({ activoId: 'p1', perfiles: [{ id: 'p1', nombre: 'Uno' }, { id: 'p2', nombre: 'Dos' }] }));
  await AS.setItem('@tabla_cursos_perfil_p1', JSON.stringify({ materias: [M(1)], config }));
  await AS.setItem('@tabla_cursos_perfil_p2', JSON.stringify({ materias: [M(9)], config: CONFIG_DEFAULT }));
  await useStore.getState().cargar();
};

describe('R11-1: ajustes guardados con otra forma', () => {
  it('ningún ajuste queda con otra forma que la de fábrica', () => {
    const basura = [null, 'x', 5, -1, {}, [null], ['x'], [{}], true, [[null]], { a: null }, { a: 5 }, { a: {} }, { aprobado: { a: 1 } }];
    const claves = Object.keys(sanitizarConfigImportada({}).config).concat(Object.keys(CONFIG_DEFAULT),
      ['temasGuardados', 'metricasOrden', 'carreraFiltroEstadosOcultos', 'estadoIconosPersonalizados', 'coloresGruposEvaluacion', 'temaPersonalizado']);
    const forma = (v: unknown) => (Array.isArray(v) ? 'lista' : typeof v);
    for (const k of claves) for (const v of basura) {
      const c: any = { ...CONFIG_DEFAULT, ...repararConfig({ [k]: v }) };
      const f = (CONFIG_DEFAULT as any)[k];
      if (f !== undefined) expect([k, v, forma(c[k])]).toEqual([k, v, forma(f)]);
      if (Array.isArray(c[k])) expect(c[k].includes(null)).toBe(false);
    }
  });
  it('lo que está bien no se toca, tampoco una imagen de este dispositivo', () => {
    const c = {
      ...CONFIG_DEFAULT, temaPersonalizado: { ...col, fondoCarrera: { tipo: 'imagen', valor: 'file:///fondo.jpg' }, coloresSemestres: { modo: 'unico', colorUnico: '#fff' } },
      temasGuardados: [{ id: 'a', nombre: 'A', base: null, modo: 'personalizado', colores: { ...col, fondoHorario: { tipo: 'imagen', valor: 'file:///x' } } }],
      periodosExamen: [{ inicio: '20-12', fin: '10-01' }], campoNuevo: [1],
    };
    expect(repararConfig(c)).toBe(c);
  });
  it('se quita solo el elemento roto', () => {
    const c = repararConfig({ periodosExamen: [null, { inicio: '01-02', fin: '10-02' }], tiposFormacion: ['Básica', 3], logros: {}, estadoIconosPersonalizados: { aprobado: 5, cursando: 'C' } });
    expect(c).toEqual({ periodosExamen: [{ inicio: '01-02', fin: '10-02' }], tiposFormacion: ['Básica'], estadoIconosPersonalizados: { cursando: 'C' } });
  });
  it('al abrir la app', async () => {
    await base({ ...CONFIG_DEFAULT, periodosExamen: 5, metricasOcultas: 7, notaMaxima: 10 });
    expect(useStore.getState().config).toMatchObject({ periodosExamen: [], metricasOcultas: [], notaMaxima: 10 });
  });
});

describe('R11-2: datos recibidos de otro dispositivo', () => {
  const paquete = (o: any = {}, meta: any = { perfiles: [{ id: 'q', nombre: 'Q' }] }) =>
    LZString.compressToBase64(JSON.stringify({ version: 2, type: 'cursus-device-sync', meta, estados: [{ perfilId: 'q', materias: [M(3)], config: {}, ...o }] }));
  it('con materias que no lo son se rechaza y no toca nada', async () => {
    await base();
    for (const materias of [['x'], [null], [M(1), 3]]) expect(() => descomprimirPayload(paquete({ materias }))).toThrow(/estructura inválida/);
    expect((await cargarPerfilEstado('p1')).materias[0].nombre).toBe('Materia 1');
  });
  it('sin la lista de perfiles avisa', () => {
    for (const meta of [{}, { perfiles: [{ id: 'q' }] }, { perfiles: 'x' }]) expect(() => descomprimirPayload(paquete({}, meta))).toThrow(/incompatible/);
  });
  it('con ajustes rotos entran las materias y los ajustes de fábrica', async () => {
    await base();
    await aplicarPerfilSync(descomprimirPayload(paquete({ config: { notaMaxima: 'x', tiposFormacion: 'a', periodosExamen: 5, umbralAprobacion: 55 } })), 'p1');
    expect(useStore.getState().materias[0].nombre).toBe('Materia 3');
    expect(useStore.getState().config).toMatchObject({ notaMaxima: CONFIG_DEFAULT.notaMaxima, tiposFormacion: [], periodosExamen: [], umbralAprobacion: 55 });
    expect(perfilesDanados()).toEqual([]);
  });
});

describe('R11-3: reimportar evaluaciones', () => {
  const archivo = (evs: any[]) => [{ materia: 'Materia 1', evaluaciones: evs }];
  const agrega = (tiene: any[], evs: any[]) => {
    const r = repartirEvaluaciones([M(1, { evaluaciones: tiene })], archivo(evs));
    return [r.repetidas, r.porMateria.get('m1')?.length ?? 0];
  };
  it('con fecha puesta después no se duplican', () => {
    expect(agrega([E('Parcial', { fecha: '2026-12-28', nota: 9 }), E('Final')], [E('Parcial'), E('Final')])).toEqual([2, 0]);
  });
  it('dos del mismo nombre con fechas distintas siguen siendo dos', () => {
    expect(agrega([E('Parcial', { fecha: '2026-05-10' })], [E('Parcial', { fecha: '2026-07-12' })])).toEqual([0, 1]);
    expect(agrega([E('Parcial', { fecha: '2026-05-10' })], [E('Parcial'), E('Parcial', { fecha: '2026-05-10' })])).toEqual([1, 1]);
    expect(agrega([E('Parcial', { fecha: '2026-05-10' })], [E('Parcial'), E('Parcial')])).toEqual([1, 1]);
  });
});

it('R11-4: una copia con materias que no lo son no sirve', () => {
  const copia = (materias: any) => JSON.stringify({ version: 2, exportadoEn: '', perfiles: [{ id: 'p1', nombre: 'U', materias, config: {} }], copia: { version: 1, motivo: 'manual', app: 'x', activoId: 'p1' } });
  expect(leerCopia(copia(['x', 3]))).toBeNull();
  expect(leerCopia(copia([null]))).toBeNull();
  expect(leerCopia(copia([M(1)]))?.perfiles[0].materias).toHaveLength(1);
  expect(leerCopia(copia([]))).not.toBeNull();
});

describe('R11-5: acciones de perfiles a la vez', () => {
  const nombres = async () => (await cargarMeta()).perfiles.map(p => p.nombre);
  it('renombrar dos', async () => {
    await base();
    await Promise.all([useStore.getState().renombrarPerfil('p1', 'A'), useStore.getState().renombrarPerfil('p2', 'B')]);
    expect(await nombres()).toEqual(['A', 'B']);
  });
  it('crear dos: respeta el tope y no se pisan', async () => {
    await base();
    await useStore.getState().eliminarPerfil('p2');
    await Promise.all([useStore.getState().crearPerfil('A'), useStore.getState().crearPerfil('B'), useStore.getState().crearPerfil('C')]);
    expect(await nombres()).toEqual(['Uno', 'A', 'B']);
    expect(new Set((await cargarMeta()).perfiles.map(p => p.id)).size).toBe(3);
  });
  it('cambiar y borrar, en los dos órdenes', async () => {
    await base();
    await Promise.all([useStore.getState().cambiarPerfil('p2'), useStore.getState().eliminarPerfil('p1')]);
    expect([await nombres(), useStore.getState().perfilActivoId]).toEqual([['Dos'], 'p2']);
    await base();
    await Promise.all([useStore.getState().eliminarPerfil('p2'), useStore.getState().cambiarPerfil('p2')]);
    expect([await nombres(), useStore.getState().perfilActivoId, perfilesDanados()]).toEqual([['Uno'], 'p1', []]);
  });
  it('si una falla, las siguientes se hacen igual', async () => {
    await base();
    const original = AS.getItem;
    (AS as any).getItem = jest.fn().mockRejectedValue(new Error('x'));
    const falla = useStore.getState().renombrarPerfil('p1', 'Z');
    await expect(falla).rejects.toThrow();
    (AS as any).getItem = original;
    await useStore.getState().renombrarPerfil('p1', 'Y');
    expect(await nombres()).toEqual(['Y', 'Dos']);
  });
});

describe('R11-6: temas con el mismo id', () => {
  const t = (id: string, nombre: string, colores: any = col) => ({ id, nombre, base: null, modo: 'personalizado', colores });
  it('cada uno queda con su id', () => {
    const { config } = sanitizarConfigImportada({ temasGuardados: [t('a', 'Uno'), t('a', 'Dos'), t('a-2', 'Tres'), t('a', 'Cuatro')], temaGuardadoActivoId: 'a' });
    expect(config.temasGuardados!.map(x => [x.id, x.nombre])).toEqual([['a', 'Uno'], ['a-3', 'Dos'], ['a-2', 'Tres'], ['a-4', 'Cuatro']]);
    expect(config.temaGuardadoActivoId).toBe('a');
    expect(repararConfig({ temasGuardados: [t('a', 'Uno'), t('a', 'Dos')] }).temasGuardados!.map(x => x.id)).toEqual(['a', 'a-2']);
  });
  it('un activo que no está se busca por los colores', () => {
    const otro = { ...col, fondo: '#123456' };
    const r = sanitizarConfigImportada({ tema: 'personalizado', temaPersonalizado: otro, temasGuardados: [t('a', 'Uno'), t('b', 'Dos', otro)], temaGuardadoActivoId: 'zzz' });
    expect(r.config.temaGuardadoActivoId).toBe('b');
    expect(r.ignorados).toContain('temaGuardadoActivoId');
  });
});

it('R11-13: el nombre del archivo no corta un emoji', () => {
  for (const largo of [77, 78, 79, 80]) expect(() => encodeURIComponent(paraArchivo('a'.repeat(largo) + '😀😀'))).not.toThrow();
  expect(paraArchivo('a'.repeat(78) + '😀')).toHaveLength(80);
});
