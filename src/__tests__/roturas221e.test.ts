/** Ronda 6 de roturas (2.2.1). El número de cada prueba es el del registro. */
import { parsearCSV, parsearJSONMateria, parsearJSONMultiMateria, leerICS, expandirEventosICS } from '../utils/horarioImportExport';
import { mergeImportar, repartirEvaluaciones } from '../utils/importExport';
import { datosImagenHorario } from '../utils/imagenHorario';
import { contarMateriasPorTipo, mismaMateria, unirCambios } from '../utils/formulario';
import { leerBloque, problemaDeBloque } from '../utils/bloques';
import { convertirNotaDeTipo } from '../utils/calculos';
import { notaEnTexto } from '../utils/numerosNotas';
import { buscarAjustes } from '../utils/buscadorAjustes';
import { materiasTxt } from '../utils/cantidad';
import { contraste, legibleSobre, textoSobre } from '../theme/contraste';
import { sanitizarTema } from '../theme/sanitizarTema';
import { TEMAS_PREARMADOS } from '../theme/temasPrearmados';
import { temaClaro, temaOscuro } from '../theme/colors';
import { CONFIG_DEFAULT } from '../store/useStore';
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

const M = (numero: number, nombre: string, x: any = {}): any => ({
  id: 'm' + numero, numero, nombre, semestre: 1, creditosQueDA: 5, creditosNecesarios: 0, previasNecesarias: [], esPreviaDe: [],
  cursando: false, usarNotaManual: true, notaManual: null, evaluaciones: [], bloques: [], oportunidadesExamen: 3, tipoNotaManual: 'porcentaje', ...x,
});
const ev = (x: any = {}): any => ({ id: 'e1', tipo: 'simple', nombre: 'Parcial', pesoEnMateria: 100, tipoNota: 'numero', nota: null, notaMaxima: 10, fecha: '2026-03-10', ...x });

describe('dos pestañas con la misma materia', () => {
  const base = M(1, 'Algebra', { notaManual: 70 });
  it('1: cada dato que se cambió en un lado se conserva', () => {
    const unida = unirCambios(base, { ...base, nombre: 'Algebra I' }, { ...base, notaManual: 95 });
    expect([unida.nombre, unida.notaManual]).toEqual(['Algebra I', 95]);
  });
  it('1: si los dos cambiaron lo mismo, manda lo que se está escribiendo', () => {
    expect(unirCambios(base, { ...base, notaManual: 80 }, { ...base, notaManual: 95 }).notaManual).toBe(80);
  });
  it('1: un dato borrado del otro lado también se borra, y sin cambios es la misma referencia', () => {
    const conTipo = { ...base, tipoFormacion: 'Básica' };
    expect(unirCambios(conTipo, conTipo, base).tipoFormacion).toBeUndefined();
    expect(unirCambios(base, base, JSON.parse(JSON.stringify(base)))).toBe(base);
    expect(mismaMateria(base, { ...base, tipoFormacion: undefined })).toBe(true);
    expect(mismaMateria(base, { ...base, notaManual: 71 })).toBe(false);
  });
});

describe('notas', () => {
  it('3: pasar de % a número y volver no cambia la nota', () => {
    const n = convertirNotaDeTipo(84.96, 100, 'numero', 12);
    expect((n.nota! / 12) * 100).toBeLessThan(85);
    expect(convertirNotaDeTipo(n.nota, 12, 'porcentaje').nota).toBe(84.96);
    const p = convertirNotaDeTipo(10.19, 12, 'porcentaje');
    expect(convertirNotaDeTipo(p.nota, 100, 'numero', 12).nota).toBe(10.19);
  });
  it('8: la nota calculada no se muestra como si llegara', () => {
    const c = { ...CONFIG_DEFAULT, notaMaxima: 12, umbralExoneracion: 85 };
    expect([notaEnTexto(84.96, 'porcentaje', c), notaEnTexto(84.96, 'numero', c)]).toEqual(['84,96%', '10,19/12']);
    expect(notaEnTexto(85, 'porcentaje', c)).toBe('85,0%');
  });
});

describe('nombres sin tilde', () => {
  const con = (n: string) => mergeImportar([M(1, 'Cálculo I', { notaManual: 90 })], [{ nombre: n, semestre: 2 }] as any, 'actualizar', 3);
  it('4: actualizar encuentra la materia', () => {
    for (const n of ['Calculo I', 'Cálculo  I', 'CALCULO I']) {
      const r = con(n);
      expect(r).toHaveLength(1);
      expect(r[0].notaManual).toBe(90);
    }
    expect(con('Calculo II')).toHaveLength(2);
  });
  it('4: si existen las dos, cada una con la suya', () => {
    const r = mergeImportar([M(1, 'Física', { notaManual: 90 }), M(2, 'Fisica', { notaManual: 50 })],
      [{ nombre: 'Fisica', semestre: 3 }, { nombre: 'Física', semestre: 4 }] as any, 'actualizar', 3);
    expect(r.map(m => [m.nombre, m.semestre, m.notaManual]).sort()).toEqual([['Fisica', 3, 50], ['Física', 4, 90]]);
  });
  it('10: las evaluaciones también', () => {
    const de = (materia: string) => [...repartirEvaluaciones([M(1, 'Calculo II'), M(2, 'Cálculo I'), M(3, 'Calculo I')], [{ materia, evaluaciones: [ev()] }]).porMateria.keys()];
    expect([de('Calculo I'), de('CÁLCULO I'), de('cálculo  ii'), de('Otra')]).toEqual([['m3'], ['m2'], ['m1'], []]);
  });
});

describe('archivos de horario', () => {
  const leer = (t: string) => parsearCSV(t).map(f => f.error ?? [f.fecha, f.horaInicio, f.horaFin, f.tipo]);
  it('5: un evento con zona horaria se pasa a la hora del dispositivo', () => {
    const hora = (inicio: string, extra = '') => {
      const { eventos } = leerICS(`BEGIN:VEVENT\r\nDTSTART${inicio}\r\nDURATION:PT1H\r\n${extra}SUMMARY:X\r\nEND:VEVENT`);
      return expandirEventosICS(eventos, 3).map(b => `${b.fecha} ${b.horaInicio}`);
    };
    const local = (utc: string) => { const d = new Date(utc); const dos = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())} ${d.getHours() * 60 + d.getMinutes()}`; };
    expect(hora(';TZID=Europe/Madrid:20260310T150000')).toEqual([local('2026-03-10T14:00:00Z')]);
    expect(hora(';TZID="Asia/Tokyo":20260710T080000')).toEqual([local('2026-07-09T23:00:00Z')]);
    expect(hora(';VALUE=DATE-TIME;TZID=America/Montevideo:20260310T150000')).toEqual([local('2026-03-10T18:00:00Z')]);
    // Una zona que no se conoce, o ninguna: la hora tal cual.
    expect(hora(';TZID=Romance Standard Time:20260310T150000')).toEqual(['2026-03-10 900']);
    expect(hora(':20260310T150000')).toEqual(['2026-03-10 900']);
    // La clase cancelada con zona sale de la serie correcta.
    expect(hora(';TZID=Asia/Tokyo:20260710T080000', 'RRULE:FREQ=WEEKLY;COUNT=3\r\nEXDATE;TZID=Asia/Tokyo:20260717T080000\r\n'))
      .toEqual([local('2026-07-09T23:00:00Z'), local('2026-07-23T23:00:00Z')]);
  });
  it('11: un JSON guardado con el Bloc de notas', () => {
    const b = { fecha: '2026-03-10', horaInicio: 480, horaFin: 600, tipo: 'teorica' };
    expect(parsearJSONMateria('\uFEFF' + JSON.stringify({ bloques: [b] }))).toHaveLength(1);
    expect(parsearJSONMultiMateria('\uFEFF' + JSON.stringify({ materias: [{ nombre: 'A', bloques: [b] }] }))).toHaveLength(1);
    expect(() => parsearJSONMateria('hola')).toThrow('El archivo no es JSON válido');
  });
  it('12: celdas entre comillas', () => {
    const bien = ['2026-03-10', 480, 600, 'teorica'];
    expect(leer('"10/03/2026","08:00","10:00","Teórica"')).toEqual([bien]);
    expect(leer('"fecha","inicio","fin","tipo"\n"10/03/2026",08:00,"10:00","Teórica, grupo ""A"""')).toEqual([bien]);
    expect(leer('10/03/2026,08:00,10:00,Teórica')).toEqual([bien]);
  });
  it('13: el fin puede ser la medianoche', () => {
    expect(leer('10/03/2026;22:00;24:00;T\n10/03/2026;22:00;00:00;T\n10/03/2026;22:00-24:00;T')).toEqual(Array(3).fill(['2026-03-10', 1320, 1440, 'teorica']));
    expect(leer('10/03/2026;8:00 hs;10h;T')).toEqual([['2026-03-10', 480, 600, 'teorica']]);
    expect(leer('10/03/2026;22:00;24:30;T\n10/03/2026;24:00;25:00;T\n10/03/2026;00:00;00:00;T').every(x => typeof x === 'string')).toBe(true);
  });
  it('17: minutos enteros y salón con tope', () => {
    const b = { fecha: '2026-03-10', horaInicio: 480.5, horaFin: 600.25, tipo: 'teorica', salon: 'a'.repeat(5000) };
    expect(leerBloque(b, 'x')).toMatchObject({ horaInicio: 481, horaFin: 600, salon: 'a'.repeat(100) });
    expect(problemaDeBloque({ ...b, horaInicio: 480.1, horaFin: 480.4 })).toMatch(/posterior/);
    expect(problemaDeBloque({ ...b, horaInicio: '480' })).toMatch(/incompleto/);
  });
});

describe('imagen del horario', () => {
  const semana = ['09', '10', '11', '12', '13', '14', '15'].map(d => `2026-03-${d}`);
  const imagen = (...evaluaciones: any[]) => datosImagenHorario([M(1, 'A', { cursando: true, evaluaciones })], CONFIG_DEFAULT, semana);
  const textos = (d: ReturnType<typeof imagen>) => d?.bloques.map(b => b.textos.map(t => t.texto));
  it('9: las evaluaciones sin hora van arriba', () => {
    const sola = imagen(ev());
    expect(textos(sola)).toEqual([['A', 'Parcial', 'Sin hora']]);
    expect(sola!.horas).toEqual([]);
    const con = imagen(ev(), ev({ id: 'e2', fecha: '2026-03-14' }), ev({ id: 'e3', nombre: 'Final', hora: 480 }))!;
    expect(con.dias.map(d => d.nombre)).toContain('Sáb');
    const [a, , c] = con.bloques;
    expect(a.y + a.alto).toBeLessThanOrEqual(con.horas[0].y);
    expect(c.y).toBeGreaterThan(con.horas[0].y);
    expect(imagen()).toBeNull();
  });
  it('22: ninguna termina después de las 24:00', () => {
    expect(textos(imagen(ev({ hora: 1395 })))![0].join(' ')).not.toMatch(/24:15/);
    expect(textos(imagen(ev({ hora: 1380 })))![0]).toContain('23:00-24:00');
  });
});

describe('textos y colores', () => {
  it('18: un tipo llamado como algo de JavaScript', () => {
    expect({ ...contarMateriasPorTipo([{ tipoFormacion: 'Constructor' }, { tipoFormacion: 'constructor' }, { tipoFormacion: 'toString' }]) })
      .toEqual({ constructor: 2, tostring: 1 });
  });
  it('19: una sola materia va en singular', () => {
    expect([materiasTxt(0), materiasTxt(1), materiasTxt(2), materiasTxt(1, '0/1')]).toEqual(['0 materias', '1 materia', '2 materias', '0/1 materia']);
  });
  it('21: los temas se encuentran por su nombre', () => {
    for (const q of ['contraste', 'océano', 'oceano', 'atardecer']) expect(buscarAjustes(q).map(a => a.id)).toContain('temas-prearmados');
  });
  it('14: el texto de los botones se lee en todos los temas', () => {
    for (const p of TEMAS_PREARMADOS) {
      const t = sanitizarTema(p.colores);
      expect(contraste(t.sobreAcento, t.acento)).toBeGreaterThan(2.5);
    }
    expect(textoSobre('#FFEB3B')).toBe('#121212');
    expect(sanitizarTema({ ...TEMAS_PREARMADOS[0].colores, acentoFondo: '#FFFFFF' }).sobreAcento).toBe('#121212');
    expect(sanitizarTema(TEMAS_PREARMADOS[0].colores).sobreAcento).toBe('#FFFFFF');
  });
  it('15: los títulos de semestre se leen sobre cualquier fondo', () => {
    for (const fondo of ['#121212', '#F5F5F5', '#0B1D2A', '#000000']) {
      for (const c of [...temaOscuro.semestres, ...temaClaro.semestres]) expect(contraste(legibleSobre(c, fondo), fondo)).toBeGreaterThanOrEqual(3);
    }
    expect(legibleSobre('#4CAF50', '#121212')).toBe('#4CAF50');
  });
});
