const mockMem = new Map<string, string>();
jest.mock('../utils/storage', () => ({
  storage: {
    getItem: async (k: string) => mockMem.get(k) ?? null,
    setItem: async (k: string, v: string) => { mockMem.set(k, v); },
    removeItem: async (k: string) => { mockMem.delete(k); },
    getAllKeys: async () => [...mockMem.keys()],
  },
}));

import { useStore, guardador } from '../store/useStore';
import { aplicarEnPerfil } from '../utils/aplicarEnPerfil';
import { cargarPerfilEstado } from '../utils/perfiles';
import { decodeCarrera, encodeCarrera } from '../utils/qrPayload';
import { jsonAMaterias } from '../utils/importExport';

const st = () => useStore.getState();
const carrera = () => {
  const d = decodeCarrera(encodeCarrera([
    { numero: 1, nombre: 'Cálculo I', semestre: 1, creditos_da: 8 },
    { numero: 2, nombre: 'Física', semestre: 1, creditos_da: 6 },
    { numero: 3, nombre: 'Cálculo II', semestre: 2, creditos_da: 8, previas: ['Cálculo I'] },
  ], ['Básica', 'Optativa']));
  return { materias: jsonAMaterias(d.materias, 3), tipos: d.tipos };
};
const qr = { nombre: 'Carrera importada', renombrar: false };
const vieja: any = { ...jsonAMaterias([{ numero: 1, nombre: 'Vieja', semestre: 1 }], 3)[0], id: 'vieja' };

beforeEach(async () => {
  mockMem.clear();
  await st().cargar();
  st().guardarMateria(vieja);
  st().actualizarConfig({ notaMaxima: 10, tiposFormacion: ['Básica'] });
  await guardador.vaciar();
});

test('perfil nuevo: no toca el que estaba en uso', async () => {
  expect(await aplicarEnPerfil('nuevo', carrera(), qr)).toBe('Carrera importada');
  expect(st().perfiles.map(p => p.nombre)).toEqual(['Perfil 1', 'Carrera importada']);
  expect(st().materias.map(m => m.nombre)).toEqual(['Cálculo I', 'Física', 'Cálculo II']);
  expect((await cargarPerfilEstado('p1')).materias.map(m => m.nombre)).toEqual(['Vieja']);
});

test('reemplazar el perfil en uso: previas correctas, conserva nombre y configuración, y suma los tipos', async () => {
  expect(await aplicarEnPerfil('p1', carrera(), qr)).toBe('Perfil 1');
  expect(st().materias.find(m => m.nombre === 'Cálculo II')!.previasNecesarias).toEqual([1]);
  expect(st().materias).toHaveLength(3);
  expect(st().config).toMatchObject({ notaMaxima: 10, tiposFormacion: ['Básica', 'Optativa'] });
  expect(st().perfiles[0].nombre).toBe('Perfil 1');
});

test('reemplazar otro perfil: el que está en uso queda igual', async () => {
  await st().crearPerfil('Dos');
  const dos = st().perfilActivoId;
  await aplicarEnPerfil('p1', carrera(), qr);
  expect(st().perfilActivoId).toBe(dos);
  expect(st().materias).toEqual([]);
  expect((await cargarPerfilEstado('p1')).materias).toHaveLength(3);
});

test('con 3 perfiles no se puede crear otro y no se pierde nada', async () => {
  await st().crearPerfil('Dos'); await st().crearPerfil('Tres');
  await expect(aplicarEnPerfil('nuevo', carrera(), qr)).rejects.toThrow('No se pudo crear');
  expect((await cargarPerfilEstado('p1')).materias).toHaveLength(1);
});

test('desde un archivo se renombra el perfil reemplazado', async () => {
  expect(await aplicarEnPerfil('p1', { materias: carrera().materias, config: { notaMaxima: 12 } }, { nombre: 'Veterinaria', renombrar: true })).toBe('Veterinaria');
  expect(st().perfiles[0].nombre).toBe('Veterinaria');
  expect(st().config.notaMaxima).toBe(12);
});
