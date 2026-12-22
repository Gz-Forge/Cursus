/** Cuarta tanda de 30 roturas (2.2.1): una prueba por punto del informe que se puede probar sin la pantalla. */
const mockMem = new Map<string, string>();
jest.mock('../utils/storage', () => ({
  storage: {
    getItem: async (k: string) => mockMem.get(k) ?? null,
    setItem: async (k: string, v: string) => { mockMem.set(k, v); },
    removeItem: async (k: string) => { mockMem.delete(k); },
    getAllKeys: async () => [...mockMem.keys()],
  },
}));

import { estadoAsistencia } from '../utils/asistencia';
import { buscarAjustes } from '../utils/buscadorAjustes';
import { coincideMateria, partirCoincidencia } from '../utils/busqueda';
import { agruparPorTipo, renumerarMaterias, resumenSemestre } from '../utils/calculos';
import { completarLoJusto, enEscala, ItemNota } from '../utils/cuantoNecesito';
import { MAX_SEMESTRE } from '../utils/decimal';
import { restaurarMateria } from '../utils/deshacer';
import { generarICS, nombresTipoDe } from '../utils/exportarICS';
import { inicioQueEntra } from '../utils/horarioLayout';
import { recortarIcono } from '../utils/iconoEstado';
import { jsonAMaterias, validarItemsMateriaJson } from '../utils/importExport';
import { notaAPct, pctANota, textoNotaFinal } from '../utils/numerosNotas';
import { apartarPerfilDanado, cargarMeta, cargarPerfilEstado, clavePerfil, claveMeta, guardarMeta } from '../utils/perfiles';
import { finVigente, inicioAIso, periodosTerminadosPendientes, vecesADescontar } from '../utils/periodosExamen';
import { colorDeMateria, nombreEvaluacion } from '../utils/vistaMes';
import type { Config, Materia } from '../types';

const CFG = {
  notaMaxima: 12, umbralExoneracion: 80, umbralAprobacion: 60, umbralPorExamen: 40, umbralExamenExoneracion: 60,
  usarEstadoAprobado: true, tiposFormacion: [], fechasEjecutadas: [], coloresHorario: {}, oportunidadesExamenDefault: 3,
} as unknown as Config;
const mats = (...ms: { nombre: string; semestre?: number; creditos_da?: number }[]): Materia[] =>
  jsonAMaterias(ms.map(m => ({ semestre: 1, ...m })) as any, 3);
const item = (extra: Partial<ItemNota>): ItemNota =>
  ({ id: 'i', nombre: 'i', peso: 50, tipoNota: 'numero', notaMaxima: 12, ...extra } as ItemNota);

describe('críticas', () => {
  it('1: el último día del período no descuenta; al otro día, una vez', () => {
    const cfg = { ...CFG, periodosExamen: [{ inicio: '2026-12-01', fin: '2026-12-21' }], examenRevisadoHasta: '2026-12-21' };
    expect(periodosTerminadosPendientes(cfg, '2026-12-21')).toEqual([]);
    const p = periodosTerminadosPendientes(cfg, '2026-12-22');
    expect(p).toEqual(['2026-12-21']);
    expect(vecesADescontar(cfg, p)).toBe(1);
    const ciclo = { ...cfg, examenRepetirCiclo: true, periodosExamen: [{ inicio: '01-12', fin: '31-12' }], examenRevisadoHasta: '2026-12-31' };
    expect(periodosTerminadosPendientes(ciclo, '2026-12-31')).toEqual([]);
    expect(periodosTerminadosPendientes(ciclo, '2027-01-01')).toEqual(['2026-12-31']);
  });

  it('3: lo que se arrastra al final del día termina a medianoche como tarde', () => {
    expect(inicioQueEntra(1410, 120)).toBe(1320);
    expect(inicioQueEntra(600, 120)).toBe(600);
    expect(inicioQueEntra(600, 2000)).toBe(0);
  });

  it('4: un segundo daño no pisa lo apartado antes', async () => {
    mockMem.clear();
    for (const roto of ['{"uno', '{"dos', '{"tres']) {
      mockMem.set(clavePerfil('p1'), roto);
      await cargarPerfilEstado('p1').catch(() => null);
      await apartarPerfilDanado('p1');
    }
    expect([...mockMem].filter(([k]) => k.includes('danado')).map(([, v]) => v).sort()).toEqual(['{"dos', '{"tres', '{"uno']);
  });

  it('5: si se pierde la lista vuelven nombres, orden, activo y la marca del tutorial', async () => {
    mockMem.clear();
    const meta = { activoId: 'p3', perfiles: [{ id: 'p3', nombre: 'Medicina' }, { id: 'p1', nombre: 'Letras' }, { id: 't', nombre: 'Tutorial', tutorial: true }] };
    for (const p of meta.perfiles) mockMem.set(clavePerfil(p.id), '{"materias":[],"config":{}}');
    await guardarMeta(meta as any);
    mockMem.set(claveMeta, '{');
    expect(await cargarMeta()).toEqual(meta);
  });
});

describe('notas', () => {
  it('6: una nota que pasa a % y vuelve es la misma, y llegar justo alcanza', () => {
    for (const max of [5, 7, 10, 12, 20]) for (let n = 0; n <= max; n += 0.5) {
      const pct = notaAPct(n, max);
      expect(pctANota(pct, max)).toBeCloseTo(n, 1);
      expect((n / max) * 100).toBeGreaterThanOrEqual(pct - 1e-9);
    }
  });

  it('7: con lo justo en el máximo no dice que no se llega', () => {
    const filas = [{ item: item({ peso: 0.1 }), valor: 0, fijo: false }, { item: item({ id: 'j', peso: 0.2 }), valor: 0, fijo: false }];
    expect(completarLoJusto(0.1 + 0.2 + 1e-12, 0, filas).estado).toBe('ok');
    expect(completarLoJusto(0.4, 0, filas).estado).toBe('noSeLlega');
    expect(completarLoJusto(60, 60, filas).estado).toBe('yaLlega');
  });

  it('10: una nota que no llega no se muestra como si llegara', () => {
    expect(textoNotaFinal(59.96, 'porcentaje', 12, [60])).toBe('59,96%');
    expect(textoNotaFinal(59.96, 'numero', 12, [60])).toBe('7,19/12');
    expect(textoNotaFinal(60, 'numero', 12, [60])).toBe('7,2/12');
    expect(textoNotaFinal(75, 'porcentaje', 12, [60])).toBe('75,0%');
  });

  it('29: nunca pide más que el máximo', () => {
    expect(enEscala(1, item({ notaMaxima: 7.25 }))).toBe('7,25 / 7,25');
    expect(enEscala(0.5, item({ notaMaxima: 12 }))).toBe('6 / 12');
  });
});

describe('horario, asistencia y períodos', () => {
  it('12: sin faltas no está en rojo, salvo que no se pueda faltar', () => {
    expect(estadoAsistencia(0, 1).color).not.toBe('rojo');
    expect(estadoAsistencia(1, 1).color).toBe('rojo');
    expect(estadoAsistencia(1, 2).color).toBe('rojo');
  });

  it('16: el 29/02 pasa al 28 en los años que no lo tienen', () => {
    const p = { inicio: '29-02', fin: '29-02' };
    expect(inicioAIso(p.inicio, true, 2027)).toBe('2027-02-28');
    expect(inicioAIso(p.inicio, true, 2028)).toBe('2028-02-29');
    expect(finVigente(p, true, '2027-02-10')).toBe('2027-02-28');
    const cfg = { ...CFG, examenRepetirCiclo: true, periodosExamen: [p] };
    expect(periodosTerminadosPendientes(cfg, '2027-03-01')).toEqual(['2027-02-28']);
    expect(periodosTerminadosPendientes({ ...cfg, fechasEjecutadas: ['2027-02-29'] }, '2027-03-01')).toEqual([]);
  });

  it('22: mover una materia, o borrarla y deshacer, no le cambia el color a ninguna', () => {
    const antes = mats({ nombre: 'A' }, { nombre: 'B' }, { nombre: 'C', semestre: 2 });
    const colores = (ms: Materia[]) => Object.fromEntries(ms.map(m => [m.nombre, colorDeMateria(m, CFG, 'teorica').fondo]));
    const movida = renumerarMaterias(antes, { ...antes[0], semestre: 3 });
    expect(movida.map(m => m.nombre)).toEqual(['B', 'C', 'A']);
    expect(colores(movida)).toEqual(colores(antes));
    const vuelta = renumerarMaterias(movida, { ...movida[2], semestre: 1 });
    expect(colores(vuelta)).toEqual(colores(antes));
    const b = antes[1];
    expect(colores(restaurarMateria(antes.filter(m => m !== b), antes, b))).toEqual(colores(antes));
  });

  it('28: una evaluación sin nombre dice "Evaluación" en el calendario', () => {
    expect(nombreEvaluacion('')).toBe('Evaluación');
    expect(nombreEvaluacion('Prácticos', ' ')).toBe('Prácticos');
    const [m] = mats({ nombre: 'Álgebra' });
    m.evaluaciones = [{ id: 'e', tipo: 'simple', nombre: '', pesoEnMateria: 50, tipoNota: 'numero', nota: null, notaMaxima: 12, fecha: '2027-03-01' }];
    const ics = generarICS([m], { incluirEvaluaciones: true, nombresTipo: nombresTipoDe(CFG) });
    expect(ics).toContain('SUMMARY:Evaluación · Álgebra');
  });
});

describe('búsqueda, créditos y ajustes', () => {
  it('24: las palabras pueden ir en cualquier orden', () => {
    const [m] = mats({ nombre: 'Cálculo Diferencial e Integral' });
    expect(coincideMateria(m, 'integral calculo')).toBe(true);
    expect(coincideMateria(m, 'integral algebra')).toBe(false);
    expect(partirCoincidencia(m.nombre, 'integral cal').filter(p => p.coincide).map(p => p.texto)).toEqual(['Integral']);
    const t = buscarAjustes('nota máxima')[0];
    expect(buscarAjustes('máxima nota')).toContainEqual(t);
  });

  it('25: los créditos con decimales suman sin ruido', () => {
    const ms = mats(...['A', 'B', 'C'].map(nombre => ({ nombre, creditos_da: 7.1 })));
    expect(resumenSemestre(ms, CFG).creditosTotal).toBe(21.3);
    expect(agruparPorTipo(ms)[0].creditos).toBe(21.3);
  });

  it('26: hay un semestre máximo', () => {
    const validar = (semestre: number) => () => validarItemsMateriaJson([{ nombre: 'A', semestre }]);
    expect(validar(MAX_SEMESTRE)).not.toThrow();
    expect(validar(999999)).toThrow('semestre');
  });

  it('27: el ícono de un estado es corto y no parte emojis', () => {
    expect(recortarIcono('esto es una frase')).toBe('est');
    for (const e of ['✅', '👨‍👩‍👧', '1️⃣', '🇺🇾']) expect(recortarIcono(e)).toBe(e);
  });
});
