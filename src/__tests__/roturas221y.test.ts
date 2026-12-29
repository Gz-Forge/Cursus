/** Ronda 25 de test-vul (2.2.1). */
import { readFileSync } from 'fs';
import {
  cambiosDeHorario, deEstaMateria, interpretarHorario, materiasDeCalendario, materiasDeTabla, repartirArchivo, sumarHorario, textoSinMateria,
} from '../utils/archivoHorario';
import { exportarJSONMultiMateria, expandirEventosICS, leerICS, MateriaConBloques, nombreEntreMaterias, parsearCSV } from '../utils/horarioImportExport';
import { generarICS } from '../utils/exportarICS';
import { ordenarPendientes } from '../utils/cuantoNecesito';
import { repartirEvaluaciones } from '../utils/importExport';
import { Evaluacion, Materia } from '../types';

const B = (id: string, fecha = '2027-03-01', extra = {}) => ({ id, fecha, horaInicio: 480, horaFin: 600, tipo: 'teorica' as const, ...extra });
const E = (id: string, fecha?: string, extra = {}): Evaluacion => ({
  id, tipo: 'simple', nombre: 'Parcial', pesoEnMateria: 40, tipoNota: 'numero', nota: null, notaMaxima: 10, ...(fecha ? { fecha } : {}), ...extra,
} as Evaluacion);
const G = (id: string, f1?: string, f2?: string): Evaluacion => ({ id, tipo: 'grupo', nombre: 'Controles', pesoEnMateria: 20, subEvaluaciones: [f1, f2].map((fecha, i) => (
  { id: `${id}${i}`, nombre: `C${i + 1}`, tipoNota: 'numero', nota: fecha ? null : 7, notaMaxima: 10, ...(fecha ? { fecha } : {}) })) } as Evaluacion);
const M = (numero: number, nombre: string, extra: Partial<Materia> = {}): Materia => ({
  id: 'm' + numero, numero, nombre, semestre: 1, creditosQueDA: 5, creditosNecesarios: 0, previasNecesarias: [], cursando: true,
  usarNotaManual: false, notaManual: null, tipoNotaManual: 'numero', evaluaciones: [], oportunidadesExamen: 3, bloques: [], ...extra,
} as Materia);
const imp = (evaluaciones: Evaluacion[]): MateriaConBloques => ({ id: '', nombre: 'A', numero: 1, bloques: [], evaluaciones });
const sumar = (tiene: Evaluacion[], llegan: Evaluacion[]) => sumarHorario(M(1, 'A', { evaluaciones: tiene }), imp(llegan)).evaluaciones as any[];
const fechas = (l: any[]) => l.map(e => e.fecha);

describe('evaluaciones que ya estaban', () => {
  it('R25-4: reprogramada, cambia la fecha y conserva la nota', () => {
    const r = sumar([E('mia', '2027-03-10', { nota: 8 })], [E('x', '2027-03-17')]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ id: 'mia', nota: 8, fecha: '2027-03-17' });
  });
  it('R25-4: si no se sabe cuál se movió, no pisa ninguna', () => {
    expect(fechas(sumar([E('a', '2027-03-10')], [E('x', '2027-03-17'), E('y', '2027-03-10')]))).toEqual(['2027-03-10', '2027-03-17']);
    expect(fechas(sumar([E('a', '2027-03-10'), E('b', '2027-04-20')], [E('x', '2027-03-17')]))).toEqual(['2027-03-10', '2027-04-20', '2027-03-17']);
    expect(fechas(sumar([E('a', '2027-03-10'), E('b', '2027-04-20')], [E('x', '2027-04-20'), E('y', '2027-03-17')]))).toEqual(['2027-03-17', '2027-04-20']);
    expect(sumar([E('a', '2027-03-10')], [E('x', '2027-03-17', { pesoEnMateria: 30 })])).toHaveLength(2);
  });
  it('R25-6: las fechas de un grupo entran por prueba, sin tocar las notas', () => {
    const r = sumar([G('g')], [G('x', '2027-04-01', '2027-05-01')]);
    expect(r).toHaveLength(1);
    expect(r[0].subEvaluaciones.map((s: any) => [s.id, s.fecha, s.nota])).toEqual([['g0', '2027-04-01', 7], ['g1', '2027-05-01', 7]]);
  });
  it('R25-7: la hora y el salón de una que ya tenía fecha', () => {
    const r = sumar([E('a', '2027-03-10', { hora: 1100, horaFin: 1160 })], [E('x', '2027-03-10', { hora: 600, salon: 'Aula 1' })]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ hora: 600, salon: 'Aula 1' });
    expect(r[0].horaFin).toBeUndefined();
  });
  it('sin nada nuevo devuelve la misma materia', () => {
    const m = M(1, 'A', { evaluaciones: [E('a', '2027-03-10', { hora: 600, horaFin: 660 }), G('g', '2027-04-01')] });
    expect(sumarHorario(m, imp([E('x', '2027-03-10'), G('y', '2027-04-01')]))).toBe(m);
  });
});

describe('archivos con varias materias', () => {
  const dos = [M(1, 'Álgebra', { bloques: [B('a', '2027-03-01', { descripcion: 'Traer calculadora; y regla,\nsin falta' })] }), M(2, 'Física', { bloques: [B('b', '2027-03-02', { salon: 'Aula 3' })] })];
  const vacias = [M(1, 'Álgebra'), M(2, 'Física')];
  it('R25-2 y R25-9: el calendario de Cursus vuelve a cada materia, con la nota', () => {
    const { eventos } = leerICS(generarICS(dos, { incluirEvaluaciones: false }));
    const { cambiadas } = repartirArchivo(vacias, materiasDeCalendario(eventos, {})!);
    expect(cambiadas.map(m => [m.nombre, m.bloques!.map(b => [b.fecha, b.salon, b.descripcion])])).toEqual([
      ['Álgebra', [['2027-03-01', undefined, 'Traer calculadora; y regla,\nsin falta']]], ['Física', [['2027-03-02', 'Aula 3', undefined]]],
    ]);
  });
  it('R25-2: el de otro calendario se sigue preguntando', () => {
    const { eventos } = leerICS('BEGIN:VCALENDAR\nBEGIN:VEVENT\nDTSTART:20270301T080000\nDTEND:20270301T100000\nSUMMARY:Álgebra\nDESCRIPTION:Aula nueva\nEND:VEVENT\nEND:VCALENDAR');
    expect(materiasDeCalendario(eventos, {})).toBeNull();
    expect(expandirEventosICS(eventos, 1)[0].descripcion).toBeUndefined();
  });
  it('R25-3: una tabla con columna de materia', () => {
    const r = materiasDeTabla(parsearCSV('Fecha;Inicio;Fin;Materia;Tipo;Salón\n10/03/2027;08:00;10:00;Álgebra;Teorica;Aula 1\n11/03/2027;08:00;10:00;fisica;Practica;\n12/03/2027;08:00;10:00;;Teorica;\n13/03/2027;x;10:00;Física;Teorica;'))!;
    const { cambiadas } = repartirArchivo(vacias, r.materias);
    expect(cambiadas.map(m => m.bloques!.map(b => [b.fecha, b.tipo, b.salon]))).toEqual([[['2027-03-10', 'teorica', 'Aula 1']], [['2027-03-11', 'practica', undefined]]]);
    expect(r.avisos).toEqual(['1 fila tiene un error y no entra.', '1 fila no dice la materia y no entra.']);
    expect(materiasDeTabla(parsearCSV('10/03/2027;08:00;10:00;Teorica;Aula 1'))).toBeNull();
  });
  it('R25-5: dentro de una materia toma todas sus entradas', () => {
    const x = (fecha: string, numero = 1) => ({ id: '', nombre: 'A', numero, bloques: [B('b', fecha)], evaluaciones: [E('e', '2027-05-01')] });
    const r = deEstaMateria(M(1, 'A'), [x('2027-03-01'), x('2027-03-08')]);
    expect(fechas(r.bloques)).toEqual(['2027-03-01', '2027-03-08']);
    expect(r.evaluaciones).toHaveLength(1);
    expect(deEstaMateria(M(2, 'A'), [x('2027-03-01', 1), x('2027-03-08', 2)]).bloques).toHaveLength(1);
  });
  it('R25-4: la misma materia dos veces en el archivo no reprograma lo que acaba de entrar', () => {
    const { cambiadas } = repartirArchivo([M(1, 'A')], [imp([E('a', '2027-03-10')]), imp([E('b', '2027-04-10')])]);
    expect(fechas(cambiadas[0].evaluaciones)).toEqual(['2027-03-10', '2027-04-10']);
  });
  it('R25-10 y R25-11: dos con el mismo nombre', () => {
    const talleres = [M(3, 'Taller'), M(4, 'Taller'), M(5, 'Física')];
    const r = repartirArchivo(talleres, [{ id: '', nombre: 'taller', numero: 9, bloques: [B('b')] }, { id: '', nombre: 'Química', numero: 1, bloques: [B('b')] }]);
    expect([r.sinMateria, r.repetidas]).toEqual([['Química'], ['taller']]);
    expect(textoSinMateria([], r.repetidas)).not.toContain('No están');
    expect(talleres.map(m => nombreEntreMaterias(m, talleres))).toEqual(['Taller (N° 3)', 'Taller (N° 4)', 'Física']);
  });
  it('R25-13: más de 50 evaluaciones avisa', () => {
    const r = interpretarHorario(exportarJSONMultiMateria([M(1, 'A', { evaluaciones: Array.from({ length: 60 }, (_, i) => E(`e${i}`, '2027-03-10', { nombre: `P${i}` })) })], true));
    if (r.tipo !== 'materias') throw new Error(r.tipo);
    expect(r.materias[0].evaluaciones).toHaveLength(50);
    expect(r.avisos.join()).toMatch(/hasta 50.*A/);
  });
});

it('R25-12: sin fecha dice que falta', () => {
  expect(parsearCSV('Lunes 08:00 10:00 Teorica')[0].error).toMatch(/Falta la fecha/);
  expect(parsearCSV('hola 08:00 10:00')[0].error).toMatch(/Fecha inválida/);
});

it('R25-18: un título entre corchetes no es un .json', () => {
  expect(interpretarHorario('[Horario 2027]\n10/03/2027;08:00;10:00;Teorica')).toMatchObject({ tipo: 'tabla' });
  expect(() => interpretarHorario('[{"fecha":')).toThrow(/dañado/);
});

it('R25-14: la próxima es la que viene; las pasadas quedan al final', () => {
  const it = (nombre: string, fecha?: string) => ({ nombre, peso: 10, fecha }) as any;
  expect(ordenarPendientes([it('vieja', '2026-12-01'), it('sin'), it('hoy', '2026-12-29'), it('julio', '2027-07-10')], '2026-12-29').map(x => x.nombre))
    .toEqual(['hoy', 'julio', 'sin', 'vieja']);
});

it('R25-1: ningún campo de texto queda adentro de un botón que cierra la ventana', () => {
  const horario = readFileSync('src/screens/HorarioScreen.tsx', 'utf8');
  expect(horario.match(/<FondoVentana/g)).toHaveLength(3);
  // El botón que envuelve una ventana queda solo en las que no tienen campos.
  for (const v of horario.split('<TouchableOpacity accessibilityRole="button" accessibilityLabel="Cerrar" style={{ flex: 1').slice(1)) {
    expect(v.slice(0, v.indexOf('</Modal>'))).not.toMatch(/<TextInput|<EntradaTexto|<CampoSalon/);
  }
  expect(readFileSync('src/components/SyncDispositivosModal.tsx', 'utf8')).toContain('<FondoVentana');
});

it('R25-8: al crear, las evaluaciones importadas incluyen a la materia abierta', () => {
  expect(readFileSync('src/screens/FormularioMateria.tsx', 'utf8')).toContain('.materias.filter(m => m.id !== form.id), form]');
});

it('cambiosDeHorario cuenta la reprogramada como actualizada', () => {
  const antes = M(1, 'A', { evaluaciones: [E('a', '2027-03-10')] });
  expect(cambiosDeHorario([antes], [sumarHorario(antes, imp([E('x', '2027-03-17')]))])).toMatchObject({ evaluaciones: [], completadas: 1 });
});

it('R25-19: evaluaciones sin id reciben uno, también las de un grupo', () => {
  const sinId = ({ id: _, ...x }: any) => x;
  const g = G('g') as any;
  const { porMateria } = repartirEvaluaciones([M(1, 'A')], [{ materia: 'A', evaluaciones: [sinId(E('x')), { ...sinId(g), subEvaluaciones: g.subEvaluaciones.map(sinId) }] }]);
  const [s, grupo] = porMateria.get('m1') as any[];
  const ids = [s.id, grupo.id, ...grupo.subEvaluaciones.map((x: any) => x.id)];
  expect(ids.every(i => typeof i === 'string' && i)).toBe(true);
  expect(new Set(ids).size).toBe(4);
});
