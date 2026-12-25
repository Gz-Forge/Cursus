/** Ronda 13 de test-vul: lo que se rompió no vuelve a romperse. */
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
(global as any).__DEV__ = false;
import { CONFIG_DEFAULT } from '../store/useStore';
import { Materia } from '../types';
import { superpuestasEnLote } from '../utils/bloquesLote';
import { avisoRepetidas, exportarJSONMateria, generarPromptHorario, materiaDelQr, parsearJSONMateria, sumarBloques } from '../utils/horarioImportExport';

const mat = (numero: number, nombre: string, x: Partial<Materia> = {}) =>
  ({ id: `m${numero}`, numero, nombre, cursando: false, evaluaciones: [], bloques: [], ...x }) as unknown as Materia;
const bl = (id: string, fecha: string, horaInicio: number, x = {}) => ({ id, fecha, horaInicio, horaFin: horaInicio + 60, tipo: 'teorica' as const, ...x });

describe('R13-1 y R13-3: a qué materia va el QR de un horario', () => {
  const dos = [mat(1, 'Electiva'), mat(2, 'Electiva', { cursando: true })];
  it('el QR lleva el número y ese decide entre nombres iguales', () => {
    const qr = JSON.parse(exportarJSONMateria(mat(1, 'Electiva')));
    expect(materiaDelQr(dos, qr).materia?.numero).toBe(1);
    expect(materiaDelQr(dos, { ...qr, numero: 2 }).materia?.numero).toBe(2);
  });
  it('un QR viejo, sin número, va a la que está en curso; si no se sabe, a ninguna', () => {
    expect(materiaDelQr(dos, { nombre: 'Electiva' }).materia?.numero).toBe(2);
    expect(materiaDelQr([mat(1, 'Electiva'), mat(2, 'Electiva')], { nombre: 'Electiva' })).toEqual({ materia: undefined, repetida: true });
  });
  it('sin mirar tildes ni mayúsculas, y con un solo nombre no importa el número', () => {
    expect(materiaDelQr([mat(5, 'calculo I')], { nombre: 'Cálculo I', numero: 3 }).materia?.numero).toBe(5);
    expect(materiaDelQr([mat(5, 'Física')], { nombre: 'Cálculo I', numero: 5 })).toEqual({ materia: undefined, repetida: false });
  });
});

it('R13-4: leer de nuevo el QR completa el salón', () => {
  const antes = mat(1, 'A', { bloques: [bl('a', '2026-03-02', 480)] });
  const qr = parsearJSONMateria(exportarJSONMateria(mat(1, 'A', { bloques: [bl('x', '2026-03-02', 480, { salon: 'Aula 5' })] })));
  const despues = sumarBloques(antes, qr);
  expect(despues.bloques).toEqual([{ ...antes.bloques![0], salon: 'Aula 5' }]);
  expect(avisoRepetidas(antes, despues, 1, 'QR')).toContain('la nota del QR');
});

it('R13-2: el cambio en lote cuenta las que se superponen', () => {
  const m = mat(1, 'A', { bloques: [bl('a', '2026-12-28', 540), bl('b', '2026-12-28', 720), bl('c', '2027-01-04', 540)] });
  const h = { horaInicio: 540, horaFin: 600 };
  expect(superpuestasEnLote(m, [], new Set(['a', 'b']), h)).toBe(2);
  expect(superpuestasEnLote(m, [], new Set(['b']), h)).toBe(1);
  expect(superpuestasEnLote(m, [], new Set(['a', 'c']), h)).toBe(0);
  const otra = mat(2, 'B', { cursando: true, bloques: [bl('z', '2027-01-04', 570)] });
  expect(superpuestasEnLote(m, [otra], new Set(['a', 'c']), h)).toBe(1);
});

it('R13-7: el texto para la IA usa el nombre original si está vacío', () => {
  const p = generarPromptHorario({ ...CONFIG_DEFAULT, labelTeorica: '', labelPractica: 'Taller', labelOtro: '' });
  expect(p).toContain('de tipo Teórica\n');
  expect(p).toContain('de tipo Taller\n');
  expect(p).toContain('(Otro)');
});
