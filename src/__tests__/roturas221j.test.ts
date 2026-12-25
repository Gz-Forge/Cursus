/** Correcciones de la ronda 10 (ver Registro_test-vul.md). */
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('../navigation/navegacion', () => ({ navegacion: { isReady: () => false, navigate: () => {} } }));
import { CONFIG_DEFAULT, useStore } from '../store/useStore';
import { perfilDeVuelta, useTutorial } from '../tutorial/estadoTutorial';
import { cuellosDeBotella, materiasDisponibles, materiasQueTraba, obtenerNotaFinal } from '../utils/calculos';
import { contar } from '../utils/cantidad';
import { dejarDeCursar, empezarACursar } from '../utils/cursando';
import { conservarElegidas } from '../utils/duplicados';
import { expandirEventosICS, leerICS, parsearCSV } from '../utils/horarioImportExport';
import { moverFin } from '../utils/horarioSelector';
import { repararMaterias } from '../utils/repararMaterias';
import { requisitosFaltantes } from '../utils/previas';
import { colorDeEvaluacion } from '../utils/vistaMes';

const C: any = { ...CONFIG_DEFAULT };
const M = (n: number, o: any = {}): any => ({
  id: 'm' + n, numero: n, nombre: 'Materia ' + n, semestre: 1, creditosQueDA: 6, creditosNecesarios: 0, previasNecesarias: [], esPreviaDe: [],
  cursando: false, usarNotaManual: false, notaManual: null, tipoNotaManual: 'porcentaje', evaluaciones: [], oportunidadesExamen: 3, bloques: [], faltas: [], ...o,
});
const E = (id: string, o: any = {}): any => ({ id, tipo: 'simple', nombre: id, pesoEnMateria: 50, tipoNota: 'numero', nota: null, notaMaxima: 12, ...o });
const falta = (id: string, fecha: string): any => ({ id, fecha, tipo: 'teorica' });

describe('R10-1: datos guardados con otra forma', () => {
  const basura = [null, 'x', 5, {}, [null], ['x'], [{}], true, [[null]], [['a', 2]]];
  it.each(['previasOpciones', 'previasSimultaneas', 'previasNecesarias', 'creditosPorTipo', 'historialOportunidades', 'colorBase'])('%s', campo => {
    for (const v of basura) {
      const ms = repararMaterias([M(1, { [campo]: v }), M(2), M(3)])!;
      expect(() => { materiasDisponibles(ms, C); requisitosFaltantes(ms[0], ms, () => 'por_cursar', 0, true); cuellosDeBotella(ms, C); }).not.toThrow();
    }
  });
  it('rescata lo que se entiende', () => {
    const [m] = repararMaterias([M(1, { previasOpciones: [['2', 3], [4], 'x'], bloques: [{ id: 5, fecha: '2026-05-01', horaInicio: '08:00', horaFin: null, tipo: 'x' }, { fecha: 'x' }] })])!;
    expect(m.previasOpciones).toEqual([[2, 3]]);
    expect(m.previasNecesarias).toEqual([4]);
    expect(m.bloques).toMatchObject([{ fecha: '2026-05-01', horaInicio: 480, horaFin: 540, tipo: 'otro' }]);
  });
  it('una nota o un máximo rotos no dan NaN', () => {
    for (const cambio of [{ nota: 'x' }, { notaMaxima: 'x' }, { notaMaxima: 0 }, { pesoEnMateria: NaN }, { fecha: 5 }]) {
      const [m] = repararMaterias([M(1, { evaluaciones: [E('a', { nota: 8, ...cambio })] })])!;
      expect(obtenerNotaFinal(m, C)).not.toBeNaN();
    }
  });
  it('lo que está bien no se toca', () => {
    const ms = [M(1, {
      previasOpciones: [[2, 3]], previasSimultaneas: [2], creditosPorTipo: [{ creditos: 5, tipos: ['A'] }], historialOportunidades: [{ fecha: '2026-01-01', origen: 'manual' }],
      bloques: [{ id: 'b', fecha: '2026-05-01', horaInicio: 480, horaFin: 600, tipo: 'teorica', salon: 'A' }], evaluaciones: [E('a', { nota: 8, fecha: '2026-05-01' })], fechaInicioPlazo: '2026-01-01',
    })];
    expect(repararMaterias(ms)).toBe(ms);
  });
  it('un número de color negativo tiene color', () => {
    expect(colorDeEvaluacion({ materia: M(-3), evaluacion: E('a') } as any, C)).toBeTruthy();
  });
});

describe('R10-2 y R10-4: volver del tutorial', () => {
  const perfiles = [{ id: 'a', nombre: 'A' }, { id: 'b', nombre: 'B' }, { id: 't', nombre: 'Tutorial', tutorial: true }];
  const con = (origen: string | null) => { useTutorial.setState(s => ({ guardado: { ...s.guardado, origen } })); return perfilDeVuelta()?.id; };
  it('al perfil de origen, o al primero si se borró', () => {
    useStore.setState({ perfiles, perfilActivoId: 't' } as any);
    expect([con('b'), con('borrado'), con(null)]).toEqual(['b', 'a', 'a']);
  });
});

it('R10-3: las faltas anteriores vuelven aunque haya una nueva', () => {
  const m = empezarACursar(M(1, { faltas: [falta('a', '2025-04-01'), falta('b', '2025-05-01')] }), 3, false, '2026-03-10');
  expect(dejarDeCursar({ ...m, faltas: [falta('n', '2026-03-12')] }).faltas!.map(f => f.id)).toEqual(['a', 'b', 'n']);
  expect(dejarDeCursar(m).faltas!.map(f => f.id)).toEqual(['a', 'b']);
});

const ics = (...l: string[]) => ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:1', 'SUMMARY:Clase', ...l, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
const clases = (t: string, n = 20) => expandirEventosICS(leerICS(t).eventos, n);
const H = ['DTSTART:20260310T100000', 'DTEND:20260310T110000'];

describe('calendarios', () => {
  it('R10-5: cada clase se pasa a la hora local con el horario de ese día', () => {
    const local = (iso: string) => { const d = new Date(iso); return d.getHours() * 60 + d.getMinutes(); };
    const c = clases(ics('DTSTART;TZID=America/New_York:20261020T120000', 'DTEND;TZID=America/New_York:20261020T130000', 'RRULE:FREQ=WEEKLY;COUNT=4'));
    expect(c.map(b => b.horaInicio)).toEqual(['2026-10-20T16:00Z', '2026-10-27T16:00Z', '2026-11-03T17:00Z', '2026-11-10T17:00Z'].map(local));
  });
  it('R10-7: BYMONTH limita los meses', () => {
    expect(clases(ics(...H, 'RRULE:FREQ=WEEKLY;BYMONTH=3')).map(b => b.fecha)).toEqual(['2026-03-10', '2026-03-17', '2026-03-24', '2026-03-31']);
    expect(clases(ics(...H, 'RRULE:FREQ=WEEKLY;BYMONTH=3,5')).filter(b => b.fecha.includes('-04-'))).toEqual([]);
  });
  it('una regla que no se lee avisa', () => {
    expect(leerICS(ics(...H, 'RRULE:FREQ=DAILY;BYMONTHDAY=5')).avisos).toHaveLength(1);
  });
  it('R10-8: RDATE suma días sueltos', () => {
    expect(clases(ics(...H, 'RDATE:20260312T150000,20260319T100000', 'EXDATE:20260319T100000')).map(b => [b.fecha, b.horaInicio, b.horaFin]))
      .toEqual([['2026-03-10', 600, 660], ['2026-03-12', 900, 960]]);
    expect(clases(ics(...H, 'RDATE;VALUE=DATE:20260312'))[1]).toMatchObject({ fecha: '2026-03-12', horaInicio: 600, horaFin: 660 });
  });
  it.each(['20260231T100000', '20260310T256000', '20261301T100000'])('R10-12: %s no existe y se avisa', f => {
    const r = leerICS(ics(`DTSTART:${f}`));
    expect([r.eventos.length, r.avisos.length]).toEqual([0, 1]);
  });
});

describe('R10-6: previas al resolver repetidas', () => {
  const lista = (nombre: string) => [M(1, { id: 'x' }), M(2, { id: 'x', nombre }), M(3, { previasNecesarias: [2] }), M(4, { previasOpciones: [[2, 3]] })];
  it('la misma materia: la previa pasa a la que queda', () => {
    const r = conservarElegidas(lista('Materia 1'), { x: 0 });
    expect(r.map(m => m.previasNecesarias)).toEqual([[], [1], []]);
    expect(r[2].previasOpciones).toEqual([[1, 3]]);
    expect(r[0].esPreviaDe).toEqual([3]);
  });
  it('otra materia: la previa se quita', () => {
    expect(conservarElegidas(lista('Otra'), { x: 0 })[1].previasNecesarias).toEqual([]);
  });
  it('con el mismo número no cambia nada', () => {
    const l = [M(1, { id: 'x' }), M(1, { id: 'x' }), M(3, { previasNecesarias: [1] })];
    expect(conservarElegidas(l, { x: 1 })).toEqual([l[1], l[2]]);
  });
});

it('R10-9: una materia salvada no está trabada', () => {
  const ms = [M(1, { esPreviaDe: [2, 3] }), M(2, { previasNecesarias: [1], usarNotaManual: true, notaManual: 95 }), M(3, { previasNecesarias: [1] })];
  expect(materiasQueTraba(ms[0], ms, C).map(m => m.numero)).toEqual([3]);
});

describe('R10-10: horas y fechas de una planilla', () => {
  it.each([
    '10/03/2026,8:00:00,10:00:00,T', '10/03/2026\t8:00 AM\t10:00 AM\tT', '10/03/2026 8am 10am T', '10/03/2026,0800,1000,T', '2026/03/10,08:00,10:00,T',
    '10/03/2026;8:00 a. m. - 10:00 a. m.;T', '2026-3-10 08:00 10:00 T', '10/03/2026,8:00:00-10:00:00,T',
  ])('%s', t => {
    expect(parsearCSV(t)[0]).toMatchObject({ fecha: '2026-03-10', horaInicio: 480, horaFin: 600, tipo: 'teorica' });
  });
  it('mediodía y medianoche', () => {
    expect(parsearCSV('10/03/2026,12:00 PM,12:00 AM,T')[0]).toMatchObject({ horaInicio: 720, horaFin: 1440 });
    expect(parsearCSV('10/03/2026,13:00 PM,15:00,T')[0].error).toBeTruthy();
  });
  it('un salón "1205" sin tipo sigue siendo el salón', () => {
    expect(parsearCSV('10/03/2026,08:00,10:00,,1205')[0]).toMatchObject({ tipo: 'otro', salon: '1205' });
  });
});

it('R10-13: el fin no pasa de las 24:00', () => {
  expect(moverFin(1430, 1440, 0).fin).toBe(1440);
  expect(moverFin(1430, 1440, -60).fin).toBe(1440);
  expect(moverFin(600, 660, -120).fin).toBe(615);
});

it('R10-16: singular y plural', () => {
  expect([contar(1, 'clase', 'clases'), contar(0, 'evaluación', 'evaluaciones'), contar(2, 'clase', 'clases')]).toEqual(['1 clase', '0 evaluaciones', '2 clases']);
});
