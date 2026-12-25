/** Ronda 7 de roturas (2.2.1). El número de cada prueba es el del registro. */
import { guardador, modificarPerfil, useStore, CONFIG_DEFAULT } from '../store/useStore';
import { cargarMeta, cargarPerfilEstado, guardarMeta, nombreLibre, nombreRepetido } from '../utils/perfiles';
import { useAvisos } from '../utils/avisos';
import { repararMaterias } from '../utils/repararMaterias';
import { jsonAMaterias, normalizarEvaluacionesImportadas } from '../utils/importExport';
import { reconstruirMaterias } from '../utils/importCompleto';
import { datosImagenHorario } from '../utils/imagenHorario';
import { calcularNotaTotal } from '../utils/calculos';
import { analizarUmbral, completarLoJusto } from '../utils/cuantoNecesito';
import { coincideMateria } from '../utils/busqueda';
import { unirConO, unirConY } from '../utils/texto';
import { formatearTamano } from '../utils/exportPayload';
import { crearSincronizador } from '../utils/historialNavegador';
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

const M = (numero: number, nombre: string, x: any = {}): any => ({
  id: 'm' + numero, numero, nombre, semestre: 1, creditosQueDA: 5, creditosNecesarios: 0, previasNecesarias: [], esPreviaDe: [],
  cursando: false, usarNotaManual: true, notaManual: null, evaluaciones: [], bloques: [], oportunidadesExamen: 3, tipoNotaManual: 'porcentaje', ...x,
});
const ev = (x: any = {}): any => ({ id: 'e1', tipo: 'simple', nombre: 'Parcial', pesoEnMateria: 100, tipoNota: 'numero', nota: null, notaMaxima: 10, fecha: '2026-03-10', ...x });

const st = () => useStore.getState();
const nombres = (ms: any[]) => ms.map(m => m.nombre);

describe('perfiles', () => {
  let p1 = '', p2 = '';
  beforeEach(async () => {
    require('@react-native-async-storage/async-storage').clear();
    await st().cargar();
    p1 = st().perfilActivoId;
    await st().reemplazarEstado([M(1, 'Algebra'), M(2, 'Beta')], CONFIG_DEFAULT);
    await st().crearPerfil('Otro');
    p2 = st().perfilActivoId;
    await st().cambiarPerfil(p1);
  });
  it('1: borrar el que está en uso acá aunque otra pestaña haya cambiado de perfil', async () => {
    await guardarMeta({ ...(await cargarMeta()), activoId: p2 });
    await st().eliminarPerfil(p1);
    expect([st().perfilActivoId, st().perfiles.map(p => p.id), st().materias.length]).toEqual([p2, [p2], 0]);
  });
  it('1: borrar otro perfil no cambia el que está en uso', async () => {
    await guardarMeta({ ...(await cargarMeta()), activoId: p2 });
    await st().eliminarPerfil(p2);
    expect([st().perfilActivoId, st().materias.length, (await cargarMeta()).activoId]).toEqual([p1, 2, p1]);
  });
  it('4: "Deshacer" después de cambiar de perfil devuelve la materia al suyo', async () => {
    const deshacer = st().eliminarMateria('m1', 1);
    await guardador.vaciar();
    await st().cambiarPerfil(p2);
    deshacer();
    await new Promise(r => setTimeout(r, 50));
    expect(nombres((await cargarPerfilEstado(p1)).materias)).toEqual(['Algebra', 'Beta']);
    expect(st().materias).toEqual([]);
    expect(useAvisos.getState().aviso?.titulo).toMatch(/^Recuperado en/);
    deshacer(); // dos veces no la duplica
    await new Promise(r => setTimeout(r, 50));
    expect((await cargarPerfilEstado(p1)).materias).toHaveLength(2);
  });
  it('4: en el mismo perfil sigue igual, y si el perfil se borró lo dice', async () => {
    st().eliminarMateria('m1', 1)();
    expect(nombres(st().materias)).toEqual(['Algebra', 'Beta']);
    await modificarPerfil('no-existe', e => e);
    expect(useAvisos.getState().aviso?.titulo).toBe('No se pudo deshacer');
  });
  it('13: no quedan dos perfiles con el mismo nombre', async () => {
    await st().crearPerfil('ótro');
    expect(st().perfiles.map(p => p.nombre).slice(1)).toEqual(['Otro', 'ótro 2']);
    await st().renombrarPerfil(p2, 'Otro');
    expect(st().perfiles[1].nombre).toBe('Otro');
    expect(nombreRepetido(' OTRO ', st().perfiles)).toBe(true);
    expect(nombreLibre('x'.repeat(20), [{ id: 'a', nombre: 'x'.repeat(20) }])).toBe('x'.repeat(18) + ' 2');
  });
});

describe('datos con otra forma', () => {
  it('2: las faltas que no se entienden no rompen la pantalla', () => {
    const leer = (faltas: any) => repararMaterias([M(1, 'A', { faltas })])![0].faltas;
    expect(leer('abc')).toEqual([]);
    const buena = { id: 'f', fecha: '2026-03-02', tipo: 'practica' };
    expect(leer([null, { fecha: '2026-02-31' }, buena, { fecha: '2026-03-03', tipo: 'zzz' }]))
      .toEqual([buena, { id: 'm1_f4', fecha: '2026-03-03', tipo: 'teorica' }]);
    const sana = [M(1, 'A', { faltas: [buena], antesDeCursar: { oportunidades: 3, repuestas: 0, notas: '', faltas: [buena] } })];
    expect(repararMaterias(sana)).toBe(sana);
    expect(repararMaterias([M(1, 'A', { antesDeCursar: 5, bloques: 'x' })])![0]).toMatchObject({ antesDeCursar: undefined, bloques: [] });
  });
  it('3: un salón o un nombre que no es texto no rompe el horario', () => {
    const [a] = repararMaterias([M(1, 'A', { cursando: true, evaluaciones: [ev({ salon: 5, nombre: 7, hora: 600 }), ev({ id: 'z', salon: {}, nombre: null })] })])!;
    expect(a.evaluaciones.map((e: any) => [e.nombre, e.salon])).toEqual([['7', '5'], ['', undefined]]);
    expect(() => datosImagenHorario([a], CONFIG_DEFAULT, ['2026-03-10'])).not.toThrow();
  });
  it('5: las horas se leen o se descartan, también en las pruebas de un grupo', () => {
    const horas = (x: any) => { const [e]: any = normalizarEvaluacionesImportadas([ev(x)]); return [e.hora, e.horaFin]; };
    expect(horas({ hora: '08:00', horaFin: '9:30' })).toEqual([480, 570]);
    expect(horas({ hora: 5000 })).toEqual([undefined, undefined]);
    expect(horas({ hora: -30, horaFin: 60 })).toEqual([undefined, undefined]);
    expect(horas({ hora: 600, horaFin: 500 })).toEqual([600, undefined]);
    expect(horas({ hora: 0, horaFin: 1440 })).toEqual([0, 1440]);
    const [g]: any = normalizarEvaluacionesImportadas([{ id: 'g', tipo: 'grupo', nombre: 'G', pesoEnMateria: 20, subEvaluaciones: [{ id: 's', nombre: 'S', nota: null, notaMaxima: 10, tipoNota: 'numero', hora: '25:00' }] } as any]);
    expect(g.subEvaluaciones[0].hora).toBeUndefined();
  });
  it('6: una prueba no vale más de 100', () => {
    const g = (peso: number): any => ({ id: 'g', tipo: 'grupo', nombre: 'G', pesoEnMateria: 20, reparto: 'individual', subEvaluaciones: [{ id: 's', nombre: 'S', nota: 10, notaMaxima: 10, tipoNota: 'numero', peso }] });
    expect(calcularNotaTotal(normalizarEvaluacionesImportadas([g(500)]), CONFIG_DEFAULT)).toBe(20);
    const pesos = (total: number, ...ps: number[]) => (normalizarEvaluacionesImportadas([{ ...g(0), pesoEnMateria: total, subEvaluaciones: ps.map((peso, i) => ({ ...g(peso).subEvaluaciones[0], id: 's' + i })) }])[0] as any).subEvaluaciones.map((s: any) => s.peso);
    expect(pesos(20, 12, 8)).toEqual([12, 8]);
    expect(pesos(20, 5)).toEqual([5]);
    expect(pesos(20, 30, 10)).toEqual([15, 5]);
    expect(pesos(10, 3.33, 3.33, 3.34)).toEqual([3.33, 3.33, 3.34]);
  });
  it('7: un grupo con una sola opción es una previa común', () => {
    const leer = (x: any) => { const m = reconstruirMaterias({ materias: [M(1, 'A'), M(2, 'B'), M(3, 'C', x)] }, 3)[2]; return [m.previasNecesarias, m.previasOpciones]; };
    expect(leer({ previasOpciones: [[1]] })).toEqual([[1], undefined]);
    expect(leer({ previasNecesarias: [1], previasOpciones: [[1], [1, 2]] })[0]).toEqual([1]);
    expect(leer({ previasOpciones: [[1, 2]] })).toEqual([[], [[1, 2]]]);
  });
  it('17: el nombre queda en un renglón y las previas por nombre se siguen encontrando', () => {
    const ms = jsonAMaterias([{ numero: 1, nombre: 'Álgebra\nLineal\t1', semestre: 1 }, { numero: 2, nombre: 'B', semestre: 2, previas: ['Álgebra Lineal 1'] }] as any, 3);
    expect(ms[0].nombre).toBe('Álgebra Lineal 1');
    expect(ms[1].previasNecesarias).toEqual([1]);
    expect(reconstruirMaterias({ materias: [M(1, ' A\n B ')] }, 3)[0].nombre).toBe('A B');
  });
});

describe('textos y cálculos', () => {
  const item = (peso: number): any => ({ id: 'a', nombre: 'a', peso, nota: null, tipoNota: 'numero', notaMaxima: 10 });
  const fila = (peso: number, valor = 0, fijo = false): any => ({ item: item(peso), valor, fijo });
  it('12: el simulador y el análisis dicen lo mismo', () => {
    expect(analizarUmbral(84.6999, 0.3, 85).tipo).toBe('posible');
    expect(completarLoJusto(85, 84.6999, [fila(0.3)]).estado).toBe('ok');
    expect(completarLoJusto(85, 84.69, [fila(0.3)]).estado).toBe('noSeLlega');
    expect(completarLoJusto(85, 84.9999, [fila(0.3)])).toEqual({ valores: [0], estado: 'yaLlega' });
    expect(completarLoJusto(60, 30, [fila(40)])).toEqual({ valores: [7.5], estado: 'ok' });
  });
  it('15: se busca como se ve en la lista', () => {
    const m = { numero: 1, nombre: 'Álgebra Lineal' };
    for (const q of ['1 · Algebra', '1 algebra', '1. lineal algebra', 'algebra', '1']) expect([q, coincideMateria(m, q)]).toEqual([q, true]);
    for (const q of ['2 · Algebra', '1 calculo', '11 algebra']) expect([q, coincideMateria(m, q)]).toEqual([q, false]);
  });
  it('18: "u" delante de "o" y "e" delante de "i"', () => {
    expect([unirConO(['Química', 'Óptica']), unirConO(['A', 'Hormigón']), unirConO(['A', 'B'])]).toEqual(['Química u Óptica', 'A u Hormigón', 'A o B']);
    expect([unirConY(['Física', 'Inglés']), unirConY(['A', 'Historia']), unirConY(['A', 'Hielo']), unirConY(['A', 'B', 'C'])])
      .toEqual(['Física e Inglés', 'A e Historia', 'A y Hielo', 'A, B y C']);
    expect([unirConO([]), unirConY(['A'])]).toEqual(['', 'A']);
  });
  it('19: el tamaño pasa a MB cuando corresponde', () => {
    expect([1024 * 1024 - 1, 1023 * 1024, 1024 * 1024, 10].map(formatearTamano)).toEqual(['≈1,0 MB', '≈1023 KB', '≈1,0 MB', '≈1 KB']);
  });
});

describe('9: Atrás del navegador', () => {
  /** Historial como el del navegador: `go` avisa después. */
  const armar = (inicial: any = null) => {
    const pila = [inicial]; let i = 0; let abiertas = 0; let deja = true;
    const h: any = {
      get state() { return pila[i]; },
      pushState: (e: any) => { pila.splice(++i, pila.length, e); },
      replaceState: (e: any) => { pila[i] = e; },
      go: (n: number) => { i += n; s.alVolver(pila[i]); },
    };
    const s = crearSincronizador(h, () => abiertas, n => { if (deja) { abiertas -= n; s.alNavegar(); } });
    return {
      abrir: () => { abiertas++; s.alNavegar(); }, cerrar: () => { abiertas--; s.alNavegar(); },
      ir: (n: number) => { i += n; s.alVolver(pila[i]); }, trabar: (v: boolean) => { deja = !v; },
      ver: () => [abiertas, i, pila.length], h,
    };
  };
  const tic = () => new Promise(r => setTimeout(r, 5));
  it('Atrás cierra la pantalla, y cerrarla desde la app no deja una entrada de más', async () => {
    const n = armar();
    n.abrir(); expect(n.ver()).toEqual([1, 1, 2]);
    n.ir(-1); await tic(); expect(n.ver().slice(0, 2)).toEqual([0, 0]);
    n.abrir(); n.abrir(); n.cerrar(); expect(n.ver().slice(0, 2)).toEqual([1, 1]);
    n.abrir(); n.ir(-2); await tic(); expect(n.ver().slice(0, 2)).toEqual([0, 0]);
  });
  it('si la pantalla pregunta antes de salir, el siguiente Atrás sigue funcionando', async () => {
    const n = armar();
    n.abrir(); n.trabar(true); n.ir(-1); await tic();
    expect(n.ver().slice(0, 2)).toEqual([1, 1]);
    n.trabar(false); n.ir(-1); await tic();
    expect(n.ver().slice(0, 2)).toEqual([0, 0]);
  });
  it('Adelante no hace nada raro y al recargar se empieza de cero', async () => {
    const n = armar();
    n.abrir(); n.ir(-1); await tic(); n.ir(1); await tic();
    expect(n.ver().slice(0, 2)).toEqual([0, 0]);
    expect(armar({ cursus: 2 }).h.state).toEqual({ cursus: 0 });
  });
});
