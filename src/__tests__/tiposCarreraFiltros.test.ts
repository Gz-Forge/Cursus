import {
  carreraAJson, leerCarreraJson, combinarTipos, sanitizarTipos, materiasAJson,
} from '../utils/importExport';
import { encodeCarrera, decodeCarrera } from '../utils/qrPayload';
import { tiposFaltantesDeMaterias } from '../utils/formulario';
import { textoPillFiltro, contarPorEstado, contarPorTipoFormacion } from '../utils/busquedaFiltros';
import type { Materia } from '../types';

const mat = (numero: number, nombre: string, tipoFormacion?: string): Materia => ({
  id: String(numero), numero, nombre, semestre: 1, creditosQueDA: 6, creditosNecesarios: 0,
  previasNecesarias: [], esPreviaDe: [], tipoFormacion,
} as unknown as Materia);

describe('archivo de carrera con tipos de formación', () => {
  const materias = [mat(1, 'A', 'Básica'), mat(2, 'B', 'Optativa')];
  const tipos = ['Optativa', 'Sin materias', 'Básica'];

  it('ida y vuelta conserva tipo sin materias y orden', () => {
    const json = JSON.parse(JSON.stringify(carreraAJson(materias, tipos)));
    expect(json.cursus_carrera).toBe(1);
    const leido = leerCarreraJson(json)!;
    expect(leido.tipos).toEqual(tipos);
    expect(leido.materias).toHaveLength(2);
  });

  it('el array viejo sigue funcionando', () => {
    const viejo = materiasAJson(materias);
    expect(leerCarreraJson(viejo)).toEqual({ materias: viejo, tipos: [] });
  });

  it('rechaza formatos desconocidos', () => {
    expect(leerCarreraJson({ foo: 1 })).toBeNull();
    expect(leerCarreraJson('x')).toBeNull();
  });

  it('sanitiza tipos', () => {
    const raros = [' A ', 'a', 'Á', 5, '', '   ', 'x'.repeat(300), ...Array.from({ length: 80 }, (_, i) => `T${i}`)];
    const r = sanitizarTipos(raros);
    expect(r[0]).toBe('A');
    expect(r).toHaveLength(50);
    expect(r[1].length).toBe(100);
  });
});

describe('QR de carrera con tipos', () => {
  it('ida y vuelta conserva tipo sin materias y orden', () => {
    const materias = materiasAJson([mat(1, 'A', 'Básica')]);
    const { materias: m, tipos } = decodeCarrera(encodeCarrera(materias, ['Z', 'Vacío', 'Básica']));
    expect(tipos).toEqual(['Z', 'Vacío', 'Básica']);
    expect(m[0].tipo_formacion).toBe('Básica');
  });

  it('acepta el payload viejo (array)', () => {
    const LZString = require('lz-string');
    const viejo = LZString.compressToBase64(JSON.stringify([{ s: 1, nm: 'A', tf: 'Básica' }]));
    const r = decodeCarrera(viejo);
    expect(r.tipos).toEqual([]);
    expect(r.materias[0].nombre).toBe('A');
  });
});

describe('combinarTipos', () => {
  it('no repite con mayúsculas ni acentos distintos', () => {
    const r = combinarTipos(['Básica'], ['BASICA', 'Optativa'], [{ tipo_formacion: 'optativa' }, { tipo_formacion: 'Nueva' }]);
    expect(r).toEqual(['Básica', 'Optativa', 'Nueva']);
  });
  it('respeta el tope de 50', () => {
    const existentes = Array.from({ length: 49 }, (_, i) => `E${i}`);
    expect(combinarTipos(existentes, ['A', 'B'], [])).toHaveLength(50);
  });
});

describe('tiposFaltantesDeMaterias', () => {
  it('orden de primera aparición, ignora vacíos y repetidos', () => {
    const r = tiposFaltantesDeMaterias(
      [{ tipoFormacion: 'Zeta' }, { tipoFormacion: '' }, {}, { tipoFormacion: 'ZETA' }, { tipoFormacion: 'Alfa' }, { tipoFormacion: 'básica' }],
      ['Básica'],
    );
    expect(r).toEqual(['Zeta', 'Alfa']);
  });
  it('vacío si no falta ninguno', () => {
    expect(tiposFaltantesDeMaterias([{ tipoFormacion: 'A' }], ['a'])).toEqual([]);
  });
});

describe('filtros de Búsqueda', () => {
  it('texto del pill', () => {
    expect(textoPillFiltro('Estado', [])).toBe('Estado: Todos');
    expect(textoPillFiltro('Estado', ['cursando'], x => x.toUpperCase())).toBe('Estado: CURSANDO');
    expect(textoPillFiltro('Tipo', ['A', 'B', 'C'])).toBe('Tipo: 3');
  });
  it('conteos', () => {
    expect(contarPorEstado(['a', 'b', 'a'])).toEqual({ a: 2, b: 1 });
    expect(contarPorTipoFormacion([{ tipoFormacion: 'X' }, {}, { tipoFormacion: 'X' }])).toEqual({ X: 2 });
  });
});
