import fs from 'fs';
import path from 'path';
import { asignadoGrupo, pesosIndividuales } from '../utils/calculos';
import { bloqueSinGuardar, resolverTipoNuevo } from '../utils/formulario';
import { previasCruzadas } from '../utils/previas';
import { resumenEvaluaciones, textoIlegibles } from '../utils/importExport';
import type { GrupoEvaluacion } from '../types';

const leer = (f: string) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const PANTALLAS = ['screens/EditMateriaScreen.tsx', 'screens/CrearMateriaScreen.tsx'];
const grupo = (total: number, pesos: (number | undefined)[]): GrupoEvaluacion => ({
  id: 'g', tipo: 'grupo', nombre: 'G', pesoEnMateria: total, reparto: 'equitativo',
  subEvaluaciones: pesos.map((peso, i) => ({ id: `s${i}`, nombre: '', tipoNota: 'numero', nota: null, notaMaxima: 12, ...(peso === undefined ? {} : { peso }) })),
});

describe('Ronda 23', () => {
  it('R23-1: el campo numérico se puede dejar vacío mientras se escribe', () => {
    expect(leer('components/CampoNumerico.tsx')).toMatch(/escrito === '' \|\|/);
  });

  it('R23-2 y R23-6: sabe si una clase tiene cambios sin guardar', () => {
    const nueva = { fecha: '', horaInicio: 480, horaFin: 600, tipo: 'teorica' as const, salon: '', descripcion: '' };
    const original = { fecha: '2026-12-25', horaInicio: 540, horaFin: 660, tipo: 'teorica' as const };
    expect(bloqueSinGuardar(nueva)).toBe(false);
    expect(bloqueSinGuardar({ ...nueva, descripcion: 'x' })).toBe(true);
    expect(bloqueSinGuardar({ ...original, salon: '', descripcion: ' ' }, original)).toBe(false);
    expect(bloqueSinGuardar({ ...original, horaFin: 690 }, original)).toBe(true);
    PANTALLAS.forEach(p => expect(leer(p)).toContain('descartandoClase('));
  });

  it('R23-3: pasar a individual nunca se pasa del % del grupo', () => {
    for (const total of [0, 5, 10, 33.33, 100]) {
      for (const pesos of [[3.3333, 3.3333, 3.3333, undefined], [undefined, undefined, undefined], [8, undefined, undefined], [50, 60], []]) {
        const g = grupo(total, pesos);
        const r = { ...g, reparto: 'individual' as const, subEvaluaciones: pesosIndividuales(g) };
        expect(asignadoGrupo(r).excede).toBe(false);
        expect(r.subEvaluaciones.every(s => typeof s.peso === 'number')).toBe(true);
      }
    }
    expect(pesosIndividuales(grupo(10, [8, undefined, undefined])).map(s => s.peso)).toEqual([8, 1, 1]);
    expect(pesosIndividuales(grupo(20, [undefined, undefined])).map(s => s.peso)).toEqual([10, 10]);
  });

  it('R23-4 y R23-5: pregunta al cerrar la pestaña y Cancelar no deja el salón', () => {
    PANTALLAS.forEach(p => {
      expect(leer(p)).toContain("addEventListener('beforeunload'");
      expect(leer(p)).not.toMatch(/\{ \.\.\.b, salon: v \} : b/);
    });
  });

  it('R23-7, R23-8 y R23-14: avisos y botones al sumar clases', () => {
    PANTALLAS.forEach(p => {
      expect(leer(p)).toContain('avisarOcultas([bloqueActualizado])');
      expect(leer(p).match(/disabled=\{filasParseadas\.every\(f => f\.error\)\}/g)).toHaveLength(2);
      expect(leer(p)).toContain('No hay horarios para leer');
    });
  });

  it('R23-9: dice cuántas evaluaciones no entendió', () => {
    expect(textoIlegibles(0)).toBe('');
    expect(textoIlegibles(1)).toContain('1 evaluación no se entendió');
    expect(resumenEvaluaciones({ procesadas: 1, repetidas: 0 }, 1, [], 2)).toContain('2 evaluaciones no se entendieron');
    expect(resumenEvaluaciones({ procesadas: 1, repetidas: 0 }, 1, [])).toBe('1 de 1 materias procesadas.');
  });

  it('R23-10: detecta previas que se piden entre sí', () => {
    const m = (numero: number, previasNecesarias: number[], previasSimultaneas: number[] = []) => ({ numero, previasNecesarias, previasSimultaneas });
    expect(previasCruzadas([m(1, [2]), m(2, [1])], 1, [2])).toEqual([2]);
    expect(previasCruzadas([m(1, [2]), m(2, [3]), m(3, [1])], 1, [2])).toEqual([2]);
    expect(previasCruzadas([m(1, [2]), m(2, [3]), m(3, [])], 1, [2])).toEqual([]);
    expect(previasCruzadas([m(1, [2]), m(2, [3]), m(3, [2])], 1, [2])).toEqual([]);
    expect(previasCruzadas([m(1, [2], [2]), m(2, [1])], 1, [2], [2])).toEqual([]);
    expect(previasCruzadas([m(1, [2]), m(2, [1], [1])], 1, [2])).toEqual([]);
  });

  it('R23-11, R23-12, R23-13 y R23-15', () => {
    expect(leer('components/EvaluacionItem.tsx')).not.toMatch(/\$\{evaluacion\.pesoEnMateria\}/);
    const edit = leer('screens/EditMateriaScreen.tsx');
    expect(edit).toContain("fechaStr: fechaFaltaManual ? f.fechaStr : ''");
    expect(edit).toContain('b.fecha <= fechaIsoLocal(new Date())');
    expect(resolverTipoNuevo(' informatica ', ['Básica', 'Informática'])).toEqual({ tipo: 'Informática', esNuevo: false });
    PANTALLAS.forEach(p => expect(leer(p)).toContain('usados={tiposFaltantesDeMaterias('));
  });
});
