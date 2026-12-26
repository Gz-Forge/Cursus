import {
  aplicarConfigJson, configAJson, generarPromptCombinado, importarCarreraJson, previsualizarImportacion, ModuloIA,
} from '../utils/importExport';
import { coloresDesdeJson, traeColores } from '../utils/coloresImport';
import { leerJson } from '../utils/json';
import { CONFIG_DEFAULT } from '../store/useStore';
import type { Materia } from '../types';

const mat = (numero: number, nombre: string, x: Partial<Materia> = {}): Materia => ({
  id: `m${numero}`, numero, nombre, semestre: 1, creditosQueDA: 0, creditosNecesarios: 0, previasNecesarias: [], esPreviaDe: [],
  cursando: false, usarNotaManual: false, notaManual: null, tipoNotaManual: 'numero', evaluaciones: [], oportunidadesExamen: 3,
  bloques: [], ...x,
} as Materia);
const parcial = (id: string, nombre: string, nota: number | null = null, x = {}) =>
  ({ id, tipo: 'simple' as const, nombre, pesoEnMateria: 50, tipoNota: 'numero' as const, nota, notaMaxima: 12, ...x });
const clase = { fecha: '2026-12-23', horaInicio: 480, horaFin: 600, tipo: 'teorica' as const };
const prompt = (mods: ModuloIA[], materias: Materia[], modo?: 'crear' | 'revisar') =>
  generarPromptCombinado(new Set(mods), CONFIG_DEFAULT, materias, modo);

describe('R21-1: clases y evaluaciones de materias que ya están', () => {
  const actuales = [mat(1, 'Algebra', { evaluaciones: [parcial('ev1', 'Parcial', 9)] }), mat(2, 'Fisica', { bloques: [{ id: 'b', ...clase }] })];
  const archivo = [
    { nombre: 'Algebra', semestre: 1, bloques: [clase], evaluaciones: [parcial('ev1', 'Parcial'), parcial('ev2', 'Final')] },
    { nombre: 'Física', semestre: 1, bloques: [clase, { ...clase, fecha: '2026-12-30' }], evaluaciones: [parcial('ev1', 'Parcial')] },
  ];
  it('Actualizar suma lo que falta y no toca lo que hay', () => {
    const { materias } = importarCarreraJson(actuales, archivo, 'actualizar', 3);
    expect(materias[0].evaluaciones.map(e => [e.nombre, (e as any).nota])).toEqual([['Parcial', 9], ['Final', null]]);
    expect(materias[0].bloques).toHaveLength(1);
    expect(materias[1].bloques).toHaveLength(2);
    const ids = materias.flatMap(m => [...m.evaluaciones.map(e => e.id), ...m.bloques!.map(b => b.id)]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(previsualizarImportacion(actuales, archivo, 'actualizar', 3)).toMatchObject({ cambian: ['Algebra', 'Fisica'], sinCambios: 0 });
    // Otra vez el mismo archivo: nada nuevo.
    expect(previsualizarImportacion(materias, archivo, 'actualizar', 3)).toMatchObject({ cambian: [], sinCambios: 2 });
  });
  it('Solo nuevas no las suma y lo dice', () => {
    const r = importarCarreraJson(actuales, archivo, 'solo_nuevas', 3);
    expect(r.materias).toBe(actuales);
    expect(r.avisos.join()).toMatch(/"Algebra" y "Fisica" ya están.*Actualizar/);
    expect(importarCarreraJson(actuales, [{ nombre: 'Algebra', semestre: 1 }], 'solo_nuevas', 3).avisos).toEqual([]);
  });
});

describe('R21: colores de un archivo', () => {
  const c = { teorica: { fondo: '#111111', texto: '#eeeeee' } };
  it('no guarda los de materias que no están y los cuenta', () => {
    const r = coloresDesdeJson({ coloresHorario: { m1: c, nadie: c } }, CONFIG_DEFAULT, [mat(1, 'A')]);
    expect(Object.keys(r.colores.coloresHorario!)).toEqual(['m1']);
    expect(r.ajenos).toBe(1);
    expect(coloresDesdeJson({ coloresHorario: { nadie: c } }, CONFIG_DEFAULT, [])).toEqual({ colores: {}, ajenos: 1 });
  });
  it('reconoce los formatos', () => {
    expect(traeColores({ coloresHorario: {} })).toBe(true);
    expect([traeColores(null), traeColores([]), traeColores({ config: {} })]).toEqual([false, false, false]);
  });
});

describe('R21: textos para la IA', () => {
  const m = mat(1, 'A', {
    colorBase: 3, bloques: [{ id: 'b', ...clase }],
    evaluaciones: [parcial('e1', 'P', null, { fecha: '2026-12-25' }), { id: 'g', tipo: 'grupo', nombre: 'G', pesoEnMateria: 50, subEvaluaciones: [] } as any],
  });
  it('los colores son los de Horarios y el formato es el que se importa', () => {
    const t = prompt(['colores'], [m]);
    expect(t).toContain('"cursus_todo_en_uno": 1');
    expect(t.match(/"fondo": "#[0-9A-F]{6}"/g)).toEqual(['"fondo": "#FF9800"', '"fondo": "#FF9800"', '"fondo": "#9C27B0"', '"fondo": "#FF9800"']);
  });
  it('sin nada para colorear no hay texto', () => {
    expect(prompt(['colores'], [])).toBe('');
    expect(prompt(['colores', 'carrera'], [])).toBe(prompt(['carrera'], []));
    expect(prompt(['colores', 'config', 'carrera'], [])).not.toContain('colores del horario');
  });
  it('revisar vale con varios módulos, si uno es la carrera', () => {
    expect(prompt(['carrera', 'horarios'], [], 'revisar')).toContain('Ya tengo un JSON con mi plan de carrera');
    expect(prompt(['carrera', 'horarios'], [])).not.toContain('Ya tengo un JSON');
    expect(prompt(['config', 'horarios'], [], 'revisar')).not.toContain('Ya tengo un JSON');
  });
});

describe('R21: archivo de configuración', () => {
  const aplicar = (d: object) => {
    let update: any = {};
    const r = aplicarConfigJson({ cursus_config: 1, ...d }, u => { update = u; }, CONFIG_DEFAULT);
    return { ...r, update };
  };
  it('períodos DD-MM sin aclarar que se repiten', () => {
    const p = [{ inicio: '15-07', fin: '31-07' }];
    expect(aplicar({ periodosExamen: p }).update).toMatchObject({ periodosExamen: p, examenRepetirCiclo: true });
    expect(aplicar({ periodosExamen: p, examenRepetirCiclo: false }).ignorados).toHaveLength(1);
    expect(aplicar({ periodosExamen: [...p, { inicio: '2026-07-01', fin: '2026-07-02' }] }).ignorados).toHaveLength(1);
    expect(aplicar({ periodosExamen: [{ inicio: '2026-07-01', fin: '2026-07-02' }] }).update.examenRepetirCiclo).toBe(false);
  });
  it('informa los campos que no reconoce, y ninguno de los que exporta', () => {
    expect(aplicar({ notaMaxim: 10, umbralExoneracion: 90 }).ignorados.map(x => x.campo)).toEqual(['notaMaxim']);
    expect(aplicar(configAJson(CONFIG_DEFAULT)).ignorados).toEqual([]);
  });
});

describe('R21-10: JSON con comentarios o comas de más', () => {
  it.each([
    ['{"a":1, // uno\n}', { a: 1 }],
    ['[1,2,/* x */]', [1, 2]],
    ['{"u":"http://x.y/*z*/","v":"a,]",}', { u: 'http://x.y/*z*/', v: 'a,]' }],
    ['{"q":"di\\"jo // no",\n"b":[1,],}', { q: 'di"jo // no', b: [1] }],
    ['Acá va:\n```json\n{"a":1, // uno\n}\n```\nListo', { a: 1 }],
  ])('%s', (texto, esperado) => expect(leerJson(texto)).toEqual(esperado));
  it.each(['{"a":}', 'hola', '{a:1}', ''])('sigue rechazando %s', t => expect(() => leerJson(t)).toThrow());
});
