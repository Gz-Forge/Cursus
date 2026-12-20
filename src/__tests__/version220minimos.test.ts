import { CONFIG_DEFAULT } from '../store/useStore';
import { Config, Materia } from '../types';
import { materiasDisponibles } from '../utils/calculos';
import { salidaDeCrear, tiposFaltantesDeMaterias } from '../utils/formulario';
import { combinarConfig, reconstruirMaterias } from '../utils/importCompleto';
import { carreraAJson, combinarTipos, jsonAMaterias, MateriaJson, mergeImportar, previsualizarImportacion } from '../utils/importExport';
import { avisoSinTipo, cambiarTipoEnMateria, creditosPorTipo, evaluarMinimos, limpiarMinimos, textoFaltan, textoTipos } from '../utils/minimosTipo';
import { faltanRequisitos, requisitosFaltantes } from '../utils/previas';
import { decodeCarrera, encodeCarrera } from '../utils/qrPayload';

const config: Config = { ...CONFIG_DEFAULT };
const mat = (numero: number, nombre: string, extra: Partial<Materia> = {}): Materia => ({
  id: `m${numero}`, numero, nombre, semestre: numero, creditosQueDA: 10, creditosNecesarios: 0,
  previasNecesarias: [], esPreviaDe: [], cursando: false, usarNotaManual: false, notaManual: null,
  tipoNotaManual: 'numero', evaluaciones: [], oportunidadesExamen: 3, ...extra,
});
const ok = { usarNotaManual: true, notaManual: 100 };
const estado = (m: Materia) => (m.usarNotaManual ? 'exonerado' as const : 'por_cursar' as const);
const minimos = [{ creditos: 20, tipos: ['Matemática', 'Física'] }];
const pasantia = (extra: Partial<Materia> = {}) => mat(9, 'Pasantía', { creditosPorTipo: minimos, ...extra });

describe('regla: el total y todos los mínimos', () => {
  const disponible = (...l: Materia[]) => materiasDisponibles([...l, pasantia()], config).includes(9);
  it('suma los tipos pedidos e ignora los demás', () => {
    const mate = mat(1, 'A', { ...ok, tipoFormacion: 'Matemática' });
    expect(disponible(mate)).toBe(false);
    expect(disponible(mate, mat(2, 'B', { ...ok, tipoFormacion: 'Otra', creditosQueDA: 90 }))).toBe(false);
    expect(disponible(mate, mat(2, 'B', { tipoFormacion: 'Física' }))).toBe(false); // sin salvar
    expect(disponible(mate, mat(2, 'B', { ...ok, tipoFormacion: 'Física' }))).toBe(true);
    expect(disponible(mate, mat(2, 'B', { ...ok, tipoFormacion: ' fisica ' }))).toBe(true); // sin tilde ni mayúscula
  });

  it('con dos mínimos hay que llegar a los dos, y el total sigue valiendo', () => {
    const dos = [{ creditos: 10, tipos: ['X'] }, { creditos: 10, tipos: ['Y'] }];
    const x = mat(1, 'A', { ...ok, tipoFormacion: 'X' });
    const y = mat(2, 'B', { ...ok, tipoFormacion: 'Y' });
    const con = (l: Materia[], creditosNecesarios = 0) =>
      materiasDisponibles([...l, pasantia({ creditosPorTipo: dos, creditosNecesarios })], config).includes(9);
    expect([con([x]), con([y]), con([x, y]), con([x, y], 21)]).toEqual([false, false, true, false]);
  });

  it('el aviso dice cuánto falta y cuántas materias no tienen tipo', () => {
    const l = [mat(1, 'A', { ...ok, tipoFormacion: 'Física' }), mat(2, 'B', ok), mat(3, 'C', { ...ok, creditosQueDA: 0 })];
    const r = requisitosFaltantes(pasantia(), l, estado, 20, true);
    expect(faltanRequisitos(r)).toBe(true);
    expect(r.minimos).toEqual([{ ...minimos[0], tenes: 10, faltan: 10 }]);
    expect(r.sinTipo).toBe(1);
    expect(textoFaltan(r.minimos![0])).toBe('Faltan 10 créditos de Matemática o Física');
    expect(requisitosFaltantes(mat(9, 'Z'), l, estado, 0, true)).toEqual({ previas: [], creditosFaltan: 0 });
  });

  it('un tipo repetido en el mínimo no suma dos veces', () => {
    const c = creditosPorTipo([mat(1, 'A', { ...ok, tipoFormacion: 'Física' })], estado);
    expect(evaluarMinimos([{ creditos: 20, tipos: ['Física', 'fisica'] }], c)[0].tenes).toBe(10);
  });

  it('textos', () => {
    expect(textoTipos(['A', 'B', 'C', 'D'], 2)).toBe('A, B o 2 tipos más');
    expect(textoTipos(['A', 'B', 'C'], 2)).toBe('A, B o C');
    expect(textoFaltan({ faltan: 1, tipos: ['A'] })).toBe('Falta 1 crédito de A');
    expect(textoFaltan({ faltan: 1.5, tipos: ['A'] })).toBe('Faltan 1,5 créditos de A');
    expect([avisoSinTipo(0), avisoSinTipo(1)]).toEqual(['', 'Tenés 1 materia salvada sin tipo de formación, que no se cuenta.']);
  });
});

describe('renombrar y borrar tipos', () => {
  const m = pasantia({ tipoFormacion: 'Física' });
  it('renombra en la materia y en los mínimos', () => {
    const r = cambiarTipoEnMateria(m, 'Física', 'Física general');
    expect([r.tipoFormacion, r.creditosPorTipo![0].tipos]).toEqual(['Física general', ['Matemática', 'Física general']]);
  });
  it('al borrar lo saca, y el mínimo sin tipos desaparece', () => {
    const sin = cambiarTipoEnMateria(m, 'Física', undefined);
    expect([sin.tipoFormacion, sin.creditosPorTipo]).toEqual([undefined, [{ creditos: 20, tipos: ['Matemática'] }]]);
    expect(cambiarTipoEnMateria(sin, 'Matemática', undefined).creditosPorTipo).toBeUndefined();
  });
  it('si no lo usa, es la misma materia', () => expect(cambiarTipoEnMateria(m, 'Química', 'Q')).toBe(m));
});

describe('archivos y QR', () => {
  const lista = [mat(1, 'A', { tipoFormacion: 'Física' }), { ...pasantia(), numero: 2 }];
  it('ida y vuelta por archivo y por QR', () => {
    const json = JSON.parse(JSON.stringify(carreraAJson(lista, ['Física']))).materias as MateriaJson[];
    expect(json[1].creditos_por_tipo).toEqual(minimos);
    expect('creditos_por_tipo' in json[0]).toBe(false);
    for (const l of [json, decodeCarrera(encodeCarrera(json)).materias]) {
      const r = jsonAMaterias(l, 3);
      expect(r.map(x => x.creditosPorTipo)).toEqual([undefined, minimos]);
    }
  });

  it('actualizar: sin el campo se conserva, vacío lo borra, y se ve como cambio', () => {
    const con = (extra: Partial<MateriaJson>) => [{ nombre: 'Pasantía', semestre: 9, ...extra }];
    const de = (j: MateriaJson[]) => mergeImportar(lista, j, 'actualizar', 3).find(x => x.nombre === 'Pasantía')!.creditosPorTipo;
    expect(de(con({}))).toEqual(minimos);
    expect(de(con({ creditos_por_tipo: [] }))).toBeUndefined();
    expect(previsualizarImportacion(lista, con({}), 'actualizar', 3).cambian).toEqual([]);
    expect(previsualizarImportacion(lista, con({ creditos_por_tipo: [{ creditos: 21, tipos: ['Física', 'Matemática'] }] }), 'actualizar', 3).cambian).toEqual(['Pasantía']);
    expect(previsualizarImportacion(lista, con({ creditos_por_tipo: [{ creditos: 20, tipos: ['Física', 'Matemática'] }] }), 'actualizar', 3).cambian).toEqual([]);
  });

  it('rechaza un campo mal escrito y limpia lo que no sirve', () => {
    const malo = (v: any) => () => mergeImportar([], [{ nombre: 'A', semestre: 1, creditos_por_tipo: v }], 'reemplazar', 3);
    expect(malo('x')).toThrow('creditos_por_tipo');
    expect(malo([null])).toThrow('creditos_por_tipo');
    expect(malo([{ creditos: '3', tipos: ['X'] }])).toThrow('creditos_por_tipo');
    expect(limpiarMinimos([null, 5, { creditos: 0, tipos: ['X'] }, { creditos: 5, tipos: [' '] }, { creditos: 5, tipos: [' X ', 'x', 3] }]))
      .toEqual([{ creditos: 5, tipos: ['X'] }]);
    expect(limpiarMinimos([])).toBeUndefined();
  });

  it('copia completa: se valida al restaurar', () => {
    const leer = (creditosPorTipo: any) => reconstruirMaterias({ materias: [{ ...pasantia(), creditosPorTipo }] }, 3)[0].creditosPorTipo;
    expect(leer(minimos)).toEqual(minimos);
    expect(leer('roto')).toBeUndefined();
  });

  it('los tipos que solo aparecen en un mínimo se suman a Ajustes', () => {
    expect(combinarTipos(['Física'], [], [{ creditos_por_tipo: minimos }])).toEqual(['Física', 'Matemática']);
    expect(combinarConfig({ ...config, tiposFormacion: [] }, { materias: [pasantia()] }).tiposFormacion).toEqual(['Matemática', 'Física']);
    expect(tiposFaltantesDeMaterias([pasantia()], ['Física'])).toEqual(['Matemática']);
  });
});

it('cargar solo un mínimo en Crear materia cuenta como haber empezado', () => {
  expect(salidaDeCrear(pasantia({ nombre: '' }), ['Nombre'])).toBe('faltan');
});
