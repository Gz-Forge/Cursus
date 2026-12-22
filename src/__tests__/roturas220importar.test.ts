const mockMem = new Map<string, string>();
let mockFallar: ((k: string, v: string) => boolean) | null = null;
jest.mock('../utils/storage', () => ({
  storage: {
    getItem: async (k: string) => mockMem.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      if (mockFallar?.(k, v)) throw new Error('sin espacio');
      mockMem.set(k, v);
    },
    removeItem: async (k: string) => { mockMem.delete(k); },
    getAllKeys: async () => [...mockMem.keys()],
  },
}));

import { useStore, CONFIG_DEFAULT } from '../store/useStore';
import { aplicarEnPerfil } from '../utils/aplicarEnPerfil';
import { calcularNotaTotal, derivarEstado } from '../utils/calculos';
import { estadoDePorcentaje } from '../utils/cuantoNecesito';
import { expandirEventosICS, extraerEventosICS, parsearCSV, parsearJSONMateria } from '../utils/horarioImportExport';
import { combinarConfig, leerExportacionCompleta } from '../utils/importCompleto';
import {
  aplicarConfigJson, importarCarreraJson, jsonAMaterias, materiasAJson, MateriaJson, mergeImportar,
  normalizarEvaluacionesImportadas, previsualizarImportacion,
} from '../utils/importExport';
import { decodeCarrera, encodeCarrera, esChunkQR, joinChunks, splitEnChunks, sumarChunk } from '../utils/qrPayload';
import type { Config, Materia } from '../types';

const st = () => useStore.getState();
const semestresDePrevias = (ms: Materia[], nombre: string) =>
  ms.find(m => m.nombre === nombre)!.previasNecesarias.map(n => ms.find(m => m.numero === n)?.semestre);
const nombresDePrevias = (ms: Materia[], nombre: string) =>
  ms.find(m => m.nombre === nombre)!.previasNecesarias.map(n => ms.find(m => m.numero === n)?.nombre);
const completa = (materias: any[], config?: any) => leerExportacionCompleta({ version: 2, perfiles: [{ nombre: 'P', materias, config }] }, 3)[0];
const cruda = (x: any) => ({ id: x.nombre, nombre: 'A', numero: 1, semestre: 1, cursando: false, evaluaciones: [], previasNecesarias: [], usarNotaManual: false, notaManual: null, ...x });
const simple = (x: any) => ({ id: 'e', tipo: 'simple', nombre: 'E', pesoEnMateria: 100, tipoNota: 'numero', nota: null, notaMaxima: 10, ...x });

beforeEach(async () => { mockFallar = null; mockMem.clear(); await st().cargar(); });

describe('5: partes de QR', () => {
  const qr = (i: any, t: any) => esChunkQR(JSON.stringify({ i, t, d: 'x' }));
  it('rechaza totales y posiciones imposibles', () => {
    expect([qr(0, 4000000000), qr(0, 1.5), qr(-1, 3), qr(3, 3), qr(0.5, 3), qr(0, 0)]).toEqual(Array(6).fill(false));
    expect([qr(0, 1), qr(2, 3)]).toEqual([true, true]);
  });
  it('una carrera de 500 materias entra', () => {
    const datos: MateriaJson[] = Array.from({ length: 500 }, (_, i) => ({
      numero: i + 1, nombre: `Materia ${Math.sin(i).toString(36)}`, semestre: 1 + (i % 10), creditos_da: i % 13, tipo_formacion: `Tipo ${i % 9}`,
    }));
    const partes = splitEnChunks(encodeCarrera(datos));
    expect(partes.every(p => esChunkQR(JSON.stringify(p)))).toBe(true);
    let leidas: (string | undefined)[] = [];
    [...partes].reverse().forEach(p => { leidas = sumarChunk(leidas, p); });
    expect(decodeCarrera(joinChunks(leidas as string[])).materias).toEqual(datos);
  });
  it('otra serie de códigos empieza de nuevo', () => {
    const a = sumarChunk(sumarChunk([], { i: 0, t: 3, d: 'a0' }), { i: 1, t: 3, d: 'a1' });
    expect(sumarChunk(a, { i: 1, t: 3, d: 'a1' })).toBe(a);
    expect(sumarChunk(a, { i: 0, t: 2, d: 'b0' })).toEqual(['b0', undefined]);
    expect(sumarChunk(a, { i: 0, t: 3, d: 'c0' })).toEqual(['c0', undefined, undefined]);
  });
});

describe('15 y 19: cálculo de la nota', () => {
  it('33 + 33 + 34 con 5, 7 y 6 es 60: aprobado', () => {
    const total = calcularNotaTotal([[33, 5], [33, 7], [34, 6]].map(([pesoEnMateria, nota]) => simple({ pesoEnMateria, nota })));
    expect(derivarEstado(total, CONFIG_DEFAULT)).toBe('aprobado');
    expect(estadoDePorcentaje(total!, CONFIG_DEFAULT)).toBe('aprobado');
    expect(derivarEstado(59.99, CONFIG_DEFAULT)).toBe('reprobado');
  });
  it('un grupo vacío y sin peso no borra la nota; con peso sigue pendiente', () => {
    const grupo = (pesoEnMateria: number): any => ({ id: 'g', tipo: 'grupo', nombre: 'G', pesoEnMateria, subEvaluaciones: [] });
    expect(calcularNotaTotal([simple({ nota: 10 }), grupo(0)])).toBe(100);
    expect(calcularNotaTotal([simple({ nota: 10, pesoEnMateria: 70 }), grupo(30)])).toBeNull();
    expect(calcularNotaTotal([grupo(0)])).toBeNull();
  });
});

describe('17: notas dentro de los límites', () => {
  const leer = (x: any) => { const [e] = normalizarEvaluacionesImportadas([simple(x)]) as any[]; return [e.nota, e.notaMaxima]; };
  it.each([
    [{ nota: 999 }, [10, 10]], [{ nota: -50 }, [0, 10]], [{ nota: 5, notaMaxima: 0 }, [5, 10]],
    [{ nota: 50, notaMaxima: 0 }, [null, 10]], [{ nota: '7,5' }, [7.5, 10]], [{ nota: 'x' }, [null, 10]],
    [{ nota: 150, tipoNota: 'porcentaje', notaMaxima: 5 }, [100, 100]], [{ nota: 40, notaMaxima: 50 }, [40, 50]],
  ])('%j', (x, esperado) => expect(leer(x)).toEqual(esperado));
  it('también en grupos, y el peso', () => {
    const [g] = normalizarEvaluacionesImportadas([{ id: 'g', tipo: 'grupo', nombre: 'G', pesoEnMateria: 900, subEvaluaciones: [simple({ nota: 99 })] } as any]) as any[];
    expect([g.pesoEnMateria, g.subEvaluaciones[0].nota]).toEqual([100, 10]);
  });
});

describe('18: umbrales', () => {
  const aplicar = (x: any, actual: Partial<Config> = CONFIG_DEFAULT) => {
    let update: any = {};
    const r = aplicarConfigJson({ cursus_config: 1, ...x }, u => { update = u; }, actual);
    return { update, ignorados: r.ignorados.map(i => i.campo), aplicados: r.aplicados };
  };
  it('desordenados y con oportunidades decimales: se ignoran y se informa', () => {
    const r = aplicar({ umbralExoneracion: 10, umbralAprobacion: 90, oportunidadesExamenDefault: 2.5, notaMaxima: 12 });
    expect(r).toEqual({ update: { notaMaxima: 12 }, aplicados: ['notaMaxima'], ignorados: ['oportunidadesExamenDefault', 'umbralExoneracion', 'umbralAprobacion'] });
  });
  it('uno solo se mira junto con los actuales', () => {
    expect(aplicar({ umbralAprobacion: 90 }).ignorados).toEqual(['umbralAprobacion']);
    expect(aplicar({ umbralAprobacion: 70 }).update).toEqual({ umbralAprobacion: 70 });
  });
  it('en una exportación completa', () => {
    const p = completa([cruda({})], { umbralExoneracion: 10, umbralAprobacion: 90, umbralPorExamen: 45, notaMaxima: 12 });
    expect(p.configIgnorados).toEqual(['umbralExoneracion', 'umbralAprobacion', 'umbralPorExamen']);
    expect(combinarConfig(CONFIG_DEFAULT, p)).toMatchObject({ notaMaxima: 12, umbralExoneracion: CONFIG_DEFAULT.umbralExoneracion });
    expect(combinarConfig(CONFIG_DEFAULT, { materias: [], config: { umbralExoneracion: 10 } }).umbralExoneracion).toBe(CONFIG_DEFAULT.umbralExoneracion);
  });
});

describe('21: números repetidos', () => {
  it('a la que no trae se le da uno libre', () => {
    const ms = jsonAMaterias([{ nombre: 'A', semestre: 1, numero: 2 }, { nombre: 'B', semestre: 1 }, { nombre: 'C', semestre: 2, previas: ['B'] }], 3);
    expect(new Set(ms.map(m => m.numero)).size).toBe(3);
    expect(ms.find(m => m.nombre === 'A')!.numero).toBe(2);
    expect(nombresDePrevias(ms, 'C')).toEqual(['B']);
  });
  it('repetidos en el archivo', () => {
    const ms = jsonAMaterias([{ nombre: 'A', semestre: 1, numero: 2 }, { nombre: 'B', semestre: 1, numero: 2 }, { nombre: 'C', semestre: 2, numero: 3, previas: ['B'] }], 3);
    expect(ms.map(m => m.numero)).toEqual([1, 2, 3]);
    expect(nombresDePrevias(ms, 'C')).toEqual(['B']);
  });
  it('en una exportación completa la primera lo conserva', () => {
    const { materias } = completa([cruda({ nombre: 'A', numero: 2 }), cruda({ nombre: 'B', numero: 2 }), cruda({ nombre: 'C', numero: 5, previasNecesarias: ['2'] })]);
    expect(materias.map(m => m.numero)).toEqual([2, 6, 5]);
    expect(nombresDePrevias(materias, 'C')).toEqual(['A']);
  });
});

describe('22: dos materias con el mismo nombre', () => {
  const base = () => {
    const ms = jsonAMaterias([
      { nombre: 'Electiva', semestre: 1, numero: 1 }, { nombre: 'Tesis', semestre: 3, numero: 2 }, { nombre: 'Electiva', semestre: 5, numero: 3 },
      { nombre: 'Final', semestre: 6, numero: 4 },
    ], 3);
    ms[1].previasNecesarias = [1];
    ms[3].previasNecesarias = [1, 3];
    return ms;
  };
  it('ida y vuelta por archivo y por QR', () => {
    const json = materiasAJson(base());
    expect(json[1]).toMatchObject({ previas: ['Electiva'], previas_numeros: [1] });
    expect(json[0]).not.toHaveProperty('previas_numeros');
    for (const datos of [json, decodeCarrera(encodeCarrera(json)).materias]) {
      const { materias, avisos } = importarCarreraJson([], datos, 'reemplazar', 3);
      expect(semestresDePrevias(materias, 'Tesis')).toEqual([1]);
      expect(semestresDePrevias(materias, 'Final')).toEqual([1, 5]);
      expect(avisos).toEqual([]);
    }
  });
  it('sin el número usa la de un semestre anterior y avisa', () => {
    const json = materiasAJson(base()).slice(0, 3).map(({ previas_numeros, ...d }) => d);
    const { materias, avisos } = importarCarreraJson([], json, 'reemplazar', 3);
    expect(semestresDePrevias(materias, 'Tesis')).toEqual([1]);
    expect(avisos.join()).toMatch(/mismo nombre.*Tesis/);
  });
  it('"solo nuevas" agrega la segunda y la vista previa cuenta las dos', () => {
    const json = materiasAJson(base());
    const tengo = jsonAMaterias([{ nombre: 'Electiva', semestre: 1 }], 3);
    expect(previsualizarImportacion([], json, 'reemplazar', 3).nuevas).toHaveLength(4);
    expect(previsualizarImportacion(tengo, json, 'solo_nuevas', 3)).toMatchObject({ nuevas: ['Electiva', 'Final', 'Tesis'], sinCambios: 1 });
    expect(semestresDePrevias(mergeImportar(tengo, json, 'solo_nuevas', 3), 'Final').sort()).toEqual([1, 5]);
  });
  it('volver a importar lo mismo no cambia nada', () => {
    const ms = base();
    for (const modo of ['solo_nuevas', 'actualizar'] as const) {
      expect(previsualizarImportacion(ms, materiasAJson(ms), modo, 3)).toMatchObject({ nuevas: [], cambian: [], borran: [], sinCambios: 4 });
    }
  });
});

describe('23 y 24: previas que no coinciden o se traban', () => {
  it('encuentra la previa sin tildes ni mayúsculas', () => {
    const ms = jsonAMaterias([{ nombre: 'Cálculo I', semestre: 1 }, { nombre: 'Física', semestre: 2, previas: ['calculo  i'] }], 3);
    expect(nombresDePrevias(ms, 'Física')).toEqual(['Cálculo I']);
  });
  it('gana la que coincide exacto', () => {
    const ms = jsonAMaterias([{ nombre: 'Analisis', semestre: 1 }, { nombre: 'Análisis', semestre: 1 }, { nombre: 'Z', semestre: 2, previas: ['Analisis'] }], 3);
    expect(nombresDePrevias(ms, 'Z')).toEqual(['Analisis']);
  });
  it('lista las que no existen', () => {
    const p = previsualizarImportacion([], [{ nombre: 'Física', semestre: 2, previas: ['Álgebra'] }], 'solo_nuevas', 3);
    expect(p.avisos).toEqual(['Previas que no se encontraron y no se agregan: "Álgebra" en Física.']);
  });
  it('avisa de ciclos y quita la previa de sí misma', () => {
    const { materias, avisos } = importarCarreraJson([], [
      { nombre: 'A', semestre: 1, previas: ['B'] }, { nombre: 'B', semestre: 1, previas: ['A'] }, { nombre: 'C', semestre: 1, previas: ['C'] },
      { nombre: 'D', semestre: 1, previas_a_la_vez: ['E'] }, { nombre: 'E', semestre: 1, previas_a_la_vez: ['D'] },
      { nombre: 'F', semestre: 2, previas_una_de: [['A', 'C']] },
    ], 'reemplazar', 3);
    expect(nombresDePrevias(materias, 'C')).toEqual([]);
    expect(avisos).toEqual([
      'Se pedían a sí mismas como previa y se quitó: C.',
      'No se van a poder cursar porque sus previas se piden entre sí: A; B.',
    ]);
  });
});

describe('25: números entre comillas en una exportación completa', () => {
  it('se convierten, y lo que no es número toma un valor usable', () => {
    const { materias } = completa([
      cruda({ creditosQueDA: '8', semestre: 'dos', oportunidadesExamen: 'x', notaManual: 900 }),
      cruda({ nombre: 'B', numero: '2', creditosQueDA: '8', semestre: '2', creditosNecesarios: '7,5', notaManual: '80' }),
    ]);
    expect(materias.reduce((a, m) => a + m.creditosQueDA, 0)).toBe(16);
    expect(materias.map(m => [m.numero, m.semestre, m.creditosNecesarios, m.oportunidadesExamen, m.notaManual])).toEqual([[1, 1, 0, 3, 100], [2, 2, 7.5, 3, 80]]);
  });
});

describe('26: si falla la importación no queda un perfil vacío', () => {
  it('vuelve al perfil de antes', async () => {
    const materias = jsonAMaterias([{ nombre: 'Mía', semestre: 1 }], 3);
    st().guardarMateria(materias[0]);
    mockFallar = (_k, v) => v.includes('Importada');
    await expect(aplicarEnPerfil('nuevo', { materias: jsonAMaterias([{ nombre: 'Importada', semestre: 1 }], 3) }, { nombre: 'N', renombrar: false }))
      .rejects.toThrow('sin espacio');
    expect(st().perfiles.map(p => p.id)).toEqual(['p1']);
    expect(st().perfilActivoId).toBe('p1');
    expect(st().materias.map(m => m.nombre)).toEqual(['Mía']);
  });
});

describe('27 y 28: calendarios', () => {
  const ics = (...lineas: string[]) => ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', ...lineas, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const fechas = (texto: string, semanas = 4) => expandirEventosICS(extraerEventosICS(texto), semanas).map(b => b.fecha.slice(5));
  const martes = ['DTSTART:20260303T100000', 'DTEND:20260303T120000']; // 03/03/2026 es martes

  it('la Z se pasa a la hora del dispositivo', () => {
    const [b] = expandirEventosICS(extraerEventosICS(ics('DTSTART:20260310T130000Z', 'DTEND:20260310T150000Z')), 1);
    const local = new Date(Date.UTC(2026, 2, 10, 13));
    expect([b.horaInicio, b.horaFin - b.horaInicio]).toEqual([local.getHours() * 60 + local.getMinutes(), 120]);
  });
  it('con zona horaria escrita queda como está', () => {
    const [b] = expandirEventosICS(extraerEventosICS(ics('DTSTART;TZID="America/Montevideo":20260310T130000', 'DTEND;TZID=America/Montevideo:20260310T150000')), 1);
    expect([b.horaInicio, b.horaFin]).toEqual([780, 900]);
  });
  it('martes y jueves hasta el 18/03', () => {
    expect(fechas(ics(...martes, 'RRULE:FREQ=WEEKLY;BYDAY=TU,TH;UNTIL=20260318T235959')))
      .toEqual(['03-03', '03-05', '03-10', '03-12', '03-17']);
    expect(fechas(ics(...martes, 'RRULE:FREQ=WEEKLY;UNTIL=20260310'))).toEqual(['03-03', '03-10']);
  });
  it('cada dos semanas, cantidad, diaria y días excluidos', () => {
    expect(fechas(ics(...martes, 'RRULE:FREQ=WEEKLY;INTERVAL=2'))).toEqual(['03-03', '03-17']);
    expect(fechas(ics(...martes, 'RRULE:FREQ=WEEKLY;COUNT=3'), 16)).toEqual(['03-03', '03-10', '03-17']);
    expect(fechas(ics(...martes, 'RRULE:FREQ=DAILY;COUNT=2'))).toEqual(['03-03', '03-04']);
    expect(fechas(ics(...martes, 'RRULE:FREQ=WEEKLY', 'EXDATE:20260310T100000,20260317T100000'))).toEqual(['03-03', '03-24']);
    expect(fechas(ics(...martes, 'RRULE:FREQ=WEEKLY'))).toEqual(['03-03', '03-10', '03-17', '03-24']);
  });
  it('una clase movida reemplaza a la de ese día', () => {
    const serie = ics('UID:x', ...martes, 'RRULE:FREQ=WEEKLY;COUNT=3').replace('END:VCALENDAR', '');
    const movida = ics('UID:x', 'RECURRENCE-ID:20260310T100000', 'DTSTART:20260311T100000', 'DTEND:20260311T120000');
    expect(fechas(serie + movida).sort()).toEqual(['03-03', '03-11', '03-17']);
  });
  it('duración en vez de fin, sin confundirla con la del recordatorio', () => {
    const minutos = (...l: string[]) => expandirEventosICS(extraerEventosICS(ics('DTSTART:20260303T100000', ...l)), 1).map(b => b.horaFin - b.horaInicio);
    const alarma = ['BEGIN:VALARM', 'DURATION:PT5M', 'END:VALARM'];
    expect(minutos(...alarma, 'DURATION:PT1H30M')).toEqual([90]);
    expect(minutos(...alarma)).toEqual([60]);
    expect(minutos('DURATION:PT20H')).toEqual([840, 360]); // sigue al día siguiente
  });
});

describe('29 y 30: planillas y fechas', () => {
  it('la primera fila con el día delante no se pierde', () => {
    for (const sep of ['\t', ',', ';', ' ']) {
      const filas = parsearCSV([['Lunes 09/03/2026', '08:00', '10:00', 'T'], ['Martes 10/03/2026', '08:00', '10:00', 'P']].map(f => f.join(sep)).join('\n'));
      expect(filas.map(f => [f.fecha, f.horaInicio, f.tipo])).toEqual([['2026-03-09', 480, 'teorica'], ['2026-03-10', 480, 'practica']]);
    }
  });
  it('salta el encabezado y muestra el error de una primera fila rara', () => {
    expect(parsearCSV('Día;Hora;Fin\n10/03/2026;08:00;10:00')).toHaveLength(1);
    expect(parsearCSV('Inicio de clases;Desde;Hasta\n10/03/2026;08:00;10:00')).toHaveLength(1);
    expect(parsearCSV('el 10/03/2026;08:00;10:00')[0].error).toMatch(/Fecha inválida/);
  });
  it.each([
    ['Taller', 'otro'], ['Tutoría', 'otro'], ['Prueba', 'parcial'], ['Parcial práctico', 'parcial'], ['Examen', 'parcial'],
    ['Teórica', 'teorica'], ['Teórico', 'teorica'], ['T', 'teorica'], ['teo', 'teorica'], ['Clase teórica', 'teorica'],
    ['Práctica', 'practica'], ['prac.', 'practica'], ['P', 'practica'], ['', 'otro'],
  ])('tipo %s: %s', (texto, tipo) => expect(parsearCSV(`10/03/2026;08:00;10:00;${texto}`)[0].tipo).toBe(tipo));
  it('fechas que no existen', () => {
    expect(['31/02/2026', '2026-02-31', '31/04', '10/13/2026'].map(f => !!parsearCSV(`${f};08:00;10:00`)[0].error)).toEqual(Array(4).fill(true));
    const bloque = (x: any) => () => parsearJSONMateria(JSON.stringify([{ fecha: '2026-03-15', horaInicio: 480, horaFin: 600, ...x }]));
    expect(bloque({ fecha: '15/03/2026' })).toThrow(/AAAA-MM-DD/);
    expect(bloque({ horaInicio: -60 })).toThrow(/entre 0 y 1440/);
    expect(bloque({ horaFin: 5000 })()[0].horaFin).toBe(1440);
  });
  it('en carreras y exportaciones completas se descartan', () => {
    const bloques: any[] = [{ fecha: '2026-02-31', horaInicio: 480, horaFin: 600 }, { fecha: '2026-03-02', horaInicio: 480, horaFin: 600, tipo: 'zzz' }];
    const [a] = jsonAMaterias([{ nombre: 'A', semestre: 1, bloques }], 3);
    const [b] = completa([cruda({ bloques })]).materias;
    for (const m of [a, b]) expect(m.bloques!.map(x => [x.fecha, x.tipo])).toEqual([['2026-03-02', 'otro']]);
  });
});
