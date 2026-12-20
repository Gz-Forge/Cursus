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
const mockNavegar = jest.fn();
jest.mock('../navigation/navegacion', () => ({ navegacion: { isReady: () => true, navigate: (...a: unknown[]) => mockNavegar(...a) } }));

import { guardador, useStore } from '../store/useStore';
import { copiaAutomaticaSiToca, copiaManual } from '../utils/copiasServicio';
import {
  agregarCapaTutorial, avanzar, cerrarTutorial, cumplirPaso, empezarLeccion, perfilTutorial, prepararTutorial, quitarCapaTutorial, recibirAviso, revisarPerfil, revisarRegla,
  salirDelTutorial, useTutorial,
} from '../tutorial/estadoTutorial';
import { GUARDADO_VACIO } from '../tutorial/motor';
import { LECCIONES } from '../tutorial/tipos';
import { cerrarAviso } from '../utils/avisos';

const P1 = '@tabla_cursos_perfil_p1';
const mat = (id: string): any => ({
  id, numero: 1, nombre: id, semestre: 1, creditosQueDA: 6, creditosNecesarios: 0, previasNecesarias: [], esPreviaDe: [],
  cursando: false, usarNotaManual: false, notaManual: null, tipoNotaManual: 'numero', evaluaciones: [], oportunidadesExamen: 3,
});
const st = () => useStore.getState();
const tut = () => useTutorial.getState();

beforeEach(async () => {
  mockMem.clear(); mockCopias.clear(); mockNavegar.mockClear();
  useTutorial.setState({ guardado: GUARDADO_VACIO, ventana: null, lugar: null, hecho: false, achicada: false, ocupado: false });
  await st().cargar();
});
afterEach(() => { cerrarAviso(); jest.useRealTimers(); });

test('se ofrece solo en una instalación sin datos, y una sola vez', async () => {
  await prepararTutorial();
  expect(tut().ventana).toBe('inicio');
  await empezarLeccion(0);
  await salirDelTutorial();
  useTutorial.setState({ ventana: null });
  await prepararTutorial();
  expect(tut().ventana).toBeNull();
  mockMem.delete('@cursus_tutorial');
  st().guardarMateria(mat('A'));
  await prepararTutorial();
  expect(tut().ventana).toBeNull();
});

test('salir y terminar dejan el perfil propio idéntico', async () => {
  st().guardarMateria(mat('A'));
  await guardador.vaciar();
  const antes = mockMem.get(P1);
  await empezarLeccion(2);
  expect(st().perfilActivoId).toBe(perfilTutorial()!.id);
  expect(st().materias.length).toBeGreaterThan(20);
  st().guardarMateria(mat('B'));
  await salirDelTutorial();
  expect(st().perfilActivoId).toBe('p1');
  expect(mockMem.get(P1)).toBe(antes);
  expect(tut().guardado.pendiente).toEqual({ leccion: 'notas', paso: '3.1' });
  await empezarLeccion();
  expect(st().materias.some(m => m.id === 'B')).toBe(true); // sigue en el mismo perfil
  await cerrarTutorial({ borrar: true, usarAjustes: false });
  expect(mockMem.get(P1)).toBe(antes);
  expect(perfilTutorial()).toBeNull();
  expect(st().perfiles.map(p => p.id)).toEqual(['p1']);
});

test('los ajustes elegidos pasan al perfil propio solo si se pide', async () => {
  await empezarLeccion(0);
  st().actualizarConfig({ notaMaxima: 10, tarjetaMostrarNota: false });
  await cerrarTutorial({ borrar: true, usarAjustes: true });
  expect(st().config.notaMaxima).toBe(10);
  expect(st().config.tarjetaMostrarNota).toBe(true);
  expect(st().config.mostrarFelicitaciones).toBe(true);
  expect(tut().ventana).toBe('caminos'); // la carrera propia sigue vacía
});

test('con 3 perfiles propios el tutorial empieza igual, y solo se borra al terminar', async () => {
  await st().crearPerfil('Dos');
  await new Promise(r => setTimeout(r, 3));
  await st().crearPerfil('Tres');
  await new Promise(r => setTimeout(r, 3));
  await empezarLeccion(0);
  expect(tut().lugar).not.toBeNull();
  expect(st().perfilActivoId).toBe(perfilTutorial()!.id);
  await salirDelTutorial();
  expect(perfilTutorial()).not.toBeNull(); // salir a mitad lo conserva
  await empezarLeccion();
  await cerrarTutorial({ borrar: true, usarAjustes: false });
  expect(perfilTutorial()).toBeNull(); // terminar lo borra
  expect(st().perfiles).toHaveLength(3);
});

test('el perfil de tutorial no entra en las copias ni las dispara', async () => {
  await empezarLeccion(0);
  await guardador.vaciar();
  expect(await copiaAutomaticaSiToca()).toBe(false); // lo propio está vacío
  await salirDelTutorial();
  st().guardarMateria(mat('A'));
  await empezarLeccion();
  const copia = JSON.parse((await copiaManual()).texto);
  expect(copia.perfiles.map((p: any) => p.id)).toEqual(['p1']);
  expect(copia.copia.activoId).toBe('p1');
  expect(copia.perfiles[0].materias.map((m: any) => m.id)).toEqual(['A']);
});

test('marca en verde, avanza solo y termina la lección', async () => {
  await empezarLeccion(0);
  jest.useFakeTimers();
  cumplirPaso();
  expect(tut().hecho).toBe(true);
  jest.advanceTimersByTime(1000);
  expect(tut().lugar).toEqual({ leccion: 0, paso: 1 });
  revisarRegla();
  expect(tut().hecho).toBe(false);
  st().actualizarConfig({ notaMaxima: 100 });
  revisarRegla();
  expect(tut().hecho).toBe(true);
  jest.advanceTimersByTime(1000);
  avanzar();
  expect(tut().ventana).toBe('finLeccion');
  expect(tut().guardado.hechas).toEqual(['ajustes']);
  expect(tut().guardado.pendiente).toEqual({ leccion: 'materia', paso: '2.1' });
});

test('un aviso de otra pantalla solo cuenta en su paso', async () => {
  await empezarLeccion(2);
  recibirAviso('simulado');
  expect(tut().hecho).toBe(false);
  useTutorial.setState({ lugar: { leccion: 2, paso: LECCIONES[2].pasos.findIndex(p => p.fin === 'evento:simulado') } });
  recibirAviso('simulado');
  expect(tut().hecho).toBe(true);
});

test('si se cambia de perfil a mitad, se pausa', async () => {
  await empezarLeccion(1);
  await st().cambiarPerfil('p1');
  revisarPerfil();
  expect(tut().lugar).toBeNull();
  expect(tut().guardado.pendiente).not.toBeNull();
});

test('al reabrir la app dentro del tutorial ofrece seguir; si se cerró bien, no', async () => {
  await empezarLeccion(1);
  await prepararTutorial();
  expect(tut().ventana).toBe('retomar');
  await cerrarTutorial({ borrar: false, usarAjustes: false });
  await st().cambiarPerfil(perfilTutorial()!.id);
  useTutorial.setState({ ventana: null });
  await prepararTutorial();
  expect(tut().ventana).toBeNull();
});

test('con una ventana abierta, el cambio de pantalla espera a que se cierre', async () => {
  const pantalla = agregarCapaTutorial();
  const ventana = agregarCapaTutorial();
  await empezarLeccion(0);
  await empezarLeccion(7);
  expect(mockNavegar).not.toHaveBeenCalled();
  jest.useFakeTimers();
  quitarCapaTutorial(ventana);
  jest.advanceTimersByTime(100);
  expect(mockNavegar.mock.calls).toEqual([['Tabs', { screen: 'Ajustes' }, { pop: true }]]);
  quitarCapaTutorial(pantalla);
  jest.advanceTimersByTime(100);
  expect(mockNavegar).toHaveBeenCalledTimes(1);
});
