/** Quinta tanda de 30 roturas (2.2.1): una prueba por punto que se puede probar sin la pantalla. */
import { clasesDeCursada, faltasMaxEfectivas, inicioDeCursada } from '../utils/asistencia';
import { pasaFiltrosVista } from '../utils/busquedaFiltros';
import { avisoPeso } from '../utils/calculos';
import { escribirFechaFiltro, rangoDeTexto } from '../utils/calendario';
import { sanitizarConfigImportada } from '../utils/configImport';
import { dejarDeCursar, empezarACursar } from '../utils/cursando';
import { bloquesDeFilas, expandirEventosICS, extraerEventosICS, parsearCSV, sumarBloques } from '../utils/horarioImportExport';
import { leerExportacionCompleta } from '../utils/importCompleto';
import { aplicarConfigJson, configAJson } from '../utils/importExport';
import { zonaBarra } from '../utils/metricas';
import { pasarAAutomatico, periodosTerminadosPendientes, vecesADescontar } from '../utils/periodosExamen';
import { textoResumenPerfil } from '../utils/resumenPerfil';
import { Config, Evaluacion, Materia } from '../types';

const config = {
  notaMaxima: 12, umbralExoneracion: 85, umbralAprobacion: 60, umbralPorExamen: 45, umbralExamenExoneracion: 50,
  usarEstadoAprobado: true, tiposFormacion: [], fechasLimiteExamen: [], fechasEjecutadas: [], modoExamen: 'manual',
  labelTeorica: 'Teórica', abrevTeorica: 'T', oportunidadesExamenDefault: 3,
} as unknown as Config;

const materia = (x: Partial<Materia> = {}): Materia => ({
  id: 'a', numero: 1, nombre: 'Alfa', semestre: 1, creditosQueDA: 0, creditosNecesarios: 0, previasNecesarias: [], esPreviaDe: [],
  cursando: false, usarNotaManual: true, notaManual: null, tipoNotaManual: 'numero', evaluaciones: [], oportunidadesExamen: 3, ...x,
});

const importar = (datos: Record<string, unknown>, actual: Partial<Config> = config) => {
  let puesto: Partial<Config> = {};
  const r = aplicarConfigJson({ cursus_config: 1, ...datos }, c => { puesto = c; }, actual);
  return { ...r, puesto };
};

const semanal = (desde: string, n: number) => Array.from({ length: n }, (_, i) => {
  const d = new Date(`${desde}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + i * 7);
  return { id: `${desde}${i}`, fecha: d.toISOString().slice(0, 10), horaInicio: 480, horaFin: 600, tipo: 'teorica' as const };
});

const simple = (peso: number, opcional = false) =>
  ({ id: `${peso}`, tipo: 'simple', nombre: 'x', pesoEnMateria: peso, tipoNota: 'numero', nota: null, notaMaxima: 12, opcional }) as Evaluacion;

describe('exámenes', () => {
  const anual = { ...config, examenRepetirCiclo: true, periodosExamen: [{ inicio: '01-07', fin: '15-07' }] } as Config;

  it('1: pasar a automático no descuenta un período viejo, y sí el próximo', () => {
    const c = { ...anual, ...pasarAAutomatico(anual, '2026-12-23') };
    expect(periodosTerminadosPendientes(c, '2026-12-23')).toEqual([]);
    expect(vecesADescontar(c, periodosTerminadosPendientes(c, '2027-07-16'))).toBe(1);
    const fijo = { ...config, periodosExamen: [{ inicio: '2026-07-01', fin: '2026-07-15' }] } as Config;
    expect(periodosTerminadosPendientes({ ...fijo, ...pasarAAutomatico(fijo, '2026-12-23') }, '2026-12-24')).toEqual([]);
  });

  it('1: tampoco si el modo automático llega en un archivo', () => {
    const { puesto } = importar({ modoExamen: 'automatico', examenRepetirCiclo: true, periodosExamen: [{ inicio: '01-01', fin: '02-01' }] });
    expect(puesto.examenRevisadoHasta).toBeDefined();
    expect(periodosTerminadosPendientes({ ...config, ...puesto } as Config, puesto.examenRevisadoHasta!)).toEqual([]);
  });
});

describe('asistencia al recursar', () => {
  const bloques = [...semanal('2025-03-10', 15), ...semanal('2026-03-09', 15)];

  it('4: cuenta solo las clases de esta cursada', () => {
    const m = empezarACursar(materia({ bloques, modoFaltasTeorica: 'porcentaje', asistenciaMinTeorica: 80 }), 3, false, '2026-04-20');
    expect(clasesDeCursada(m, 'teorica')).toBe(15);
    expect(faltasMaxEfectivas(m, 'teorica')).toBe(3);
    expect(dejarDeCursar(m)).not.toHaveProperty('clasesDesde');
  });

  it('4: sin cursada anterior cuentan todas, también con vacaciones en el medio', () => {
    expect(inicioDeCursada(semanal('2026-03-09', 15), '2026-04-20')).toBeUndefined();
    expect(inicioDeCursada([...semanal('2026-03-09', 16), ...semanal('2026-07-13', 10)], '2026-08-20')).toBeUndefined();
    expect(inicioDeCursada([], '2026-08-20')).toBeUndefined();
    expect(clasesDeCursada(empezarACursar(materia({ bloques }), 3, true, '2026-04-20'), 'teorica')).toBe(30);
  });
});

describe('importar horarios', () => {
  const ics = (extra: string, summary = 'Clase') => `BEGIN:VCALENDAR\nBEGIN:VEVENT\nDTSTART:20260310T080000\nDTEND:20260310T100000\n${extra}SUMMARY:${summary}\nEND:VEVENT\nEND:VCALENDAR`;
  const tipo = (s: string) => expandirEventosICS(extraerEventosICS(ics('', s)), 1)[0].tipo;
  const fila = (s: string) => parsearCSV(s)[0];

  it('5: el tipo sale de palabras completas', () => {
    expect(['Derecho Laboral', 'Elaboración de proyectos', 'Imparcialidad y ética', 'Hexámeros'].map(tipo)).toEqual(['otro', 'otro', 'otro', 'otro']);
    expect(['Física - Lab', 'Clase práctica', 'Laboratorio 2', 'Primer parcial', 'Examen final', 'Teórico', 'Teoría']
      .map(tipo)).toEqual(['practica', 'practica', 'practica', 'parcial', 'parcial', 'teorica', 'teorica']);
  });

  it('6: cada dos semanas, según el día en que empieza la semana', () => {
    const fechas = (regla: string) => expandirEventosICS(extraerEventosICS(ics(`RRULE:${regla}\n`)), 5).map(b => b.fecha);
    expect(fechas('FREQ=WEEKLY;WKST=SU;INTERVAL=2;BYDAY=SU,TU')).toEqual(['2026-03-10', '2026-03-22', '2026-03-24', '2026-04-05', '2026-04-07']);
    expect(fechas('FREQ=WEEKLY;INTERVAL=2;BYDAY=SU,TU')).toEqual(['2026-03-10', '2026-03-15', '2026-03-24', '2026-03-29', '2026-04-07', '2026-04-12']);
  });

  it('7: sin año, el más cercano a hoy', () => {
    jest.useFakeTimers({ now: new Date(2026, 11, 23, 12) });
    expect(fila('10/03 08:00 10:00 T').fecha).toBe('2027-03-10');
    expect(fila('01/12 08:00 10:00 T').fecha).toBe('2026-12-01');
    jest.useRealTimers();
  });

  it('8: lo repetido no se suma dos veces', () => {
    const nuevos = bloquesDeFilas(parsearCSV('10/03/2026 08:00 10:00 T\n11/03/2026 08:00 10:00 T\nmal'));
    const una = sumarBloques(materia(), nuevos);
    expect(una.bloques).toHaveLength(2);
    expect(sumarBloques(una, bloquesDeFilas(parsearCSV('10/03/2026 08:00 10:00 T')))).toBe(una);
  });

  it('18, 19 y 20: espacios en el rango, año corto y puntos', () => {
    const ok = { fecha: '2026-03-10', horaInicio: 480, horaFin: 600, tipo: 'teorica' };
    for (const s of ['10/03/2026 08:00 - 10:00 Teorica', '10/03/2026 8:00 a 10:00 Teorica', '10/03/26 08:00 10:00 Teorica', '10.03.2026 8.00 10.00 Teorica',
      '10/03/2026;08:00 - 10:00;Teorica', '10.03.26;8.00-10.00;T', '10/03/2026\t08:00\t10:00\tTeorica', '10/03/2026 8-10 Teorica']) {
      expect(fila(s)).toMatchObject(ok);
    }
    expect(fila('31/02/26 08:00 10:00').error).toMatch(/Fecha/);
    expect(fila('10/03/2026 08:00 10:75').error).toMatch(/Hora fin/);
  });

  it('21: una celda vacía no corre las que siguen', () => {
    expect(fila('10/03/2026;08:00;10:00;;Practica 2').tipo).toBe('otro');
    expect(fila('10/03/2026,08:00-10:00,,Practica 2').tipo).toBe('otro');
    expect(fila(';10/03/2026;08:00;10:00;Practica').tipo).toBe('practica');
    expect(fila('10/03/2026  08:00   10:00  Practica').tipo).toBe('practica');
  });
});

describe('archivo de configuración', () => {
  const periodos = (ciclo: boolean, inicio: string, fin: string) => importar({ examenRepetirCiclo: ciclo, periodosExamen: [{ inicio, fin }] }).ignorados.length;

  it('11: la app acepta lo que ella misma exporta', () => {
    const mio = { ...config, examenRepetirCiclo: true, periodosExamen: [{ inicio: '20-12', fin: '10-01' }, { inicio: '01-07', fin: '15-07' }] } as Config;
    const { puesto, ignorados } = importar(JSON.parse(JSON.stringify(configAJson(mio))));
    expect(ignorados).toEqual([]);
    expect(puesto.periodosExamen).toEqual(mio.periodosExamen);
  });

  it('12: rechaza fechas que no existen', () => {
    expect([periodos(true, '31-02', '99-99'), periodos(false, '2026-02-31', '2026-03-05'), periodos(false, '2026-03-05', '2026-03-01')]).toEqual([1, 1, 1]);
    expect([periodos(true, '29-02', '05-03'), periodos(false, '2026-03-01', '2026-03-05')]).toEqual([0, 0]);
  });

  it('13: lleva los ajustes que faltaban', () => {
    const extras = {
      estadoNombresPersonalizados: { exonerado: 'Salvada' }, estadoColoresPersonalizados: { exonerado: '#112233' },
      horarioFontSize: 14, vistaMesPuntos: 'evaluaciones', notasObtenidasModo: 'rangos', cuelloBotellaUmbral: 5,
    } as Partial<Config>;
    expect(importar(JSON.parse(JSON.stringify(configAJson({ ...config, ...extras })))).puesto).toMatchObject(extras);
    expect(importar({ horarioFontSize: 900 }).ignorados).toHaveLength(1);
  });

  it('24: sin nombres vacíos ni tipos repetidos', () => {
    const { puesto, ignorados } = importar({ labelTeorica: '', abrevTeorica: ' ', tiposFormacion: ['Mat', 'mat', '', ' '] });
    expect(ignorados.map(i => i.campo)).toEqual(['labelTeorica', 'abrevTeorica']);
    expect(puesto).toEqual({ tiposFormacion: ['Mat'] });
    expect(sanitizarConfigImportada({ labelOtro: ' ', tiposFormacion: ['Mat', 'mat', ''] }).config).toEqual({ tiposFormacion: ['Mat'] });
  });

  it('25: solo colores de verdad', () => {
    const colores = (exonerado: string) => sanitizarConfigImportada({ estadoColoresPersonalizados: { exonerado } }).config.estadoColoresPersonalizados;
    expect(['hola', '#12', '#gggggg', 'url(x)'].map(colores)).toEqual([{}, {}, {}, {}]);
    for (const c of ['#abc', '#A1B2C3', '#A1B2C3FF', 'rgba(1, 2, 3, 0.5)', 'hsl(120, 50%, 50%)']) expect(colores(c)).toEqual({ exonerado: c });
  });

  it('26: el semestre de una exportación completa tiene tope', () => {
    const perfiles = leerExportacionCompleta({ version: 2, perfiles: [{ nombre: 'P', materias: [materia({ semestre: 99999 })] }] }, 3);
    expect(perfiles[0].materias[0].semestre).toBe(40);
  });
});

describe('cifras y filtros', () => {
  it('14: una nota debajo del mínimo no se pinta como aprobada', () => {
    const u = { aprobacion: 6, exoneracion: 9, usarAprobado: true };
    expect([5.6, 5.999999999999999, 6, 8.9, 9].map(n => zonaBarra(n, u))).toEqual(['debajo', 'aprobado', 'aprobado', 'aprobado', 'exonerado']);
  });

  it('16: sin créditos, el perfil cuenta materias', () => {
    const estado = (cr: number) => ({ config, materias: [materia({ notaManual: 100, creditosQueDA: cr }), materia({ id: 'b', numero: 2 })] }) as any;
    expect(textoResumenPerfil(estado(0))).toBe('1/2 materias');
    expect(textoResumenPerfil(estado(5))).toBe('5/5 cr');
  });

  it('17: la que está para examen no figura para cursar', () => {
    const f = { mostrar: 'para_cursar', estados: [], tipos: [] } as any;
    expect(['reprobado', 'por_cursar', 'recursar', 'aprobado'].map(e => pasaFiltrosVista({ numero: 1 }, e, f, new Set([1]), true))).toEqual([false, true, true, true]);
    expect(pasaFiltrosVista({ numero: 1 }, 'reprobado', { ...f, mostrar: 'para_examen' }, new Set([1]), true)).toBe(true);
  });

  it('23: el filtro acepta el año', () => {
    expect(rangoDeTexto('01/02/2027', '15/03/2027', '2026-12-23')).toEqual({ desde: '2027-02-01', hasta: '2027-03-15' });
    expect(rangoDeTexto('01/02', '15/03/2027', '2026-12-23')).toEqual({ desde: '2027-02-01', hasta: '2027-03-15' });
    expect(rangoDeTexto('01/12/2026', '15/03', '2026-12-23')).toEqual({ desde: '2026-12-01', hasta: '2027-03-15' });
    expect(rangoDeTexto('01/12', '15/03/2027', '2026-12-23')).toEqual({ desde: '2026-12-01', hasta: '2027-03-15' });
    expect(rangoDeTexto('01/02/20', '', '2026-12-23')).toEqual({ desde: '2026-02-01', hasta: null });
    expect(['0', '01', '0102', '01/02/2', '010220279'].map(escribirFechaFiltro)).toEqual(['0', '01', '01/02', '01/02/2', '01/02/2027']);
  });

  it('27 y 28: el aviso de porcentajes', () => {
    expect(avisoPeso([simple(33.33), simple(33.33), simple(33.33)])).toBeNull();
    expect(avisoPeso([simple(99.9)])).toBe('Faltan 0,1% para llegar al 100%');
    expect(avisoPeso([simple(10, true)])).toMatch(/opcionales no cuentan/);
    expect(avisoPeso([simple(100), simple(10, true)])).toBeNull();
  });
});
