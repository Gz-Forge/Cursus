jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
import { avisoRepetidas, bloquesDeFilas, parsearCSV, parsearJSONMateria, parsearJSONMultiMateria, sumarBloques } from '../utils/horarioImportExport';
import { leerExportacionCompleta } from '../utils/importCompleto';
import { faltantesGrupos, tituloFaltantes } from '../utils/formulario';
import { barrasNotasObtenidas, fraccionNota, pasoDeNotas } from '../utils/metricas';
import { ejemploRedondeo } from '../utils/ayudas';
import { paraArchivo } from '../utils/texto';
import { leerCarreraJson, validarItemsMateriaJson } from '../utils/importExport';
import { semestresPorDelante } from '../utils/calculos';
import { CONFIG_DEFAULT } from '../store/useStore';
import type { Materia } from '../types';

const materia = (x: Partial<Materia> = {}): Materia => ({
  id: 'a', numero: 1, nombre: 'Álgebra', semestre: 1, creditosQueDA: 6, creditosNecesarios: 0, previasNecesarias: [], esPreviaDe: [],
  cursando: true, usarNotaManual: false, notaManual: null, tipoNotaManual: 'porcentaje', evaluaciones: [], oportunidadesExamen: 3, bloques: [], faltas: [], ...x,
} as Materia);
const B = { id: 'x', fecha: '2026-03-10', horaInicio: 480, horaFin: 600, tipo: 'teorica' as const };

describe('pendientes de las rondas 3 y 5', () => {
  it('CSV: entra la clase hasta las 24:00 y el salón', () => {
    expect(parsearCSV('10/03/2026,22:00,24:00,Teorica,Aula 3')[0]).toMatchObject({ horaFin: 1440, salon: 'Aula 3' });
    expect(parsearCSV('10/03/2026 08:00-10:00 teorica Aula 3')[0]).toMatchObject({ tipo: 'teorica', salon: 'Aula 3' });
    const [b] = bloquesDeFilas(parsearCSV('10/03/2026;08:00;10:00;;Lab 2'));
    expect(b).toMatchObject({ tipo: 'otro', salon: 'Lab 2' });
    expect('salon' in parsearCSV('10/03/2026,08:00,10:00,Teorica')[0]).toBe(false);
  });
  it('reimportar con el salón corregido lo actualiza y conserva el id', () => {
    const m = materia({ bloques: [{ ...B, salon: 'Aula 1' }] });
    const r = sumarBloques(m, [{ ...B, id: 'z', salon: 'Aula 9' }]);
    expect(r.bloques).toEqual([{ ...B, salon: 'Aula 9' }]);
    expect(avisoRepetidas(m, r, 1)).toMatch(/se actualizó/);
    // Sin salón en el archivo no se borra el que había.
    expect(sumarBloques(m, [{ ...B }])).toBe(m);
    expect(avisoRepetidas(m, m, 1)).toMatch(/no se agregó/);
    expect(avisoRepetidas(materia(), sumarBloques(materia(), [B]), 1)).toBeNull();
  });
  it('archivo de varias materias en una sola: explica qué hacer', () => {
    const dos = JSON.stringify({ materias: [{ nombre: 'A', bloques: [B] }, { nombre: 'B', bloques: [] }] });
    expect(() => parsearJSONMateria(dos)).toThrow(/2 materias.*Horarios/);
    expect(parsearJSONMateria(JSON.stringify({ materias: [{ nombre: 'A', bloques: [B] }] }))).toHaveLength(1);
    expect(() => parsearJSONMateria('{"bloques":{"a":1}}')).toThrow(/lista de clases/);
    expect(() => parsearJSONMultiMateria('{"materias":[{"nombre":"A","bloques":"x"}]}')).toThrow(/tiene que ser una lista/);
    expect(parsearJSONMateria('{"bloques":[]}')).toEqual([]);
  });
  it('un perfil con solo configuración se puede reimportar', () => {
    const r = leerExportacionCompleta({ version: 2, tipo: 'completo', perfiles: [{ nombre: 'P', materias: [], config: { notaMaxima: 10 } }] }, 3);
    expect(r).toHaveLength(1);
    expect(r[0].config?.notaMaxima).toBe(10);
  });
  it('grupo sin nombre', () => {
    const g: any = { id: 'g', tipo: 'grupo', nombre: ' ', pesoEnMateria: 10, reparto: 'individual', subEvaluaciones: [
      { id: '1', nombre: 'a', peso: 20, nota: null, notaMaxima: 10, tipoNota: 'numero' }] };
    expect(tituloFaltantes(faltantesGrupos([g]))).toBe('Revisá el % del grupo sin nombre');
  });
  it('nota máxima 1,5: ninguna barra pasa del máximo', () => {
    const b = barrasNotasObtenidas([{ valor: 1.4, item: 1 }, { valor: 0.9, item: 2 }], { modo: 'exacta', eje: 'completo', notaMaxima: 1.5 });
    expect(b.map(x => x.label)).toEqual(['0', '0,5', '1', '1,5']);
    expect(b.map(x => x.cantidad)).toEqual([0, 0, 1, 1]);
    const r = barrasNotasObtenidas([{ valor: 1.5, item: 1 }], { modo: 'rangos', eje: 'con_datos', notaMaxima: 1.5 });
    expect(r.map(x => x.label)).toEqual(['1-1,5']);
    expect(fraccionNota(1.5, 'exacta', 4, pasoDeNotas(1.5))).toBeCloseTo(3.5 / 4);
    expect(barrasNotasObtenidas([{ valor: 11.6, item: 1 }], { modo: 'exacta', eje: 'con_datos', notaMaxima: 12 })[0].label).toBe('12');
    expect(ejemploRedondeo(undefined, [], 1.5)).toBe('Ej.: nota 1,34 → 1,5');
  });
  it('nombre de archivo sin signos prohibidos', () => {
    expect(paraArchivo('Física I/II: "Óptica"')).toBe('Física_I-II-_-Óptica-');
    expect(paraArchivo('  ')).toBe('materia');
  });
  it('nombre de materia de hasta 100 letras', () => {
    expect(() => validarItemsMateriaJson([{ nombre: 'x'.repeat(101), semestre: 1 } as any])).toThrow(/hasta 100 letras/);
    expect(() => validarItemsMateriaJson([{ nombre: 'x'.repeat(100), semestre: 1 } as any])).not.toThrow();
    expect(leerCarreraJson([{ nombre: 'A', semestre: 1 }])).not.toBeNull();
  });
  it('cuello de botella: mira 6 semestres como mucho', () => {
    const ms = Array.from({ length: 12 }, (_, i) => materia({ id: String(i), numero: i + 1, semestre: i + 1, cursando: i === 0 }));
    expect(semestresPorDelante(ms, { ...CONFIG_DEFAULT, cuelloBotellaSemestresAdelante: 50 })).toEqual([2, 3, 4, 5, 6, 7]);
  });
});
