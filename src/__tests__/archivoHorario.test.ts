import { readFileSync } from 'fs';
import {
  cambiosDeHorario, cuantasEvaluaciones, deEstaMateria, hayCambios, interpretarHorario, materiasConHorario, repartirArchivo, sumarHorario,
} from '../utils/archivoHorario';
import { exportarJSONMateria, exportarJSONMultiMateria, generarEjemploCSV, generarEjemploJSONMateria } from '../utils/horarioImportExport';
import { generarICS } from '../utils/exportarICS';
import { Evaluacion, Materia } from '../types';

const B = (id: string, fecha = '2027-03-01', extra = {}) => ({ id, fecha, horaInicio: 480, horaFin: 600, tipo: 'teorica' as const, ...extra });
const E = (id: string, extra = {}): Evaluacion => ({ id, tipo: 'simple', nombre: 'Parcial', pesoEnMateria: 40, tipoNota: 'numero', nota: 9, notaMaxima: 12, ...extra } as Evaluacion);
const G = (id: string): Evaluacion => ({ id, tipo: 'grupo', nombre: 'Controles', pesoEnMateria: 20, subEvaluaciones: [
  { id: id + '1', nombre: 'Uno', tipoNota: 'numero', nota: 5, notaMaxima: 10, fecha: '2027-04-01', hora: 600 },
  { id: id + '2', nombre: 'Dos', tipoNota: 'numero', nota: 7, notaMaxima: 10 },
] } as Evaluacion);
const M = (numero: number, nombre: string, extra: Partial<Materia> = {}): Materia => ({
  id: 'm' + numero, numero, nombre, semestre: 1, creditosQueDA: 5, creditosNecesarios: 0, previasNecesarias: [], cursando: true,
  usarNotaManual: false, notaManual: null, tipoNotaManual: 'numero', notaManualMaxima: 12, evaluaciones: [], oportunidadesExamen: 3, bloques: [], ...extra,
} as Materia);

const materiasDe = (t: string) => { const r = interpretarHorario(t); if (r.tipo !== 'materias') throw new Error(r.tipo); return r.materias; };

describe('reconocer el archivo por el contenido', () => {
  it('cada formato que exporta o da de ejemplo la app', () => {
    const m = M(1, 'Álgebra', { bloques: [B('a')] });
    expect(interpretarHorario(generarICS([m], { incluirEvaluaciones: true })).tipo).toBe('calendario');
    expect(interpretarHorario('\uFEFFBEGIN:VCALENDAR\r\nEND:VCALENDAR').tipo).toBe('calendario');
    for (const t of [generarEjemploCSV(), generarEjemploCSV().replace(/,/g, '\t'), '15/03/2026 08:00 10:00']) expect(interpretarHorario(t).tipo).toBe('tabla');
    for (const t of [exportarJSONMultiMateria([m]), exportarJSONMateria(m), generarEjemploJSONMateria()]) expect(interpretarHorario(t).tipo).toBe('materias');
    const { id: _, ...suelta } = B('a');
    for (const t of [[suelta], { bloques: [suelta] }]) expect(interpretarHorario(JSON.stringify(t)).tipo).toBe('bloques');
  });
  it('el JSON con texto de una IA alrededor', () => {
    const json = exportarJSONMultiMateria([M(1, 'A', { bloques: [B('a')] })]);
    expect(interpretarHorario('¡Listo! Acá está:\n```json\n' + json + '\n```').tipo).toBe('materias');
  });
  it('lo que no sirve dice qué se acepta', () => {
    for (const t of ['%PDF-1.7\n2026-01-01 08:00', 'PK\u0003\u0004algo', '<html>08:00</html>', 'hola, qué tal']) expect(() => interpretarHorario(t)).toThrow(/\.ics.*\.csv.*\.json/);
    expect(() => interpretarHorario('{"materias":[{"nombre":')).toThrow(/dañado/);
    expect(() => interpretarHorario(JSON.stringify([E('x')]))).toThrow(/solo evaluaciones/);
    expect(() => interpretarHorario(JSON.stringify([{ materia: 'A', evaluaciones: [] }]))).toThrow(/solo evaluaciones/);
    expect(() => interpretarHorario(JSON.stringify([{ nombre: 'A', semestre: 1 }]))).toThrow(/no trae clases/);
    expect(() => interpretarHorario('{"bloques":[]}')).toThrow(/no trae clases/);
  });
  it('una tabla con todas las filas mal muestra sus errores', () => {
    const r = interpretarHorario('Lunes\t08:00\t10:00');
    expect(r.tipo === 'tabla' && r.filas.every(f => f.error)).toBe(true);
  });
});

describe('exportar', () => {
  const lista = [
    M(1, 'Con clases', { bloques: [B('a')] }), M(2, 'Vacía'), M(3, 'Solo examen', { evaluaciones: [E('e', { fecha: '2027-05-01' })] }),
    M(4, 'Sin fecha', { evaluaciones: [E('f')] }), M(5, 'Grupo', { evaluaciones: [G('g')] }),
  ];
  it('solo las que tienen horario', () => {
    expect(materiasConHorario(lista, false).map(m => m.numero)).toEqual([1]);
    expect(materiasConHorario(lista, true).map(m => m.numero)).toEqual([1, 3, 5]);
    expect(lista.map(cuantasEvaluaciones)).toEqual([0, 0, 1, 0, 1]);
  });
  it('las evaluaciones van solo si se pide, con fecha y sin notas', () => {
    expect(exportarJSONMultiMateria(lista)).not.toContain('evaluaciones');
    const texto = exportarJSONMultiMateria(lista, true);
    expect(texto).not.toMatch(/"nota"|"id"/);
    expect(JSON.parse(texto).materias.map((m: any) => m.evaluaciones.length)).toEqual([0, 0, 1, 0, 1]);
  });
});

describe('importar un archivo de Cursus', () => {
  const origen = [M(1, 'Álgebra', { bloques: [B('a')], evaluaciones: [E('e', { fecha: '2027-05-01', hora: 540, salon: 'Aula 3' }), G('g')] })];
  const archivo = materiasDe(exportarJSONMultiMateria(origen, true));

  it('ida y vuelta a otra carrera, sin notas y con ids propios', () => {
    const otra = [M(7, 'algebra'), M(8, 'Física')];
    const { cambiadas, sinMateria } = repartirArchivo(otra, archivo);
    expect(sinMateria).toEqual([]);
    expect(cambiadas.map(m => m.numero)).toEqual([7]);
    const [simple, grupo] = cambiadas[0].evaluaciones as any[];
    expect(simple).toMatchObject({ nombre: 'Parcial', pesoEnMateria: 40, nota: null, notaMaxima: 12, fecha: '2027-05-01', hora: 540, salon: 'Aula 3' });
    expect(grupo.subEvaluaciones.map((s: any) => [s.nombre, s.nota])).toEqual([['Uno', null], ['Dos', null]]);
    const ids = [simple.id, grupo.id, ...grupo.subEvaluaciones.map((s: any) => s.id)];
    expect(ids.every(i => typeof i === 'string' && i)).toBe(true);
    expect(new Set(ids).size).toBe(4);
    const c = cambiosDeHorario(otra, cambiadas);
    expect([c.bloques.length, c.evaluaciones.map(e => e.nombre), c.completadas]).toEqual([1, ['Controles · Uno', 'Parcial'], 0]);
    expect(c.materiaDe[c.bloques[0].id]).toBe('algebra');
  });
  it('importar dos veces no repite nada ni toca las notas', () => {
    expect(repartirArchivo(origen, archivo).cambiadas).toEqual([]);
    expect(hayCambios(cambiosDeHorario(origen, []))).toBe(false);
  });
  it('a la que estaba sin fecha se le pone, y conserva la nota y el id', () => {
    const m = M(1, 'Álgebra', { bloques: [B('a')], evaluaciones: [E('mia'), G('g')] });
    const r = sumarHorario(m, archivo[0]);
    expect(r.evaluaciones).toHaveLength(2);
    expect(r.evaluaciones[0]).toMatchObject({ id: 'mia', nota: 9, fecha: '2027-05-01', hora: 540, salon: 'Aula 3' });
    expect(cambiosDeHorario([m], [r])).toMatchObject({ bloques: [], evaluaciones: [], completadas: 1 });
  });
  it('dentro de una materia toma lo suyo', () => {
    const dos = materiasDe(exportarJSONMultiMateria([M(1, 'A', { bloques: [B('a')] }), M(2, 'B', { bloques: [B('b', '2027-03-02')] })]));
    expect(deEstaMateria(M(9, 'b'), dos).bloques[0].fecha).toBe('2027-03-02');
    expect(deEstaMateria(M(9, 'Otra'), [dos[0]])).toBe(dos[0]);
    expect(() => deEstaMateria(M(9, 'Otra'), dos)).toThrow(/2 materias.*Horarios/);
  });
});

it('Horarios y la materia usan el mismo menú y el mismo lector', () => {
  for (const f of ['HorarioScreen', 'FormularioMateria']) {
    const codigo = readFileSync(`src/screens/${f}.tsx`, 'utf8');
    expect(codigo).toContain('<MenuImportarHorario');
    expect(codigo).toContain('interpretarHorario(texto)');
  }
  expect(readFileSync('src/screens/HorarioScreen.tsx', 'utf8')).toContain('[soloCursando, setSoloCursando] = useState(true)');
});
