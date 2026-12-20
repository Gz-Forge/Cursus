const mockMem = new Map<string, string>();
jest.mock('../utils/storage', () => ({
  storage: {
    getItem: async (k: string) => mockMem.get(k) ?? null,
    setItem: async (k: string, v: string) => { mockMem.set(k, v); },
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
jest.mock('../utils/copiasDestino', () => ({}));

import { CONFIG_DEFAULT, useStore } from '../store/useStore';
import { aplicarSnapshot, capturarSnapshot } from '../utils/deviceSnapshot';
import { restaurarPerfil } from '../utils/copiasServicio';
import { hayLugarParaPerfil, perfilesALaVista, perfilesPropios } from '../utils/perfiles';

const P = (id: string, tutorial?: boolean) => ({ id, nombre: id, ...(tutorial ? { tutorial } : {}) });
const st = () => useStore.getState();
// Los ids de perfil salen de Date.now(): sin pausa, dos perfiles seguidos pueden repetir id.
const crear = async (nombre: string, extra?: { tutorial: true }) => {
  await new Promise(r => setTimeout(r, 3));
  await st().crearPerfil(nombre, extra);
};

beforeEach(async () => {
  mockMem.clear(); mockCopias.clear();
  await st().cargar();
});

test('el perfil del tutorial no cuenta para el tope', () => {
  expect(hayLugarParaPerfil([P('a'), P('b'), P('t', true)])).toBe(true);
  expect(hayLugarParaPerfil([P('a'), P('b'), P('c'), P('t', true)])).toBe(false);
});

test('el perfil del tutorial solo se lista si es el activo', () => {
  const ps = [P('a'), P('t', true)];
  expect(perfilesPropios(ps).map(p => p.id)).toEqual(['a']);
  expect(perfilesALaVista(ps, 'a').map(p => p.id)).toEqual(['a']);
  expect(perfilesALaVista(ps, 't').map(p => p.id)).toEqual(['a', 't']);
});

test('con 3 perfiles propios se puede crear el del tutorial, pero no un cuarto propio', async () => {
  await crear('Dos');
  await crear('Tres');
  await crear('Tutorial', { tutorial: true });
  expect(st().perfiles).toHaveLength(4);
  await crear('Cuatro');
  expect(st().perfiles).toHaveLength(4);
});

test('no se puede borrar el último perfil propio aunque exista el del tutorial', async () => {
  await crear('Tutorial', { tutorial: true });
  await st().eliminarPerfil('p1');
  expect(st().perfiles.some(p => p.id === 'p1')).toBe(true);
});

test('al borrar el activo se pasa a un perfil propio, no al del tutorial', async () => {
  await crear('Tutorial', { tutorial: true });
  const tut = st().perfilActivoId;
  await st().cambiarPerfil('p1');
  await crear('Dos');
  await st().cambiarPerfil('p1');
  await st().eliminarPerfil('p1');
  expect(st().perfilActivoId).not.toBe(tut);
  expect(st().perfiles.find(p => p.id === st().perfilActivoId)?.tutorial).toBeFalsy();
});

test('sincronizar no manda la carrera del tutorial', async () => {
  await crear('Tutorial', { tutorial: true });
  const snap = await capturarSnapshot();
  expect(snap.meta.activoId).toBe('p1');
  expect(snap.meta.perfiles.map(p => p.id)).toEqual(['p1']);
  expect(snap.estados[0].perfilId).toBe('p1');
});

test('recibir una sincronización conserva el perfil del tutorial', async () => {
  await crear('Tutorial', { tutorial: true });
  const tut = st().perfilActivoId;
  await st().cambiarPerfil('p1');
  const snap = await capturarSnapshot();
  await aplicarSnapshot(snap);
  expect(st().perfiles.find(p => p.id === tut)?.tutorial).toBe(true);
});

test('restaurar un perfil no se queda sin lugar por el del tutorial', async () => {
  await crear('Dos');
  await crear('Tres');
  await crear('Tutorial', { tutorial: true });
  expect(await restaurarPerfil({ id: 'p9', nombre: 'Viejo', materias: [], config: CONFIG_DEFAULT })).toBe('sin_lugar');
  await st().cambiarPerfil('p1');
  await st().eliminarPerfil(st().perfiles.find(p => p.nombre === 'Tres')!.id);
  expect(await restaurarPerfil({ id: 'p9', nombre: 'Viejo', materias: [], config: CONFIG_DEFAULT })).toBe('ok');
});
