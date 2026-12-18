import { salidaDeCrear } from '../utils/formulario';
import type { Materia } from '../types';

const materia = (o: Partial<Materia> = {}) => ({
  id: 'x', numero: 0, nombre: '', semestre: 1, creditosQueDA: 0, creditosNecesarios: 0,
  previasNecesarias: [], esPreviaDe: [], cursando: false, usarNotaManual: false, notaManual: null,
  tipoNotaManual: 'porcentaje', evaluaciones: [], bloques: [], faltas: [], ...o,
} as unknown as Materia);

describe('salir de Crear materia sin guardar', () => {
  it('sin nada cargado sale sin preguntar', () => {
    expect(salidaDeCrear(materia(), ['Nombre'])).toBe('salir');
    expect(salidaDeCrear(materia({ nombre: '   ' }), ['Nombre'])).toBe('salir');
  });
  it('con algo cargado y sin nombre avisa lo que falta', () => {
    expect(salidaDeCrear(materia({ previasNecesarias: [1] }), ['Nombre'])).toBe('faltan');
  });
  it('completa y sin guardar pregunta', () => {
    expect(salidaDeCrear(materia({ nombre: 'Física' }), [])).toBe('preguntar');
  });
  it('con un grupo que se pasa de su % no ofrece guardar', () => {
    expect(salidaDeCrear(materia({ nombre: 'Física' }), ['% del grupo "Prácticos"'])).toBe('faltan');
  });
});
