import { jsonAMaterias, materiasAJson, normalizarTipo, extraerTiposNuevos, mergeImportar, detectarDuplicados, generarIdUnico, normalizarEvaluacionesImportadas, configAJson, generarPromptCompleto, generarPromptEvaluaciones, generarPromptConfig } from '../src/utils/importExport';
import { generarPromptHorario } from '../src/utils/horarioImportExport';
import { Materia } from '../src/types';

// previas = materias que necesito para cursar ESTA materia (previasNecesarias)
// numero es opcional; oportunidades_examen no existe en el JSON
const jsonEjemplo = [
  { numero: 1, semestre: 1, nombre: 'Matematicas I', creditos_da: 6, creditos_necesarios: 0, previas: [] },
  { numero: 2, semestre: 2, nombre: 'Matematicas II', creditos_da: 6, creditos_necesarios: 0, previas: ['Matematicas I'] },
  { numero: 3, semestre: 2, nombre: 'Fisica I', creditos_da: 5, creditos_necesarios: 0, previas: [] },
];

describe('jsonAMaterias', () => {
  it('convierte entradas JSON a objetos Materia', () => {
    const materias = jsonAMaterias(jsonEjemplo, 3);
    expect(materias).toHaveLength(3);
    expect(materias[0].nombre).toBe('Matematicas I');
  });

  it('previas en JSON mapea a previasNecesarias', () => {
    const materias = jsonAMaterias(jsonEjemplo, 3);
    const mat2 = materias.find(m => m.numero === 2)!;
    expect(mat2.previasNecesarias).toContain(1);
  });

  it('esPreviaDe se deriva invirtiendo previasNecesarias', () => {
    const materias = jsonAMaterias(jsonEjemplo, 3);
    const mat1 = materias.find(m => m.numero === 1)!;
    expect(mat1.esPreviaDe).toContain(2);
  });

  it('materia sin previas tiene esPreviaDe y previasNecesarias vacíos', () => {
    const materias = jsonAMaterias(jsonEjemplo, 3);
    const mat3 = materias.find(m => m.numero === 3)!;
    expect(mat3.esPreviaDe).toEqual([]);
    expect(mat3.previasNecesarias).toEqual([]);
  });

  it('ignora previas cuyo nombre no existe en la lista', () => {
    const jsonConError = [
      { numero: 1, semestre: 1, nombre: 'Algebra', creditos_da: 4, creditos_necesarios: 0, previas: ['Materia Inexistente'] },
    ];
    const materias = jsonAMaterias(jsonConError, 3);
    expect(materias[0].previasNecesarias).toEqual([]);
  });

  it('usa oportunidadesDefault para todas las materias', () => {
    const materias = jsonAMaterias(jsonEjemplo, 5);
    materias.forEach(m => expect(m.oportunidadesExamen).toBe(5));
  });

  it('auto-numera por semestre cuando numero está ausente', () => {
    const sinNumero = [
      { semestre: 2, nombre: 'Fisica', creditos_da: 5, creditos_necesarios: 0, previas: [] },
      { semestre: 1, nombre: 'Algebra', creditos_da: 4, creditos_necesarios: 0, previas: [] },
    ];
    const materias = jsonAMaterias(sinNumero, 3);
    const algebra = materias.find(m => m.nombre === 'Algebra')!;
    const fisica = materias.find(m => m.nombre === 'Fisica')!;
    expect(algebra.numero).toBe(1); // sem 1 va primero
    expect(fisica.numero).toBe(2);  // sem 2 va después
  });
});

describe('materiasAJson', () => {
  it('exporta materias al formato JSON correcto', () => {
    const materias = jsonAMaterias(jsonEjemplo, 3);
    const exportado = materiasAJson(materias);
    expect(exportado[0].nombre).toBe('Matematicas I');
    expect(exportado[0]).not.toHaveProperty('evaluaciones');
    expect(exportado[0]).not.toHaveProperty('notaManual');
    expect(exportado[0]).not.toHaveProperty('oportunidades_examen');
  });

  it('exporta previas como los nombres de materias que necesita para cursarse', () => {
    const materias = jsonAMaterias(jsonEjemplo, 3);
    const exportado = materiasAJson(materias);
    const mat2 = exportado.find(m => m.nombre === 'Matematicas II')!;
    expect(mat2.previas).toContain('Matematicas I');
  });

  it('roundtrip: importar→exportar→importar produce las mismas relaciones', () => {
    const materias1 = jsonAMaterias(jsonEjemplo, 3);
    const exportado = materiasAJson(materias1);
    const materias2 = jsonAMaterias(exportado, 3);
    const mat1v2 = materias2.find(m => m.nombre === 'Matematicas I')!;
    const mat2v2 = materias2.find(m => m.nombre === 'Matematicas II')!;
    expect(mat1v2.esPreviaDe).toContain(mat2v2.numero);
    expect(mat2v2.previasNecesarias).toContain(mat1v2.numero);
  });

  it('exporta tipo_formacion si está presente', () => {
    const datos = [{ nombre: 'A', semestre: 1, tipo_formacion: 'Básica' }];
    const materias = jsonAMaterias(datos, 3);
    const exportado = materiasAJson(materias);
    expect(exportado[0].tipo_formacion).toBe('Básica');
  });

  it('exporta tipo_formacion vacío si no está asignado, para que al actualizar se quite', () => {
    const datos = [{ nombre: 'A', semestre: 1 }];
    const materias = jsonAMaterias(datos, 3);
    const exportado = materiasAJson(materias);
    expect(exportado[0].tipo_formacion).toBe('');
  });
});

describe('normalizarTipo', () => {
  it('convierte a minúsculas', () => {
    expect(normalizarTipo('Básica')).toBe('basica');
  });

  it('elimina tildes', () => {
    expect(normalizarTipo('Formación')).toBe('formacion');
  });

  it('elimina espacios', () => {
    expect(normalizarTipo('Ciencias Básicas')).toBe('cienciasbasicas');
  });

  it('combina todo', () => {
    expect(normalizarTipo('  Área Común  ')).toBe('areacomun');
  });
});

describe('extraerTiposNuevos', () => {
  it('retorna tipos que no existen en la lista', () => {
    const datos = [
      { nombre: 'A', semestre: 1, tipo_formacion: 'Básica' },
      { nombre: 'B', semestre: 1, tipo_formacion: 'Específica' },
    ];
    const nuevos = extraerTiposNuevos(datos, ['Básica']);
    expect(nuevos).toEqual(['Específica']);
  });

  it('ignora duplicados por normalización', () => {
    const datos = [{ nombre: 'A', semestre: 1, tipo_formacion: 'basica' }];
    const nuevos = extraerTiposNuevos(datos, ['Básica']);
    expect(nuevos).toEqual([]);
  });

  it('ignora materias sin tipo_formacion', () => {
    const datos = [{ nombre: 'A', semestre: 1 }];
    const nuevos = extraerTiposNuevos(datos, []);
    expect(nuevos).toEqual([]);
  });

  it('no duplica tipos dentro del mismo JSON', () => {
    const datos = [
      { nombre: 'A', semestre: 1, tipo_formacion: 'Electiva' },
      { nombre: 'B', semestre: 1, tipo_formacion: 'Electiva' },
    ];
    const nuevos = extraerTiposNuevos(datos, []);
    expect(nuevos).toEqual(['Electiva']);
  });
});

const makeMateria = (overrides: Partial<Materia>): Materia => ({
  id: `m${overrides.numero}`,
  numero: 1,
  nombre: 'Test',
  semestre: 1,
  creditosQueDA: 0,
  creditosNecesarios: 0,
  previasNecesarias: [],
  esPreviaDe: [],
  cursando: false,
  usarNotaManual: false,
  notaManual: null,
  tipoNotaManual: 'numero',
  evaluaciones: [],
  oportunidadesExamen: 3,
  ...overrides,
});

describe('mergeImportar', () => {
  const existentes: Materia[] = [
    makeMateria({ id: 'm1', numero: 1, nombre: 'Álgebra', semestre: 1, creditosQueDA: 6 }),
    makeMateria({ id: 'm2', numero: 2, nombre: 'Cálculo', semestre: 2, creditosQueDA: 8 }),
  ];

  it('reemplazar: devuelve lista completamente nueva', () => {
    const json = [{ nombre: 'Nueva', semestre: 1, creditos_da: 4 }];
    const result = mergeImportar(existentes, json, 'reemplazar', 3);
    expect(result).toHaveLength(1);
    expect(result[0].nombre).toBe('Nueva');
  });

  it('solo_nuevas: agrega solo las que no existen por nombre', () => {
    const json = [
      { nombre: 'Álgebra', semestre: 1, creditos_da: 6 },
      { nombre: 'Física', semestre: 1, creditos_da: 5 },
    ];
    const result = mergeImportar(existentes, json, 'solo_nuevas', 3);
    expect(result).toHaveLength(3);
    expect(result.find(m => m.nombre === 'Álgebra')!.id).toBe('m1'); // id preservado
    expect(result.find(m => m.nombre === 'Física')).toBeTruthy();
  });

  it('solo_nuevas: retorna existentes sin cambios si todo ya existe', () => {
    const json = [{ nombre: 'Álgebra', semestre: 1 }];
    const result = mergeImportar(existentes, json, 'solo_nuevas', 3);
    expect(result).toBe(existentes); // misma referencia
  });

  it('actualizar: actualiza semestre/créditos preservando id y evaluaciones', () => {
    const conEval: Materia[] = [
      { ...existentes[0], evaluaciones: [{ id: 'ev1', tipo: 'simple', nombre: 'Parcial', pesoEnMateria: 100, tipoNota: 'numero', nota: 8, notaMaxima: 12 }] },
      existentes[1],
    ];
    const json = [{ nombre: 'Álgebra', semestre: 3, creditos_da: 10 }];
    const result = mergeImportar(conEval, json, 'actualizar', 3);
    const updated = result.find(m => m.nombre === 'Álgebra')!;
    expect(updated.id).toBe('m1');           // id preservado
    expect(updated.semestre).toBe(3);        // actualizado
    expect(updated.creditosQueDA).toBe(10);  // actualizado
    expect(updated.evaluaciones).toHaveLength(1); // preservado
  });

  it('actualizar: agrega materias nuevas del JSON', () => {
    const json = [
      { nombre: 'Álgebra', semestre: 1 },
      { nombre: 'Física', semestre: 2 },
    ];
    const result = mergeImportar(existentes, json, 'actualizar', 3);
    expect(result).toHaveLength(3);
    expect(result.find(m => m.nombre === 'Física')).toBeTruthy();
  });
});

import { aplicarConfigJson } from '../src/utils/importExport';

describe('aplicarConfigJson', () => {
  it('lanza error si falta cursus_config: 1', () => {
    expect(() => aplicarConfigJson({}, () => {})).toThrow();
    expect(() => aplicarConfigJson({ cursus_config: 2 }, () => {})).toThrow();
    expect(() => aplicarConfigJson(null, () => {})).toThrow();
  });

  it('aplica notaMaxima válida', () => {
    const calls: any[] = [];
    const r = aplicarConfigJson({ cursus_config: 1, notaMaxima: 10 }, p => calls.push(p));
    expect(calls[0]).toMatchObject({ notaMaxima: 10 });
    expect(r.aplicados).toContain('notaMaxima');
  });

  it('ignora notaMaxima fuera de rango', () => {
    const r1 = aplicarConfigJson({ cursus_config: 1, notaMaxima: 0 }, () => {});
    expect(r1.aplicados).not.toContain('notaMaxima');
    expect(r1.ignorados.some((x: any) => x.campo === 'notaMaxima')).toBe(true);
    const r2 = aplicarConfigJson({ cursus_config: 1, notaMaxima: 9999 }, () => {});
    expect(r2.ignorados.some((x: any) => x.campo === 'notaMaxima')).toBe(true);
  });

  it('aplica umbralExoneracion válido', () => {
    const calls: any[] = [];
    aplicarConfigJson({ cursus_config: 1, umbralExoneracion: 85 }, p => calls.push(p));
    expect(calls[0]).toMatchObject({ umbralExoneracion: 85 });
  });

  it('ignora umbral fuera de rango', () => {
    const r = aplicarConfigJson({ cursus_config: 1, umbralExoneracion: 101 }, () => {});
    expect(r.ignorados.some((x: any) => x.campo === 'umbralExoneracion')).toBe(true);
  });

  it('aplica usarEstadoAprobado booleano', () => {
    const calls: any[] = [];
    aplicarConfigJson({ cursus_config: 1, usarEstadoAprobado: false }, p => calls.push(p));
    expect(calls[0]).toMatchObject({ usarEstadoAprobado: false });
  });

  it('ignora booleano con tipo incorrecto', () => {
    const r = aplicarConfigJson({ cursus_config: 1, usarEstadoAprobado: 'si' }, () => {});
    expect(r.ignorados.some((x: any) => x.campo === 'usarEstadoAprobado')).toBe(true);
  });

  it('aplica modoExamen con valor válido', () => {
    const calls: any[] = [];
    aplicarConfigJson({ cursus_config: 1, modoExamen: 'manual' }, p => calls.push(p));
    expect(calls[0]).toMatchObject({ modoExamen: 'manual' });
  });

  it('ignora modoExamen con valor no permitido', () => {
    const r = aplicarConfigJson({ cursus_config: 1, modoExamen: 'aleatorio' }, () => {});
    expect(r.ignorados.some((x: any) => x.campo === 'modoExamen')).toBe(true);
  });

  it('aplica fechasLimiteExamen con formato correcto', () => {
    const calls: any[] = [];
    aplicarConfigJson({ cursus_config: 1, fechasLimiteExamen: ['2025-07-15', '2025-12-10'] }, p => calls.push(p));
    expect(calls[0]).toMatchObject({ fechasLimiteExamen: ['2025-07-15', '2025-12-10'] });
  });

  it('ignora fechas con formato incorrecto', () => {
    const r = aplicarConfigJson({ cursus_config: 1, fechasLimiteExamen: ['15/07/2025'] }, () => {});
    expect(r.ignorados.some((x: any) => x.campo === 'fechasLimiteExamen')).toBe(true);
  });

  it('ignora abrev con más de 3 caracteres', () => {
    const r = aplicarConfigJson({ cursus_config: 1, abrevTeorica: 'TEOR' }, () => {});
    expect(r.ignorados.some((x: any) => x.campo === 'abrevTeorica')).toBe(true);
  });

  it('aplica abrev con 3 o menos caracteres', () => {
    const calls: any[] = [];
    aplicarConfigJson({ cursus_config: 1, abrevTeorica: 'T' }, p => calls.push(p));
    expect(calls[0]).toMatchObject({ abrevTeorica: 'T' });
  });

  it('aplica tiposFormacion como array de strings', () => {
    const calls: any[] = [];
    aplicarConfigJson({ cursus_config: 1, tiposFormacion: ['Básica', 'Específica'] }, p => calls.push(p));
    expect(calls[0]).toMatchObject({ tiposFormacion: ['Básica', 'Específica'] });
  });

  it('ignora tiposFormacion si no es array de strings', () => {
    const r = aplicarConfigJson({ cursus_config: 1, tiposFormacion: [1, 2] }, () => {});
    expect(r.ignorados.some((x: any) => x.campo === 'tiposFormacion')).toBe(true);
  });

  it('no llama actualizarConfig si no hay campos válidos', () => {
    let llamado = false;
    aplicarConfigJson({ cursus_config: 1 }, () => { llamado = true; });
    expect(llamado).toBe(false);
  });

  it('aplica múltiples campos en una sola llamada', () => {
    const calls: any[] = [];
    const r = aplicarConfigJson({
      cursus_config: 1,
      notaMaxima: 12,
      usarEstadoAprobado: true,
      horarioPrimerDia: 'domingo',
    }, p => calls.push(p));
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ notaMaxima: 12, usarEstadoAprobado: true, horarioPrimerDia: 'domingo' });
    expect(r.aplicados).toHaveLength(3);
  });

  it('ignora campos desconocidos silenciosamente', () => {
    const calls: any[] = [];
    const r = aplicarConfigJson({ cursus_config: 1, campoInventado: 'x', notaMaxima: 10 }, p => calls.push(p));
    expect(calls[0]).not.toHaveProperty('campoInventado');
    expect(r.aplicados).toEqual(['notaMaxima']);
  });
});

describe('detectarDuplicados', () => {
  it('devuelve mapa vacío cuando no hay duplicados', () => {
    const materias = jsonAMaterias(jsonEjemplo, 3);
    const result = detectarDuplicados(materias);
    expect(result.size).toBe(0);
  });

  it('detecta dos materias con mismo id', () => {
    const materias = jsonAMaterias(jsonEjemplo, 3);
    // Forzar un duplicado de ID
    const conDuplicado = [...materias, { ...materias[0], numero: 99 }];
    const result = detectarDuplicados(conDuplicado);
    expect(result.size).toBe(1);
    expect(result.get(materias[0].id)?.length).toBe(2);
  });

  it('no incluye IDs únicos en el resultado', () => {
    const materias = jsonAMaterias(jsonEjemplo, 3);
    const conDuplicado = [...materias, { ...materias[0], numero: 99 }];
    const result = detectarDuplicados(conDuplicado);
    // Solo 1 ID duplicado, los otros 2 no aparecen
    expect(result.size).toBe(1);
  });
});

describe('generarIdUnico', () => {
  it('genera strings únicos en cada llamada', () => {
    const ids = new Set(Array.from({ length: 50 }, () => generarIdUnico()));
    expect(ids.size).toBe(50);
  });

  it('genera string no vacío', () => {
    expect(generarIdUnico().length).toBeGreaterThan(0);
  });
});

describe('jsonAMaterias — bloques con salon y descripcion', () => {
  it('importa salon y descripcion (recortadas) y descarta valores vacíos', () => {
    const [m] = jsonAMaterias([{
      nombre: 'Cálculo I', semestre: 1,
      bloques: [
        { fecha: '2026-03-15', horaInicio: 480, horaFin: 600, tipo: 'teorica', salon: ' Aula 3 ', descripcion: '  Repaso  ' },
        { fecha: '2026-03-17', horaInicio: 840, horaFin: 960, tipo: 'practica', salon: '  ', descripcion: '' },
      ],
    }], 3);
    expect(m.bloques![0].salon).toBe('Aula 3');
    expect(m.bloques![0].descripcion).toBe('Repaso');
    expect(m.bloques![1]).not.toHaveProperty('salon');
    expect(m.bloques![1]).not.toHaveProperty('descripcion');
  });

  it('corta la descripcion a 150 caracteres', () => {
    const [m] = jsonAMaterias([{
      nombre: 'X', semestre: 1,
      bloques: [{ fecha: '2026-03-15', horaInicio: 480, horaFin: 600, descripcion: 'a'.repeat(200) }],
    }], 3);
    expect(m.bloques![0].descripcion).toHaveLength(150);
  });
});

describe('normalizarEvaluacionesImportadas', () => {
  it('en porcentaje fija notaMaxima en 100', () => {
    const [ev] = normalizarEvaluacionesImportadas([
      { id: '1', tipo: 'simple', nombre: 'P', pesoEnMateria: 50, tipoNota: 'porcentaje', nota: 80, notaMaxima: 12 },
    ]) as any[];
    expect(ev.tipoNota).toBe('porcentaje');
    expect(ev.notaMaxima).toBe(100);
  });

  it('sin tipoNota asume numero y conserva notaMaxima', () => {
    const [ev] = normalizarEvaluacionesImportadas([
      { id: '1', tipo: 'simple', nombre: 'P', pesoEnMateria: 50, nota: null, notaMaxima: 12 } as any,
    ]) as any[];
    expect(ev.tipoNota).toBe('numero');
    expect(ev.notaMaxima).toBe(12);
  });

  it('normaliza también las pruebas dentro de un grupo', () => {
    const [g] = normalizarEvaluacionesImportadas([
      { id: 'g', tipo: 'grupo', nombre: 'TP', pesoEnMateria: 30, subEvaluaciones: [
        { id: 's1', nombre: 'TP1', tipoNota: 'porcentaje', nota: 90, notaMaxima: 10 },
      ] },
    ]) as any[];
    expect(g.subEvaluaciones[0].notaMaxima).toBe(100);
  });
});

describe('configuración: flags nuevos', () => {
  it('aplicarConfigJson acepta los dos booleanos y rechaza otros tipos', () => {
    const calls: any[] = [];
    const r = aplicarConfigJson({ cursus_config: 1, horarioMostrarLineaHoraActual: false, barraProgresoEvaluaciones: true }, p => calls.push(p));
    expect(calls[0]).toMatchObject({ horarioMostrarLineaHoraActual: false, barraProgresoEvaluaciones: true });
    expect(r.aplicados).toEqual(expect.arrayContaining(['horarioMostrarLineaHoraActual', 'barraProgresoEvaluaciones']));

    const r2 = aplicarConfigJson({ cursus_config: 1, barraProgresoEvaluaciones: 'si' }, () => {});
    expect(r2.ignorados.some((x: any) => x.campo === 'barraProgresoEvaluaciones')).toBe(true);
  });

  it('configAJson exporta los dos booleanos y se puede volver a importar', () => {
    const json = configAJson({ horarioMostrarLineaHoraActual: true, barraProgresoEvaluaciones: false } as any);
    expect(json.horarioMostrarLineaHoraActual).toBe(true);
    expect(json.barraProgresoEvaluaciones).toBe(false);
    const calls: any[] = [];
    aplicarConfigJson(json, p => calls.push(p));
    expect(calls[0]).toMatchObject({ barraProgresoEvaluaciones: false });
  });
});

describe('prompts de IA con la información nueva', () => {
  it('el prompt completo menciona descripcion, porcentaje y los flags de config', () => {
    const p = generarPromptCompleto();
    expect(p).toContain('"descripcion"');
    expect(p).toContain('horarioMostrarLineaHoraActual');
    expect(p).toContain('barraProgresoEvaluaciones');
    expect(p).toContain('"porcentaje", "notaMaxima" debe ser 100');
  });

  it('el prompt de evaluaciones explica porcentaje y reparto del grupo', () => {
    const p = generarPromptEvaluaciones();
    expect(p).toContain('Con "porcentaje" debe ser 100');
    expect(p).toContain('partes iguales');
  });

  it('el prompt de config incluye los campos 29 y 30', () => {
    const p = generarPromptConfig();
    expect(p).toContain('29. horarioMostrarLineaHoraActual');
    expect(p).toContain('30. barraProgresoEvaluaciones');
  });

  it('el prompt de horarios incluye descripcion', () => {
    expect(generarPromptHorario({ labelTeorica: 'Teórica', labelPractica: 'Práctica', labelOtro: 'Otro' } as any)).toContain('"descripcion"');
  });
});
