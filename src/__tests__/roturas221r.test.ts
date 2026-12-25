jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn() } }));
import { generarEjemploCSV, generarEjemploTexto, parsearCSV } from '../utils/horarioImportExport';
import { leerJson } from '../utils/json';

const corto = (t: string) => parsearCSV(t).map(f => f.error ?? [f.fecha, f.horaInicio! / 60, f.horaFin! / 60, f.tipo, f.salon ?? '']);
const BASE = ['2027-03-10', 8, 10, 'teorica', 'Aula 3'];

describe('ronda 18: tablas de horarios', () => {
  test.each([
    ['salón antes del tipo', 'Fecha;Inicio;Fin;Salón;Tipo\n10/03/2027;8:00;10:00;Aula 3;Teórica'],
    ['con materia', 'Materia;Fecha;Desde;Hasta;Tipo;Aula\nÁlgebra;10/03/2027;8:00;10:00;Teórica;Aula 3'],
    ['con rango', 'Tipo,Salon,Fecha,Horario\nTeórica,Aula 3,10/03/2027,8:00 - 10:00'],
    ['día y fecha aparte', 'Día;Fecha;Hora inicio;Hora fin;Tipo;Salón\nMiércoles;10/03/2027;8;10;T;Aula 3'],
    ['día adelante de la fecha', 'Fecha,Inicio,Fin,Tipo,Salón\nMiércoles, 10/03/2027,8:00,10:00,Teórica,Aula 3'],
    ['nombres en otro separador', 'fecha,inicio,fin,tipo,salon\n10/03/2027;8:00;10:00;Teórica;Aula 3'],
    ['título antes', 'Horario de Álgebra 2027\nFecha;Inicio;Fin;Tipo;Salón\n10/03/2027;8:00;10:00;Teórica;Aula 3'],
    ['título sin encabezado', 'Mis clases\n10/03/2027;8:00;10:00;Teórica;Aula 3'],
    ['título y espacios', 'Horario de Álgebra 2027\n10/03/2027 8:00 10:00 Teórica Aula 3'],
    ['sin encabezado', '10/03/2027;8:00;10:00;Teórica;Aula 3'],
  ])('%s', (_n, t) => expect(corto(t)).toEqual([BASE]));

  test('sin columna de tipo, el salón no ocupa su lugar', () => {
    expect(corto('Fecha;Inicio;Fin;Salón\n10/03/2027;8:00;10:00;Aula 3')).toEqual([['2027-03-10', 8, 10, 'otro', 'Aula 3']]);
  });
  test.each(['\r', '\r\n', '\n'])('salto de línea %j', salto => {
    expect(corto(['10/03/2027;8:00;10:00;Teórica;Aula 3', '11/03/2027;8:00;10:00;Práctica;'].join(salto)))
      .toEqual([BASE, ['2027-03-11', 8, 10, 'practica', '']]);
  });
  test('celda con salto de línea', () => {
    expect(corto('10/03/2027;8:00;10:00;Teórica;"Aula 3\nsubsuelo"\n11/03/2027;8:00;10:00;Teórica;Aula 3'))
      .toEqual([['2027-03-10', 8, 10, 'teorica', 'Aula 3 subsuelo'], ['2027-03-11', 8, 10, 'teorica', 'Aula 3']]);
  });
  test('una comilla suelta no se come la fila siguiente', () => {
    expect(corto('10/03/2027;8:00;10:00;Teórica;Aula 3"\n11/03/2027;8:00;10:00;Teórica;Aula 3')).toHaveLength(2);
  });
  test('una primera fila mal escrita sigue dando su error', () => {
    for (const f of ['32/13/2027;8:00;10:00', '10-mar;8;10', '10 de marzo;8;10', '32/13/2027 8:00 10:00']) {
      const sep = f.includes(';') ? ';' : ' ';
      const r = parsearCSV(`${f}\n${['10/03/2027', '8:00', '10:00', 'Teórica', 'Aula 3'].join(sep)}`);
      expect(r).toHaveLength(2);
      expect(r[0].error).toMatch(/Fecha inválida/);
      expect(r[1].error).toBeUndefined();
    }
  });
  test('los ejemplos de la app', () => {
    for (const t of [generarEjemploCSV(), generarEjemploTexto()]) expect(corto(t).map(f => (f as unknown[])[3])).toEqual(['teorica', 'practica', 'otro']);
  });
});

describe('ronda 18: JSON con texto alrededor', () => {
  const dato = [{ nombre: 'Álgebra [1]', previas: ['A'] }];
  const j = JSON.stringify(dato, null, 2);
  test.each([['cerco', '```json\n' + j + '\n```'], ['cerco con texto', 'Acá va:\n```\n' + j + '\n```\nSuerte'], ['frase antes', 'Acá está tu plan:\n' + j],
    ['frase después', j + '\n\nAvisame si querés cambios.'], ['BOM', '\uFEFF' + j], ['limpio', j], ['Windows', '```json\r\n' + j + '\r\n```']])('%s', (_n, t) => {
    expect(leerJson(t)).toEqual(dato);
  });
  test('un JSON con ``` adentro de un texto no se recorta', () => {
    expect(leerJson('{"a":"```x```"}')).toEqual({ a: '```x```' });
  });
  test('lo que no es JSON sigue dando error', () => {
    for (const t of ['', 'hola', '[1,2', '```json\n[1,\n```', 'nota [1] y {2}']) expect(() => leerJson(t)).toThrow();
  });
});
