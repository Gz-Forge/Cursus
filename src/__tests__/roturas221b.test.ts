/** Tercera tanda de 30 roturas (2.2.1): una prueba por punto del informe. */
import { totalOportunidades } from '../utils/oportunidades';
import { renumerarMaterias } from '../utils/calculos';
import { fechaDeTexto, rangoDeTexto } from '../utils/calendario';
import { sanitizarConfigImportada } from '../utils/configImport';
import { analizarUmbral, construirItems, resumirItems } from '../utils/cuantoNecesito';
import { avisoFaltasAnteriores, dejarDeCursar, empezarACursar } from '../utils/cursando';
import { textoConTope } from '../utils/decimal';
import { generarICS, nombresTipoDe } from '../utils/exportarICS';
import { salidaDeCrear } from '../utils/formulario';
import {
  expandirEventosICS, exportarJSONMultiMateria, leerICS, parsearJSONMultiMateria, repartirHorarios,
} from '../utils/horarioImportExport';
import { correr } from '../utils/horarioSelector';
import {
  carreraAJson, importarCarreraJson, jsonAMaterias, materiasAJson, mergeImportar, normalizarEvaluacionesImportadas,
  repartirEvaluaciones, resumenEvaluaciones,
} from '../utils/importExport';
import { promedioPonderado } from '../utils/metricas';
import { periodoSinCiclo } from '../utils/periodosExamen';
import { decodeCarrera, encodeCarrera } from '../utils/qrPayload';
import { repararMaterias } from '../utils/repararMaterias';
import type { BloqueHorario, Evaluacion, EvaluacionSimple, GrupoEvaluacion, Materia } from '../types';

const mats = (...nombres: string[]): Materia[] => jsonAMaterias(nombres.map(nombre => ({ nombre, semestre: 1 })), 3);
const simple = (id: string, extra: Partial<EvaluacionSimple> = {}): EvaluacionSimple => ({
  id, tipo: 'simple', nombre: id, pesoEnMateria: 50, tipoNota: 'numero', nota: null, notaMaxima: 12, ...extra,
});
const grupo = (id: string, subs: string[], peso = 40): GrupoEvaluacion => ({
  id, tipo: 'grupo', nombre: id, pesoEnMateria: peso,
  subEvaluaciones: subs.map(s => ({ id: s, nombre: s, tipoNota: 'numero', nota: null, notaMaxima: 12 })),
});
const ids = (ms: Materia[]) => ms.flatMap(m => m.evaluaciones.flatMap(e => (e.tipo === 'grupo' ? [e.id, ...e.subEvaluaciones.map(s => s.id)] : [e.id])));

describe('datos que se pierden o cambian', () => {
  it('1: cada evaluación tiene un id propio, estable al volver a abrir', () => {
    const [a, b] = mats('A', 'B');
    const evs: Evaluacion[] = [simple('x'), grupo('g', ['s'])];
    const rep = repararMaterias([{ ...a, evaluaciones: evs }, { ...b, evaluaciones: evs }]) as Materia[];
    expect(new Set(ids(rep)).size).toBe(6);
    expect(ids(rep).slice(0, 3)).toEqual(['x', 'g', 's']);
    expect(repararMaterias(rep)).toBe(rep);
    const importadas = jsonAMaterias([
      { nombre: 'A', semestre: 1, evaluaciones: evs as any }, { nombre: 'B', semestre: 1, evaluaciones: evs as any },
    ], 3);
    expect(new Set(ids(importadas)).size).toBe(6);
  });
  it('2: al dejar de repetir, el período pasa al que está en curso o al próximo', () => {
    const p = (inicio: string, fin: string, hoy: string) => { const r = periodoSinCiclo({ inicio, fin }, hoy); return [r.inicio, r.fin]; };
    expect(p('01-02', '15-02', '2026-12-21')).toEqual(['2027-02-01', '2027-02-15']);
    expect(p('01-12', '28-12', '2026-12-21')).toEqual(['2026-12-01', '2026-12-28']);
    expect(p('20-12', '10-01', '2026-12-21')).toEqual(['2026-12-20', '2027-01-10']);
    expect(p('20-12', '10-01', '2027-01-05')).toEqual(['2026-12-20', '2027-01-10']);
    expect(p('01-02', '29-02', '2026-12-21')).toEqual(['2027-02-01', '2027-02-28']);
  });
  it('3: un archivo que no dice si se repite no borra los períodos', () => {
    const leer = (periodosExamen: any[]) => sanitizarConfigImportada({ periodosExamen });
    expect(leer([{ inicio: '01-02', fin: '15-02' }]).config).toMatchObject({ examenRepetirCiclo: true, periodosExamen: [{ inicio: '01-02', fin: '15-02' }] });
    const mezcla = leer([{ inicio: '01-02', fin: '15-02' }, { inicio: '2027-07-01', fin: '2027-07-10' }]);
    expect(mezcla.config.periodosExamen).toEqual([{ inicio: '2027-07-01', fin: '2027-07-10' }]);
    expect(mezcla.ignorados).toContain('periodosExamen');
    const nada = sanitizarConfigImportada({ examenRepetirCiclo: false, periodosExamen: [{ inicio: '01-02', fin: '15-02' }] });
    expect(nada.config).not.toHaveProperty('periodosExamen');
    expect(nada.ignorados).toContain('periodosExamen');
  });
  it('4: "Actualizar" quita previas, créditos y tipo, por archivo y por QR', () => {
    const mia = jsonAMaterias([{ nombre: 'A', semestre: 1 }, { nombre: 'B', semestre: 2, previas: ['A'], creditos_da: 8, creditos_necesarios: 5, tipo_formacion: 'Básica' }], 3);
    const otra = jsonAMaterias([{ nombre: 'A', semestre: 1 }, { nombre: 'B', semestre: 2 }], 3);
    const qr = decodeCarrera(encodeCarrera(materiasAJson(otra))).materias;
    for (const json of [JSON.parse(JSON.stringify(carreraAJson(otra, []))).materias, qr]) {
      const b = mergeImportar(mia, json, 'actualizar', 3)[1];
      expect([b.previasNecesarias, b.creditosQueDA, b.creditosNecesarios, b.tipoFormacion]).toEqual([[], 0, 0, undefined]);
    }
    // Un archivo escrito a mano, sin esos campos, los deja como estaban.
    expect(mergeImportar(mia, [{ nombre: 'B', semestre: 2 }], 'actualizar', 3)[1].previasNecesarias).toEqual([1]);
  });
  it('5: una previa que no existe no pasa a señalar a la próxima materia', () => {
    const [a] = mats('A');
    const con = [{ ...a, previasNecesarias: [2] }];
    const nueva = { ...mats('Nueva')[0], numero: 0 };
    expect(renumerarMaterias(con, nueva).find(m => m.id === a.id)!.previasNecesarias).toEqual([]);
    expect(mergeImportar(con, [{ nombre: 'Nueva', semestre: 1 }], 'solo_nuevas', 3)[0].previasNecesarias).toEqual([]);
  });
  it('8: salir de Crear materia avisa aunque solo se tocaran los campos sueltos', () => {
    const [ini] = mats('');
    expect(salidaDeCrear(ini, ['Nombre'], ini)).toBe('salir');
    for (const c of [{ creditosQueDA: 8 }, { semestre: 3 }, { tipoFormacion: 'Básica' }, { cursando: true }, { notaManual: 70 }]) {
      expect(salidaDeCrear({ ...ini, ...c }, ['Nombre'], ini)).toBe('faltan');
    }
  });
  it('9: avisa cuántas pruebas de un grupo no entraron', () => {
    const g = grupo('Quices', Array.from({ length: 60 }, (_, i) => `q${i}`));
    const { materias, avisos } = importarCarreraJson([], [{ nombre: 'A', semestre: 1, evaluaciones: [g] as any }], 'reemplazar', 3);
    expect((materias[0].evaluaciones[0] as GrupoEvaluacion).subEvaluaciones).toHaveLength(50);
    expect(avisos.join()).toMatch(/Quices.*60 pruebas.*50/);
    expect(resumenEvaluaciones({ procesadas: 1, repetidas: 0 }, 1, ['A'])).toMatch(/hasta 50.*A/);
  });
  it('10: importar dos veces no duplica, y dos iguales en el archivo entran las dos', () => {
    const [a] = mats('A');
    const archivo = [{ materia: 'A', evaluaciones: [simple('Parcial'), simple('Parcial'), grupo('g', ['s'])] }];
    const una = repartirEvaluaciones([a], archivo);
    expect([una.porMateria.get(a.id)!.length, una.repetidas]).toEqual([3, 0]);
    const luego = { ...a, evaluaciones: una.porMateria.get(a.id)!.map(e => (e.tipo === 'simple' ? { ...e, nota: 9 } : e)) };
    const dos = repartirEvaluaciones([luego], archivo);
    expect([dos.porMateria.size, dos.repetidas]).toEqual([0, 3]);
  });
});

describe('notas y asistencia', () => {
  it('11: un grupo sin pruebas todavía se puede sacar', () => {
    const r = resumirItems(construirItems([simple('p', { nota: 12, pesoEnMateria: 60 }), grupo('Talleres', [])]).items);
    expect([r.obtenido, r.pesoPendiente, r.pendientes.map(x => x.nombre)]).toEqual([60, 40, ['Talleres']]);
    expect(analizarUmbral(r.obtenido, r.pesoPendiente, 85).tipo).toBe('posible');
    expect(resumirItems(construirItems([grupo('g', ['a', 'b', 'c'])]).items).pendientes).toHaveLength(3);
  });
  it('12: al recursar no cuentan las faltas anteriores, y vuelven si fue un error', () => {
    const faltas = [{ id: 'f', fecha: '2025-05-05', tipo: 'teorica' as const }];
    const m = { ...mats('A')[0], faltas };
    const c = empezarACursar(m, 3);
    expect(c.faltas).toBeUndefined();
    expect(avisoFaltasAnteriores(c)).toMatch(/La falta/);
    expect(dejarDeCursar(c)).toEqual({ ...m, cursando: false });
    const primera = empezarACursar(m, 3, true);
    expect([primera.faltas, avisoFaltasAnteriores(primera)]).toEqual([faltas, null]);
  });
  it('13 y 14: el campo no muestra más que el tope', () => {
    expect(['5000', '100', '99,55', '', '7,'].map(t => textoConTope(t, 2, 100))).toEqual(['100', '100', '99,55', '', '7,']);
  });
  it('15: el total suma las usadas en esta cursada', () => {
    const uso = { fecha: '2026-07-01', origen: 'manual' as const };
    const m = { ...mats('A')[0], oportunidadesExamen: 3, historialOportunidades: [uso, uso] };
    expect(totalOportunidades(m, 3)).toBe(5);
    expect(totalOportunidades({ ...m, oportunidadesExamen: 1 }, 3)).toBe(3);
    expect(totalOportunidades(empezarACursar(m, 3), 3)).toBe(3);
  });
  it('16: el promedio por semestre pondera igual que el general', () => {
    expect(promedioPonderado([{ nota: 100, creditos: 9 }, { nota: 50, creditos: 1 }])).toBe(95);
    expect(promedioPonderado([{ nota: 100, creditos: 0 }, { nota: 50, creditos: 0 }])).toBe(75);
    expect(promedioPonderado([])).toBeNull();
  });
  it('17: no hay 31 de febrero', () => {
    expect([fechaDeTexto('31/02/2026'), fechaDeTexto('28/02/2026'), fechaDeTexto('1/2/2026')]).toEqual([null, '2026-02-28', null]);
  });
  it('18: el máximo guardado sobrevive a exportar e importar', () => {
    const leer = (maximoNumero: any) => (normalizarEvaluacionesImportadas([simple('p', { tipoNota: 'porcentaje', notaMaxima: 100, maximoNumero })])[0] as EvaluacionSimple).maximoNumero;
    expect([leer(50), leer(-1), leer('x')]).toEqual([50, undefined, undefined]);
  });
});

describe('horarios', () => {
  it('20: el rango cruza fin de año', () => {
    expect(rangoDeTexto('01/12', '28/02', '2026-12-21')).toEqual({ desde: '2026-12-01', hasta: '2027-02-28' });
    expect(rangoDeTexto('01/12', '28/02', '2027-01-10')).toEqual({ desde: '2026-12-01', hasta: '2027-02-28' });
    expect(rangoDeTexto('01/03', '30/06', '2026-12-21')).toEqual({ desde: '2026-03-01', hasta: '2026-06-30' });
    expect(rangoDeTexto('01/03', '3', '2026-12-21')).toEqual({ desde: '2026-03-01', hasta: null });
  });
  it('22: los botones mueven un solo borde, 15 minutos justos', () => {
    expect(correr(530, 575, 0, 15)).toEqual({ inicio: 530, fin: 590 });
    expect(correr(530, 575, -15, 0)).toEqual({ inicio: 515, fin: 575 });
    expect(correr(5, 60, -15, 0).inicio).toBe(0);
    expect(correr(530, 1435, 0, 15).fin).toBe(1440);
    expect(correr(530, null, 15, 0)).toEqual({ inicio: 545, fin: null });
  });
});

describe('importar y exportar', () => {
  const ics = (...lineas: string[]) => ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', ...lineas, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const bloques = (t: string, semanas = 1) => expandirEventosICS(leerICS(t).eventos, semanas);
  const bloque = (tipo: BloqueHorario['tipo']): BloqueHorario => ({ id: tipo, fecha: '2026-03-02', horaInicio: 480, horaFin: 600, tipo });

  it('25: el tipo de clase vuelve igual, aunque el nombre de la materia lo confunda', () => {
    const [m] = mats('Teoría, números y prácticas');
    const tipos: BloqueHorario['tipo'][] = ['teorica', 'practica', 'parcial', 'otro'];
    for (const nombres of [{}, { labelPractica: 'Taller', labelOtro: 'Teórico-práctico' }]) {
      const texto = generarICS([{ ...m, bloques: tipos.map(bloque) }], { incluirEvaluaciones: false, nombresTipo: nombresTipoDe(nombres as any) });
      expect(expandirEventosICS(leerICS(texto).eventos, 1, nombresTipoDe(nombres as any)).map(b => b.tipo)).toEqual(tipos);
    }
    expect(bloques(ics('DTSTART:20260303T100000', 'SUMMARY:Física - Teórico'))[0].tipo).toBe('teorica');
  });
  it('26: un feriado no entra como clase de 24 horas, y se avisa', () => {
    const r = leerICS(ics('DTSTART;VALUE=DATE:20260501', 'DTEND;VALUE=DATE:20260502', 'SUMMARY:Feriado'));
    expect(r.eventos).toEqual([]);
    expect(r.avisos.join()).toMatch(/1 evento de todo el día/);
  });
  it('27: una clase que pasa la medianoche va en los dos días', () => {
    const partes = (fin: string) => bloques(ics('DTSTART:20260303T220000', `DTEND:${fin}`)).map(b => [b.fecha, b.horaInicio, b.horaFin]);
    expect(partes('20260304T010000')).toEqual([['2026-03-03', 1320, 1440], ['2026-03-04', 0, 60]]);
    expect(partes('20260304T000000')).toEqual([['2026-03-03', 1320, 1440]]);
  });
  it('28: repite cada mes, y avisa si no entiende la repetición', () => {
    const fechas = (inicio: string, regla: string) => bloques(ics(`DTSTART:${inicio}T100000`, `RRULE:FREQ=MONTHLY${regla}`), 18).map(b => b.fecha);
    expect(fechas('20260310', '')).toEqual(['2026-03-10', '2026-04-10', '2026-05-10', '2026-06-10', '2026-07-10']);
    expect(fechas('20260310', ';BYDAY=2TU;COUNT=3')).toEqual(['2026-03-10', '2026-04-14', '2026-05-12']);
    expect(fechas('20260327', ';BYDAY=-1FR;COUNT=3')).toEqual(['2026-03-27', '2026-04-24', '2026-05-29']);
    expect(fechas('20260331', '')).toEqual(['2026-03-31', '2026-05-31', '2026-07-31']);
    expect(fechas('20260331', ';BYMONTHDAY=-1;INTERVAL=2')).toEqual(['2026-03-31', '2026-05-31', '2026-07-31']);
    const r = leerICS(ics('DTSTART:20260310T100000', 'RRULE:FREQ=YEARLY'));
    expect([r.eventos.length, r.avisos.length]).toEqual([1, 1]);
  });
  it('29: el horario vuelve a la materia correcta aunque dos se llamen igual', () => {
    const lista = jsonAMaterias([{ nombre: 'Electiva', semestre: 1 }, { nombre: 'Electiva', semestre: 2 }], 3);
    const texto = exportarJSONMultiMateria([lista[0], { ...lista[1], bloques: [bloque('teorica')] }]);
    const { cambiadas } = repartirHorarios(lista, parsearJSONMultiMateria(texto));
    expect(cambiadas.map(m => m.id)).toEqual([lista[1].id]);
  });
  it('30: un semestre con decimales da un error claro', () => {
    expect(() => jsonAMaterias([{ nombre: 'A', semestre: 1 }], 3)).not.toThrow();
    expect(() => mergeImportar([], [{ nombre: 'A', semestre: 2.5 }], 'reemplazar', 3)).toThrow(/entero/);
  });
});
