jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn() } }));
import { generarICS } from '../utils/exportarICS';
import { expandirEventosICS, leerICS } from '../utils/horarioImportExport';
import { recortarLineas } from '../utils/textoSvg';
import { datosImagenHorario } from '../utils/imagenHorario';
import { Config, Materia } from '../types';

const materia = (id: string, extra: object = {}): Materia => ({
  id, numero: 1, nombre: 'Álgebra', semestre: 1, cursando: true, evaluaciones: [],
  bloques: [{ id: 'b0', fecha: '2027-03-10', horaInicio: 540, horaFin: 660, tipo: 'teorica' }], ...extra,
} as unknown as Materia);
const uids = (ics: string) => [...ics.matchAll(/UID:(.*)\r/g)].map(m => m[1]);

// Ronda 19 de test-vul.
describe('calendario .ics', () => {
  const salonDe = (salon: string) => expandirEventosICS(leerICS(generarICS(
    [materia('m', { bloques: [{ id: 'b', fecha: '2027-03-10', horaInicio: 540, horaFin: 660, tipo: 'teorica', salon }] })],
    { incluirEvaluaciones: false })).eventos, 1)[0].salon;

  it('conserva el salón, también con símbolos y largo', () => {
    expect(salonDe('Aula 3')).toBe('Aula 3');
    expect(salonDe('Edificio A, piso 2; aula \\n')).toBe('Edificio A, piso 2; aula \\n');
    expect(salonDe('x'.repeat(100))).toBe('x'.repeat(100));
    expect(salonDe('')).toBeUndefined();
  });

  it('de otra app: con renglones, con parámetros y repetido', () => {
    const ics = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nDTSTART:20270310T080000\r\nDTEND:20270310T100000\r\nRRULE:FREQ=WEEKLY;COUNT=2\r\n'
      + 'LOCATION;LANGUAGE=es:Aula 5\\nEdificio B\r\nSUMMARY:x\r\nEND:VEVENT\r\nEND:VCALENDAR';
    expect(expandirEventosICS(leerICS(ics).eventos, 4).map(b => b.salon)).toEqual(['Aula 5 Edificio B', 'Aula 5 Edificio B']);
  });

  it('las materias importadas de dos perfiles no comparten el identificador', () => {
    const de = (id: string, perfil?: string) => uids(generarICS(
      [materia(id, { evaluaciones: [{ id: 'e', tipo: 'simple', nombre: 'P', fecha: '2027-04-01' }] })], { incluirEvaluaciones: true, perfil }));
    expect(new Set([...de('importada_1_0', 'p1'), ...de('importada_1_0', 'p2')]).size).toBe(4);
    // Las creadas en la app ya tienen uno propio: no cambia lo que se exportó antes.
    expect(de('m1', 'p1')).toEqual(de('m1'));
  });
});

describe('imagen del horario', () => {
  it('no deja renglones vacíos ni parte palabras de dos letras', () => {
    expect(recortarLineas('MM', 10, 17, 3, true)).toEqual(['MM']);
    expect(recortarLineas('II de Arte', 12, 17, 9, true)).toEqual(['II', 'de', 'Ar-', 'te']);
  });

  it.each([1, 2, 3, 7])('con %i clases a la vez todos los días, la hora no se parte', n => {
    const fechas = ['2027-03-08', '2027-03-09', '2027-03-10', '2027-03-11', '2027-03-12'];
    const ms = Array.from({ length: n }, (_, i) => materia(`m${i}`, {
      bloques: fechas.map(f => ({ id: `${i}${f}`, fecha: f, horaInicio: 540, horaFin: 660, tipo: 'teorica' })),
    }));
    const d = datosImagenHorario(ms, { umbralExoneracion: 85, umbralAprobacion: 60, umbralPorExamen: 45, notaMaxima: 12 } as unknown as Config, fechas)!;
    const horas = d.bloques.map(b => b.textos.map(t => t.texto).filter(t => /\d/.test(t)).join(' '));
    expect([...new Set(horas)]).toEqual([['09:00-11:00', '09:00- 11:00', '09:00', ''][[1, 2, 3, 7].indexOf(n)]]);
    expect(d.bloques.flatMap(b => b.textos).every(t => t.texto.trim())).toBe(true);
  });
});
