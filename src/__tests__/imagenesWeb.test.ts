/** R26-8: temas importados con imágenes de fondo que se cargan de internet. */
import { imagenesWebDe, sinImagenesWeb, textoSitios } from '../utils/imagenesWeb';
import { leerExportacionCompleta, resumenConfig } from '../utils/importCompleto';

const base = { fondo: '#111111', tarjeta: '#222222', texto: '#ffffff', textoSecundario: '#aaaaaa', acento: '#bb86fc', borde: '#333333' };
const img = (valor: string) => ({ tipo: 'imagen' as const, valor });
const propia = 'data:image/png;base64,AAAA';
const archivo = {
  version: 2,
  perfiles: [{
    nombre: 'Tema', materias: [],
    config: {
      tema: 'personalizado', notaMaxima: 12,
      temaPersonalizado: { ...base, fondoCarrera: img('https://uno.com/a.jpg'), fondoHorario: img(propia), fondoConfig: { tipo: 'color', valor: '#000000' } },
      temasGuardados: [
        { id: 't1', nombre: 'Mío', modo: 'personalizado', base: null, colores: { ...base, fondoMetricas: img('HTTP://x@Dos.com:8080/b.png?c') } },
        { id: 't2', nombre: 'Repite', modo: 'personalizado', base: null, colores: { ...base, fondoCarrera: img('https://uno.com/a.jpg') } },
        { id: 't3', nombre: 'Claro', modo: 'claro', base: null },
      ],
    },
  }],
};
const [perfil] = leerExportacionCompleta(archivo, 3);

test('encuentra las imágenes en el tema en uso y en los guardados, sin repetir', () => {
  expect(imagenesWebDe(perfil.config)).toEqual({ cantidad: 2, sitios: ['uno.com', 'dos.com:8080'] });
});

test('descartarlas deja todo lo demás igual', () => {
  const limpia = sinImagenesWeb(perfil.config!);
  expect(imagenesWebDe(limpia).cantidad).toBe(0);
  const { fondoCarrera, ...resto } = perfil.config!.temaPersonalizado!;
  expect(fondoCarrera).toBeDefined();
  expect(limpia.temaPersonalizado).toEqual(resto);
  expect(limpia.temaPersonalizado!.fondoHorario!.valor).toBe(propia);
  expect(limpia.temasGuardados!.map(t => t.nombre)).toEqual(['Mío', 'Repite', 'Claro']);
  expect(limpia.notaMaxima).toBe(12);
  expect(perfil.config!.temaPersonalizado!.fondoCarrera).toBeDefined(); // no toca el original
});

test('sin configuración o sin imágenes de internet no hay nada para preguntar', () => {
  expect(imagenesWebDe(undefined).cantidad).toBe(0);
  expect(imagenesWebDe({ temaPersonalizado: { ...base, fondoCarrera: img(propia) } }).cantidad).toBe(0);
});

test('el resumen final dice que se descartaron', () => {
  expect(resumenConfig({ ...perfil, imagenesWebDescartadas: true })).toContain('Las imágenes de internet no se importaron');
  expect(resumenConfig(perfil)).not.toContain('imágenes de internet');
});

test('nombra los sitios en una frase', () => {
  expect(textoSitios(['a.com'])).toBe('a.com');
  expect(textoSitios(['a.com', 'b.com'])).toBe('a.com y b.com');
  expect(textoSitios(['a.com', 'b.com', 'c.com', 'd.com'])).toBe('a.com, b.com y 2 más');
});
