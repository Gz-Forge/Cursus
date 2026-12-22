const mockMem = new Map<string, string>();
let mockFallaGuardar = false;
jest.mock('../utils/storage', () => ({
  storage: {
    getItem: async (k: string) => mockMem.get(k) ?? null,
    setItem: async (k: string, v: string) => { if (mockFallaGuardar) throw new Error('lleno'); mockMem.set(k, v); },
    removeItem: async (k: string) => { mockMem.delete(k); },
    getAllKeys: async () => [...mockMem.keys()],
  },
}));
const mockCopias = new Map<string, string>();
jest.mock('../utils/almacenCopias', () => ({
  almacenCopias: {
    listar: async () => [...mockCopias.keys()],
    leer: async (id: string) => mockCopias.get(id) ?? null,
    escribir: async (id: string, t: string) => { mockCopias.set(id, t); },
    borrar: async (id: string) => { mockCopias.delete(id); },
  },
}));
const mockCarpeta: string[] = [];
let mockFallaCarpeta = false;
jest.mock('../utils/copiasDestino', () => ({
  escribirEnCarpeta: async (_: string, n: string) => { if (mockFallaCarpeta) throw new Error('x'); mockCarpeta.push(n); return n; },
  borrarDeCarpeta: async (n: string) => { mockCarpeta.splice(mockCarpeta.indexOf(n), 1); },
}));

import { useStore, guardador } from '../store/useStore';
import { perfilesDanados } from '../utils/perfiles';
import {
  borrarCopia, borrarTodasLasCopias, copiaAutomaticaSiToca, copiaManual, copiaPrevia, empezarVacio, leerCopiaInterna, restaurarPerfil, restaurarTodo,
  ultimaCopiaDePerfil,
} from '../utils/copiasServicio';
import { guardarAjustesCopias, leerAjustesCopias } from '../utils/copiasAjustes';

const DIA = 86_400_000;
const T0 = new Date(2026, 11, 1, 10).getTime();
const P1 = '@tabla_cursos_perfil_p1';
const META = '@tabla_cursos_perfiles_meta';
const mat = (id: string, numero = 1): any => ({
  id, numero, nombre: id, semestre: 1, creditosQueDA: 6, creditosNecesarios: 0, previasNecesarias: [], esPreviaDe: [],
  cursando: false, usarNotaManual: false, notaManual: null, tipoNotaManual: 'numero', evaluaciones: [], oportunidadesExamen: 3,
});
const nombres = () => useStore.getState().materias.map(m => m.nombre);

beforeEach(async () => {
  mockFallaGuardar = false; mockFallaCarpeta = false;
  mockMem.clear(); mockCopias.clear(); mockCarpeta.length = 0;
  await useStore.getState().cargar();
  useStore.getState().guardarMateria(mat('A'));
  await guardador.vaciar();
});

test('automática: copia, respeta el plazo y no repite si no hubo cambios', async () => {
  expect(await copiaAutomaticaSiToca(T0)).toBe(true);
  expect(await copiaAutomaticaSiToca(T0 + 2 * DIA)).toBe(false);
  expect(await copiaAutomaticaSiToca(T0 + 3 * DIA)).toBe(false); // sin cambios
  useStore.getState().guardarMateria(mat('B', 2));
  expect(await copiaAutomaticaSiToca(T0 + 3 * DIA)).toBe(true);
  expect(mockCopias.size).toBe(2);
});

test('automática: no copia una app vacía ni con las copias desactivadas', async () => {
  await guardarAjustesCopias({ frecuenciaDias: 0 });
  expect(await copiaAutomaticaSiToca(T0)).toBe(false);
  await guardarAjustesCopias({ frecuenciaDias: 1 });
  await useStore.getState().borrarDatosPerfilActivo();
  expect(await copiaAutomaticaSiToca(T0)).toBe(false);
});

test('carpeta visible: escribe, limpia solo lo propio y anota si falla sin perder la interna', async () => {
  await guardarAjustesCopias({ frecuenciaDias: 1, conservar: 3, carpeta: { uri: 'c', nombre: 'c' } });
  mockCarpeta.push('ajeno.txt');
  for (let i = 0; i < 5; i++) {
    useStore.getState().guardarMateria(mat(`M${i}`, i + 2));
    await copiaAutomaticaSiToca(T0 + i * DIA);
  }
  expect(mockCarpeta).toHaveLength(4);
  expect(mockCarpeta).toContain('ajeno.txt');
  mockFallaCarpeta = true;
  useStore.getState().guardarMateria(mat('Z', 20));
  expect(await copiaAutomaticaSiToca(T0 + 9 * DIA)).toBe(true);
  expect((await leerAjustesCopias()).errorCarpeta).toBe(true);
});

test('restaurar todo vuelve al estado de la copia, aun con otro perfil creado después', async () => {
  const { texto } = await copiaManual(T0);
  await useStore.getState().crearPerfil('Otro');
  expect(useStore.getState().perfiles).toHaveLength(2);
  await restaurarTodo(JSON.parse(texto));
  expect(useStore.getState().perfiles.map(p => p.id)).toEqual(['p1']);
  expect(nombres()).toEqual(['A']);
});

test('restaurar un perfil eliminado lo agrega; con 3 perfiles avisa que no hay lugar', async () => {
  const copia = JSON.parse((await copiaManual(T0)).texto);
  const dos = { ...copia.perfiles[0], id: 'viejo', nombre: 'Viejo' };
  expect(await restaurarPerfil(dos)).toBe('ok');
  expect(useStore.getState().perfiles.map(p => p.nombre)).toEqual(['Perfil 1', 'Viejo']);
  expect(await restaurarPerfil({ ...dos, id: 'v2' })).toBe('ok');
  expect(await restaurarPerfil({ ...dos, id: 'v3' })).toBe('sin_lugar');
});

test('copia previa a borrar todo permite volver atrás', async () => {
  await copiaPrevia('borrar', T0);
  await useStore.getState().borrarDatosPerfilActivo();
  expect(nombres()).toEqual([]);
  await restaurarTodo((await leerCopiaInterna(`${T0}_borrar`))!);
  expect(nombres()).toEqual(['A']);
});

test('perfil dañado: no se pisa, no se copia y se puede restaurar', async () => {
  const { texto } = await copiaManual(T0);
  mockMem.set(P1, '{"materias":[{"nom');
  await useStore.getState().cargar();
  expect(perfilesDanados()).toEqual(['p1']);
  useStore.setState({ config: { ...useStore.getState().config } });
  await expect(useStore.getState().reemplazarEstado([], useStore.getState().config)).rejects.toThrow('dañado');
  expect(mockMem.get(P1)).toBe('{"materias":[{"nom');
  expect(await copiaAutomaticaSiToca(T0 + 30 * DIA)).toBe(false);
  await expect(copiaManual(T0 + 1)).rejects.toThrow('dañado');
  await restaurarTodo(JSON.parse(texto));
  expect(perfilesDanados()).toEqual([]);
  expect(mockMem.get('@tabla_cursos_danado_p1')).toBe('{"materias":[{"nom');
  expect(nombres()).toEqual(['A']);
});

test.each([undefined, '{', '{"perfiles":[]}'])('lista de perfiles perdida (%p): se reconstruye sin pisar nada', async meta => {
  await useStore.getState().crearPerfil('Dos');
  useStore.getState().guardarMateria(mat('D'));
  await guardador.vaciar();
  if (meta === undefined) mockMem.delete(META); else mockMem.set(META, meta);
  await useStore.getState().cargar();
  // Con el respaldo de la lista vuelven los nombres y el perfil en el que estaba.
  expect(useStore.getState().perfiles.map(p => p.nombre)).toEqual(['Perfil 1', 'Dos']);
  expect(nombres()).toEqual(['D']);
});

test('si falla el guardado avisa, y al recuperarse guarda lo último', async () => {
  mockFallaGuardar = true;
  useStore.getState().guardarMateria(mat('B', 2));
  expect(await guardador.vaciar()).toBe(false);
  expect(useStore.getState().errorGuardado).toBe(true);
  expect(JSON.parse((await copiaManual(T0)).texto).perfiles[0].materias).toHaveLength(2); // igual se puede sacar una copia
  mockFallaGuardar = false;
  expect(await guardador.vaciar()).toBe(true);
  expect(useStore.getState().errorGuardado).toBe(false);
  expect(JSON.parse(mockMem.get(P1)!).materias).toHaveLength(2);
});

test('perfil dañado: se encuentra su última copia, o se puede empezar vacío', async () => {
  await copiaManual(T0);
  mockMem.set(P1, 'roto');
  await useStore.getState().cargar();
  expect((await ultimaCopiaDePerfil('p1'))?.fecha).toBe(T0);
  expect(await ultimaCopiaDePerfil('p9')).toBeNull();
  await empezarVacio('p1');
  await useStore.getState().cargar();
  expect(perfilesDanados()).toEqual([]);
  expect(mockMem.get('@tabla_cursos_danado_p1')).toBe('roto');
});

test('borrar una copia deja las demás', async () => {
  await copiaManual(T0);
  await copiaPrevia('importar', T0 + 1);
  await borrarCopia(`${T0}_manual`);
  expect([...mockCopias.keys()]).toEqual([`${T0 + 1}_importar`]);
});

test('borrar todas: también las dañadas y los datos apartados, sin tocar los perfiles ni la carpeta', async () => {
  await guardarAjustesCopias({ frecuenciaDias: 1, carpeta: { uri: 'c', nombre: 'c' } });
  await copiaAutomaticaSiToca(T0);
  mockCopias.set(`${T0 + 5}_manual`, '{');
  mockMem.set('@tabla_cursos_danado_p1', 'roto');
  await borrarTodasLasCopias();
  expect(mockCopias.size).toBe(0);
  expect(mockMem.has('@tabla_cursos_danado_p1')).toBe(false);
  expect(mockCarpeta).toHaveLength(1);
  expect(JSON.parse(mockMem.get(P1)!).materias).toHaveLength(1);
});
