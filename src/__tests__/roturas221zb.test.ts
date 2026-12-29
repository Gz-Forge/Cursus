/** Ronda 28 de test-vul (2.2.1). */
import { readFileSync } from 'fs';
import { join } from 'path';
import { CONFIG_DEFAULT } from '../utils/configInicial';
import { calcularTramosBarra } from '../utils/calculos';
import { ayudaNotaExamen } from '../utils/ayudas';
import { estadoDePorcentaje, estadosObjetivo } from '../utils/cuantoNecesito';
import { sinExamen } from '../utils/plazoExamen';
import { alCrearMateria } from '../utils/materiaCreada';
import { rangoEvaluacion } from '../utils/horarioLayout';
import { abrevTipo } from '../utils/tiposBloque';
import { textoDescuento } from '../utils/periodosExamen';
import { datosImagenHorario } from '../utils/imagenHorario';
import { Config, Materia } from '../types';

const C: Config = { ...CONFIG_DEFAULT, usarEstadoAprobado: true, notaMaxima: 12, umbralExoneracion: 85, umbralAprobacion: 60, umbralPorExamen: 45, plazoExamenAnios: 3 };
const VENCIDA = { oportunidadesExamen: 3, fechaInicioPlazo: '2020-01-01' };
const SIN = { oportunidadesExamen: 0 };
const fuente = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8');
const materia = (x: Partial<Materia>): Materia => ({
  id: 'm', numero: 1, nombre: 'Cálculo', semestre: 1, creditosQueDA: 5, creditosNecesarios: 0, previasNecesarias: [], esPreviaDe: [],
  cursando: false, usarNotaManual: false, notaManual: null, tipoNotaManual: 'numero', evaluaciones: [], oportunidadesExamen: 3, bloques: [], ...x,
} as Materia);

test('sin poder dar examen, la barra solo tiene recursar y exonerada', () => {
  for (const m of [VENCIDA, SIN]) {
    expect(calcularTramosBarra(m, C)).toEqual([{ estado: 'recursar', desde: 0, hasta: 85 }, { estado: 'exonerado', desde: 85, hasta: 100 }]);
  }
  expect(calcularTramosBarra({ oportunidadesExamen: 3 }, C)).toHaveLength(4);
  // El plazo puede valer solo para las reprobadas.
  expect(calcularTramosBarra(VENCIDA, { ...C, plazoExamenAplica: 'reprobadas' }).map(t => t.estado)).toEqual(['recursar', 'aprobado', 'exonerado']);
});

test('la ayuda de la nota no ofrece un examen que ya no se puede dar', () => {
  expect(ayudaNotaExamen(false, C, SIN)).toBe('Con nota de cursada, exonerás desde 85% (10,2 / 12). Por debajo, recursás: no te quedan oportunidades de examen.');
  expect(ayudaNotaExamen(false, C, VENCIDA)).toContain('venció el plazo para dar examen');
  expect(ayudaNotaExamen(true, C, SIN)).not.toContain('repetís');
  expect(ayudaNotaExamen(false, { ...C, plazoExamenAplica: 'reprobadas' }, VENCIDA)).toContain('das examen desde 60%');
  expect(ayudaNotaExamen(false, C, { oportunidadesExamen: 3 })).toContain('das examen desde 45%');
});

test('"Cuánto necesitás" y el simulador usan el mismo estado que la materia', () => {
  const u = { ...C, sinExamen: (['aprobado', 'reprobado'] as const).filter(e => sinExamen(e, SIN, C)) };
  expect(estadosObjetivo(u)).toEqual(['exonerado']);
  expect([90, 70, 50, 20].map(p => estadoDePorcentaje(p, u))).toEqual(['exonerado', 'recursar', 'recursar', 'recursar']);
  expect(fuente('screens/FormularioMateria.tsx')).toMatch(/<CuantoNecesitas [^>]*\{\.\.\.paraExamen\}/);
  expect(fuente('components/CuantoNecesitas.tsx')).toMatch(/estadoA11y\(\{ selected: on \}\)/);
});

test('una materia recién creada queda a la vista, o se avisa por qué no', () => {
  const r = alCrearMateria(materia({ semestre: 2 }), { ...C, semestreExpandidoMap: { '1': false, '2': false } });
  expect(r).toEqual({ cambios: { semestreExpandidoMap: { '1': false, '2': true } }, oculta: null });
  expect(alCrearMateria(materia({}), { ...C, carreraFiltroEstadosOcultos: ['por_cursar'] }).oculta).toBe('por_cursar');
  expect(alCrearMateria(materia({ cursando: true }), { ...C, carreraFiltroEstadosOcultos: ['por_cursar'] })).toEqual({ cambios: null, oculta: null });
  expect(fuente('screens/HorarioScreen.tsx')).toContain("showAviso('Se guardó, pero no se ve', oculta)");
});

test('una entrega de las 23:59 entra en la grilla', () => {
  expect(rangoEvaluacion(1439)).toEqual({ inicio: 1410, fin: 1440, corrida: true });
  expect(rangoEvaluacion(1410)).toEqual({ inicio: 1410, fin: 1440, corrida: false });
  expect(rangoEvaluacion(600)).toEqual({ inicio: 600, fin: 660, corrida: false });
  expect(rangoEvaluacion(1425, 1440)).toEqual({ inicio: 1425, fin: 1440, corrida: false });
});

test('en la imagen del horario, la entrega de las 23:59 lleva su nombre y su hora', () => {
  const m = materia({ cursando: true, evaluaciones: [{ id: 'e', tipo: 'simple', nombre: 'Entrega', pesoEnMateria: 100, tipoNota: 'numero', nota: null, notaMaxima: 10, fecha: '2026-12-31', hora: 1439 }] });
  const d = datosImagenHorario([m], { ...C, horarioMostrarEvaluaciones: true }, ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'])!;
  const b = d.bloques[0];
  const ultima = d.horas[d.horas.length - 1];
  expect(ultima.hora).toBe('24:00');
  expect(b.y + b.alto).toBeLessThanOrEqual(ultima.y);
  expect(JSON.stringify(b.textos)).toContain('Entrega');
  expect(JSON.stringify(b.textos)).toContain('23:59');
});

test('una abreviatura de espacios usa la de siempre', () => {
  expect(abrevTipo({ ...C, abrevPractica: '   ' }, 'practica')).toBe('P');
  expect(abrevTipo({ ...C, abrevTeorica: 'Te' }, 'teorica')).toBe('Te');
});

test('volver a tocar "%" no cambia el tope', () => {
  expect(fuente('components/OpcionalEditor.tsx')).toMatch(/elegirPorcentaje = \(\) => \{\s*if \(esPorcentaje\) return;/);
});

test('el aviso de descuento concuerda con la cantidad', () => {
  const x = (n: number) => [materia({ nombre: 'A', oportunidadesExamen: n })];
  expect(textoDescuento(x(3), x(1))).toBe('Se descontaron 2 oportunidades de examen a: A.');
  expect(textoDescuento(x(3), x(2))).toBe('Se descontó 1 oportunidad de examen a: A.');
});
