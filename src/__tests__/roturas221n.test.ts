/** Ronda 14 de test-vul: lo que se rompió no vuelve a romperse. */
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
(global as any).__DEV__ = false;
import { Evaluacion, Materia } from '../types';
import { escribirFechaFiltro, fechaDeTexto, rangoDeTexto } from '../utils/calendario';
import { formatearDecimal, redondear } from '../utils/decimal';
import { repartirEvaluaciones, resumenEvaluaciones } from '../utils/importExport';
import { notaCorta, textoNotaFinal } from '../utils/numerosNotas';

const mat = (numero: number, nombre: string) => ({ id: `m${numero}`, numero, nombre, evaluaciones: [], bloques: [] }) as unknown as Materia;
const ev = (nombre: string) => ({ id: nombre, tipo: 'simple', nombre, pesoEnMateria: 50, tipoNota: 'numero', nota: 5, notaMaxima: 10 }) as Evaluacion;
const reparto = (ms: Materia[], ...entradas: [unknown, string][]) => {
  const r = repartirEvaluaciones(ms, entradas.map(([materia, n]) => ({ materia, evaluaciones: [ev(n)] })));
  return { ...r, porMateria: Object.fromEntries([...r.porMateria].map(([k, v]) => [k, v.map(e => e.nombre)])) };
};

describe('R14-1 y R14-5: a qué materia van las evaluaciones de un archivo', () => {
  const dos = [mat(1, 'Taller'), mat(2, 'Taller'), mat(3, 'Física')];
  test('con dos del mismo nombre no adivina, y lo dice', () => {
    const r = reparto(dos, ['Taller', 'A'], ['taller ', 'B'], ['Fisica', 'C']);
    expect(r.porMateria).toEqual({ m3: ['C'] });
    expect(r.procesadas).toBe(1);
    expect(resumenEvaluaciones(r, 3, [])).toContain('Hay más de una materia llamada "Taller"');
  });
  test('el número desempata', () => {
    expect(reparto(dos, [2, 'A'], ['1', 'B']).porMateria).toEqual({ m2: ['A'], m1: ['B'] });
  });
  test('una materia llamada como el número de otra', () => {
    for (const ms of [[mat(3, '12'), mat(12, 'Física')], [mat(12, 'Física'), mat(3, '12')]]) {
      expect(reparto(ms, ['12', 'A'], [12, 'B']).porMateria).toEqual({ m3: ['A'], m12: ['B'] });
    }
  });
});

test('R14-2: la tarjeta y "¿Cuánto necesitás?" redondean igual', () => {
  for (const escala of [5, 7, 10, 12, 100]) {
    for (let x = 0; x <= escala * 100; x++) {
      const pct = (x / 100 / escala) * 100;
      expect(textoNotaFinal(pct, 'numero', escala, [85, 60, 45]).split('/')[0].replace(/,0$/, '')).toBe(notaCorta(pct, escala, [85, 60, 45]));
    }
  }
  expect([redondear(2.05, 1), redondear(7.45, 1), redondear(1.005, 2), redondear(-2.05, 1)]).toEqual([2.1, 7.5, 1.01, -2.1]);
  expect([formatearDecimal(-0.001), formatearDecimal(2.05, 2, 1), formatearDecimal(1 / 3)]).toEqual(['0', '2,1', '0,33']);
});

test('R14-4: las barras escritas a mano separan el día del mes', () => {
  const tecleada = (s: string) => [...s].reduce((v, c) => escribirFechaFiltro(v + c), '');
  expect(['5/1', '05/01', '5/1/2027', '05012027', '5-1-2027', '31/12/2026', '15/6/2026'].map(tecleada))
    .toEqual(['05/1', '05/01', '05/01/2027', '05/01/2027', '05/01/2027', '31/12/2026', '15/06/2026']);
  expect(['5/1/2027', '2027-01-05'].map(t => fechaDeTexto(escribirFechaFiltro(t)))).toEqual(['2027-01-05', '2027-01-05']);
  expect(rangoDeTexto(tecleada('5/1'), '', '2026-12-23').desde).toBe('2026-01-05');
});
