import { readFileSync } from 'fs';
import { aporteOpcionales, puntosObtenidos } from '../utils/calculos';
import { Evaluacion } from '../types';

const umbrales = { umbralExoneracion: 85, umbralAprobacion: 60, umbralPorExamen: 45, usarEstadoAprobado: true };
const obligatoria = { id: 'a', tipo: 'simple', nombre: 'Parcial', pesoEnMateria: 50, tipoNota: 'numero', nota: 8, notaMaxima: 10 } as Evaluacion;
const grupo = (notas: (number | null)[]) => ({
  id: 'g', tipo: 'grupo', nombre: 'Controles', pesoEnMateria: 20, opcional: true,
  subEvaluaciones: notas.map((nota, i) => ({ id: 's' + i, nombre: `C${i}`, tipoNota: 'numero', nota, notaMaxima: 10 })),
} as Evaluacion);

it('lo que se pinta como opcional es la diferencia con la nota sin opcionales, tengan las pruebas que tengan', () => {
  for (const notas of [[10], [10, 10], [10, 10, 10, 10]]) {
    const evs = [obligatoria, grupo(notas)];
    expect(aporteOpcionales(evs, umbrales).base).toBeCloseTo(40);
    expect(puntosObtenidos(evs, umbrales)).toBeCloseTo(60);
  }
  // sin nota no suman, y no se pinta nada
  expect(puntosObtenidos([obligatoria, grupo([null, null])], umbrales)).toBeCloseTo(40);
});

it('la barra no vuelve a dibujar rayas', () => {
  const codigo = readFileSync('src/components/BarraProgresoNotas.tsx', 'utf8');
  expect(codigo).not.toMatch(/repeating-linear-gradient|Array\.from/);
  expect(codigo).toContain('Opcionales: +');
});
