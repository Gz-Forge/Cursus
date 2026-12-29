import { Evaluacion } from '../types';
import {
  construirItems, resumirItems, analizarUmbral, analizarProxima, estadosObjetivo, umbralDe,
  enEscala, pasoDe, redondearArriba, completarLoJusto, totalSimulado, estadoDePorcentaje,
  FilaSimulada, UmbralesNecesito,
} from '../utils/cuantoNecesito';

const U: UmbralesNecesito = { umbralPorExamen: 45, umbralAprobacion: 60, umbralExoneracion: 75, usarEstadoAprobado: true };

const ejemplo = (nota2: number | null = null): Evaluacion[] => [
  { id: 'p1', tipo: 'simple', nombre: 'Parcial 1', pesoEnMateria: 30, tipoNota: 'numero', nota: 9, notaMaxima: 12 },
  { id: 'pr', tipo: 'simple', nombre: 'Práctico', pesoEnMateria: 10, tipoNota: 'porcentaje', nota: 85, notaMaxima: 100 },
  { id: 'p2', tipo: 'simple', nombre: 'Parcial 2', pesoEnMateria: 30, tipoNota: 'numero', nota: nota2, notaMaxima: 50, fecha: '2026-12-10' },
  { id: 'ef', tipo: 'simple', nombre: 'Examen final', pesoEnMateria: 30, tipoNota: 'numero', nota: null, notaMaxima: 12, fecha: '2026-12-22' },
];

const analizar = (evs: Evaluacion[], u = U) => {
  const { items, hayOpcionales } = construirItems(evs);
  return { ...resumirItems(items), items, hayOpcionales };
};

describe('cuantoNecesito: ejemplo del diseño', () => {
  const r = analizar(ejemplo());

  it('obtenido y pendientes', () => {
    expect(r.obtenido).toBeCloseTo(31, 6);
    expect(r.pendientes.map(p => p.nombre)).toEqual(['Parcial 2', 'Examen final']);
    expect(r.pesoPendiente).toBe(60);
  });

  it('exonerar, aprobar y examen', () => {
    const exo = analizarUmbral(r.obtenido, r.pesoPendiente, 75);
    expect(exo.tipo).toBe('posible');
    expect(exo.necesario).toBeCloseTo(0.7333, 4);
    expect(exo.dificultad).toBe('accesible');
    expect(enEscala(exo.necesario, r.pendientes[0])).toBe('36,7 / 50');
    expect(enEscala(exo.necesario, r.pendientes[1])).toBe('8,8 / 12');
    expect(analizarUmbral(r.obtenido, r.pesoPendiente, 60).necesario).toBeCloseTo(0.4833, 4);
    expect(analizarUmbral(r.obtenido, r.pesoPendiente, 45).necesario).toBeCloseTo(0.2333, 4);
  });

  it('próxima y mínimo', () => {
    const p = analizarProxima(r.pendientes, r.obtenido, 75, '2026-01-01')!;
    expect(p.proxima.nombre).toBe('Parcial 2');
    expect(p.resto.map(x => x.nombre)).toEqual(['Examen final']);
    expect(p.minimo).toBeCloseTo(0.4667, 4);
    expect(p.hayMinimo).toBe(true);
    expect(enEscala(p.minimo, p.proxima)).toBe('23,4 / 50');
  });

  it('con Parcial 2 = 40/50 la próxima es el Examen final', () => {
    const r2 = analizar(ejemplo(40));
    const p = analizarProxima(r2.pendientes, r2.obtenido, 75, '2026-01-01')!;
    expect(p.proxima.nombre).toBe('Examen final');
    expect(p.necesario).toBeCloseTo(0.6667, 4);
    expect(enEscala(p.necesario, p.proxima)).toBe('8 / 12');
    expect(p.hayMinimo).toBe(false);
  });

  it('simulador: Parcial 2 fijo en 30/50, completar lo justo para exonerar', () => {
    const filas: FilaSimulada[] = [
      { item: r.pendientes[0], valor: 30, fijo: true },
      { item: r.pendientes[1], valor: 6, fijo: false },
    ];
    const res = completarLoJusto(75, r.obtenido, filas);
    expect(res.estado).toBe('ok');
    expect(res.valores).toEqual([30, 10.5]);
    const total = totalSimulado(r.obtenido, filas.map((f, i) => ({ ...f, valor: res.valores[i] })));
    expect(total).toBeCloseTo(75.25, 6);
  });

  it('simulador: estados sinLibres, yaLlega y noSeLlega', () => {
    const fijas: FilaSimulada[] = r.pendientes.map(item => ({ item, valor: item.notaMaxima / 2, fijo: true }));
    expect(completarLoJusto(75, r.obtenido, fijas).estado).toBe('sinLibres');
    const yaLlega: FilaSimulada[] = [
      { item: r.pendientes[0], valor: 50, fijo: true },
      { item: r.pendientes[1], valor: 6, fijo: false },
    ];
    const y = completarLoJusto(60, r.obtenido, yaLlega);
    expect(y.estado).toBe('yaLlega');
    expect(y.valores[1]).toBe(0);
    const no: FilaSimulada[] = [
      { item: r.pendientes[0], valor: 0, fijo: true },
      { item: r.pendientes[1], valor: 6, fijo: false },
    ];
    const n = completarLoJusto(75, r.obtenido, no);
    expect(n.estado).toBe('noSeLlega');
    expect(n.maximo).toBeCloseTo(61, 6);
    expect(n.valores[1]).toBe(12);
  });
});

describe('cuantoNecesito: estados y clasificación', () => {
  it('sin estado aprobado se quita de los objetivos', () => {
    expect(estadosObjetivo(U)).toEqual(['exonerado', 'aprobado', 'reprobado']);
    expect(estadosObjetivo({ ...U, usarEstadoAprobado: false })).toEqual(['exonerado', 'reprobado']);
    expect(umbralDe('reprobado', U)).toBe(45);
  });

  it('estadoDePorcentaje respeta usarEstadoAprobado', () => {
    expect(estadoDePorcentaje(80, U)).toBe('exonerado');
    expect(estadoDePorcentaje(65, U)).toBe('aprobado');
    expect(estadoDePorcentaje(65, { ...U, usarEstadoAprobado: false })).toBe('reprobado');
    expect(estadoDePorcentaje(30, U)).toBe('recursar');
  });

  it('asegurado, imposible y exigente', () => {
    expect(analizarUmbral(50, 50, 45).tipo).toBe('asegurado');
    const imp = analizarUmbral(10, 50, 75);
    expect(imp.tipo).toBe('imposible');
    expect(imp.maximo).toBe(60);
    const ex = analizarUmbral(40, 50, 85);
    expect(ex.dificultad).toBe('exigente');
    expect(analizarUmbral(0, 100, 80).dificultad).toBe('accesible');
  });

  it('sin pendientes y umbral no alcanzado es imposible', () => {
    expect(analizarUmbral(40, 0, 45).tipo).toBe('imposible');
  });
});

describe('cuantoNecesito: grupos, opcionales y escalas', () => {
  it('grupo equitativo con una prueba con nota y otra pendiente, cada una con su máximo', () => {
    const evs: Evaluacion[] = [{
      id: 'g', tipo: 'grupo', nombre: 'Laboratorios', pesoEnMateria: 40,
      subEvaluaciones: [
        { id: 's1', nombre: 'Lab 1', tipoNota: 'numero', nota: 10, notaMaxima: 20 },
        { id: 's2', nombre: 'Lab 2', tipoNota: 'numero', nota: null, notaMaxima: 100 },
      ],
    }];
    const r = analizar(evs);
    expect(r.items.map(i => i.nombre)).toEqual(['Laboratorios · Lab 1', 'Laboratorios · Lab 2']);
    expect(r.obtenido).toBeCloseTo(10, 6);
    expect(r.pesoPendiente).toBe(20);
    const a = analizarUmbral(r.obtenido, r.pesoPendiente, 20);
    expect(a.necesario).toBeCloseTo(0.5, 6);
    expect(enEscala(a.necesario, r.pendientes[0])).toBe('50 / 100');
  });

  it('grupo individual usa el peso de cada prueba', () => {
    const evs: Evaluacion[] = [{
      id: 'g', tipo: 'grupo', nombre: 'G', pesoEnMateria: 50, reparto: 'individual',
      subEvaluaciones: [
        { id: 's1', nombre: 'A', tipoNota: 'porcentaje', nota: 100, notaMaxima: 100, peso: 30 },
        { id: 's2', nombre: 'B', tipoNota: 'porcentaje', nota: null, notaMaxima: 100, peso: 20 },
      ],
    }];
    const r = analizar(evs);
    expect(r.obtenido).toBe(30);
    expect(r.pesoPendiente).toBe(20);
  });

  it('las opcionales quedan fuera y se avisa', () => {
    const evs: Evaluacion[] = [
      { id: 'a', tipo: 'simple', nombre: 'A', pesoEnMateria: 100, tipoNota: 'porcentaje', nota: null, notaMaxima: 100 },
      { id: 'o', tipo: 'simple', nombre: 'Opc', pesoEnMateria: 10, tipoNota: 'porcentaje', nota: 100, notaMaxima: 100, opcional: true },
      { id: 'go', tipo: 'grupo', nombre: 'GO', pesoEnMateria: 10, opcional: true,
        subEvaluaciones: [{ id: 'x', nombre: 'X', tipoNota: 'porcentaje', nota: null, notaMaxima: 100 }] },
    ];
    const r = analizar(evs);
    expect(r.hayOpcionales).toBe(true);
    expect(r.items).toHaveLength(1);
    expect(r.obtenido).toBe(0);
    expect(r.pesoPendiente).toBe(100);
    expect(analizar(ejemplo()).hayOpcionales).toBe(false);
  });

  it('porcentaje usa paso 1; numeros chicos 0,5; grandes 1', () => {
    const pct = { tipoNota: 'porcentaje' as const, notaMaxima: 100 };
    expect(pasoDe(pct)).toBe(1);
    expect(pasoDe({ tipoNota: 'numero', notaMaxima: 12 })).toBe(0.5);
    expect(pasoDe({ tipoNota: 'numero', notaMaxima: 50 })).toBe(1);
    expect(redondearArriba(0.6667, pct)).toBe(67);
    expect(redondearArriba(0.5, pct)).toBe(50);
    expect(redondearArriba(0.9, { tipoNota: 'numero', notaMaxima: 12 })).toBe(11);
    expect(redondearArriba(2, { tipoNota: 'numero', notaMaxima: 12 })).toBe(12);
    expect(enEscala(0.733, pct)).toBe('74%');
  });

  it('próxima: sin fecha van después de las con fecha', () => {
    const evs: Evaluacion[] = [
      { id: 'a', tipo: 'simple', nombre: 'Sin fecha', pesoEnMateria: 50, tipoNota: 'porcentaje', nota: null, notaMaxima: 100 },
      { id: 'b', tipo: 'simple', nombre: 'Con fecha', pesoEnMateria: 50, tipoNota: 'porcentaje', nota: null, notaMaxima: 100, fecha: '2026-05-01' },
    ];
    const r = analizar(evs);
    expect(analizarProxima(r.pendientes, r.obtenido, 60, '2026-01-01')!.proxima.nombre).toBe('Con fecha');
  });
});

describe('la tarjeta en Editar materia', () => {
  const leer = (p: string): string => require('fs').readFileSync(p, 'utf8');
  it('va debajo de los botones para agregar evaluaciones y antes de exportar', () => {
    const f = leer('src/screens/FormularioMateria.tsx');
    const orden = ['<BarraProgresoNotas', '+ Evaluación</Text>', '+ Grupo</Text>', '<CuantoNecesitas ', 'onPress={exportarEvaluaciones}'].map(x => f.indexOf(x));
    expect(orden.every(i => i >= 0)).toBe(true);
    expect([...orden].sort((a, b) => a - b)).toEqual(orden);
  });
  it('viene contraída y el tutorial la muestra desplegada', () => {
    const { CONFIG_DEFAULT } = require('../utils/configInicial');
    expect(CONFIG_DEFAULT.cuantoNecesitasAbierto).toBe(false);
    expect(leer('src/components/CuantoNecesitas.tsx')).toContain('enTutorial ? abiertaTutorial : config.cuantoNecesitasAbierto === true');
  });
});
