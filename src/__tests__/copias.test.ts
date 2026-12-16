import {
  AlmacenCopias, ArchivoCopia, construirCopia, debeCopiar, fechaUltimaRegular, firmaCopia, guardarCopia,
  idCopia, idsABorrar, leerCopia, listarCopias, nombreArchivo, totalMaterias,
} from '../utils/copias';
import { leerExportacionCompleta } from '../utils/importCompleto';
import { sanitizarAjustes, textoFrecuencia } from '../utils/copiasAjustes';

jest.mock('../utils/storage', () => ({ storage: { getItem: jest.fn(), setItem: jest.fn() } }));

const materia = (id: string): any => ({
  id, numero: 1, nombre: `Materia ${id}`, semestre: 1, creditosQueDA: 6, creditosNecesarios: 0,
  previasNecesarias: [], esPreviaDe: [], cursando: false, usarNotaManual: false, notaManual: null,
  tipoNotaManual: 'numero', evaluaciones: [], oportunidadesExamen: 3,
});

const armar = (ids: string[], ahora = 1_000_000_000_000, motivo: any = 'manual') => construirCopia({
  perfiles: [{ id: 'p1', nombre: 'Uno' }], activoId: 'p1', motivo, app: '9.9.9', ahora,
  estadoDe: async () => ({ materias: ids.map(materia), config: { notaMaxima: 12 } as any, modificadoEn: ahora }),
});

function memoria(): AlmacenCopias & { datos: Map<string, string> } {
  const datos = new Map<string, string>();
  return {
    datos,
    listar: async () => [...datos.keys()],
    leer: async id => datos.get(id) ?? null,
    escribir: async (id, t) => { datos.set(id, t); },
    borrar: async id => { datos.delete(id); },
  };
}

describe('archivo de copia', () => {
  test('ida y vuelta sin perder datos', async () => {
    const a = await armar(['a', 'b']);
    expect(leerCopia(JSON.stringify(a))).toEqual(a);
    expect(totalMaterias(a)).toBe(2);
  });

  test('"Cargar datos" también lo puede importar', async () => {
    const a = JSON.parse(JSON.stringify(await armar(['a'])));
    const perfiles = leerExportacionCompleta(a, 3);
    expect(perfiles.map(p => p.nombre)).toEqual(['Uno']);
    expect(perfiles[0].materias[0].nombre).toBe('Materia a');
  });

  test.each([null, '', '{', '[]', '{"version":2}', '{"version":2,"copia":{"version":1},"perfiles":[{"id":"p1"}]}'])(
    'texto dañado %p → null', t => expect(leerCopia(t)).toBeNull());

  test('la firma no cambia con la fecha ni el motivo, sí con los datos', async () => {
    const a = await armar(['a'], 1_000_000_000_000, 'manual');
    const b = await armar(['a'], 2_000_000_000_000, 'automatica');
    expect(firmaCopia(a)).toBe(firmaCopia(b));
    expect(firmaCopia(a)).not.toBe(firmaCopia(await armar(['a', 'b'])));
  });

  test('nombre del archivo', () => {
    expect(nombreArchivo(new Date(2026, 11, 6, 9, 5))).toBe('cursus-copia-2026-12-06-0905.json');
  });
});

describe('frecuencia', () => {
  const t = (d: number, h: number) => new Date(2026, 11, d, h).getTime();
  test('desactivada nunca copia', () => expect(debeCopiar(0, null, t(1, 9))).toBe(false));
  test('sin copias previas copia', () => expect(debeCopiar(7, null, t(1, 9))).toBe(true));
  test('cuenta días de calendario, no horas', () => {
    expect(debeCopiar(1, t(1, 9), t(2, 8))).toBe(true);
    expect(debeCopiar(1, t(1, 9), t(1, 23))).toBe(false);
  });
  test('cada 3 días', () => {
    expect(debeCopiar(3, t(1, 9), t(3, 23))).toBe(false);
    expect(debeCopiar(3, t(1, 9), t(4, 0))).toBe(true);
  });
  test('si el reloj se atrasó, copia', () => expect(debeCopiar(30, t(10, 9), t(5, 9))).toBe(true));
  test('textos y límites de los ajustes', () => {
    expect(textoFrecuencia(3)).toBe('Cada 3 días');
    expect(textoFrecuencia(10)).toBe('Cada 10 días');
    expect(sanitizarAjustes({ frecuenciaDias: -4, conservar: 99 })).toMatchObject({ frecuenciaDias: 0, conservar: 20 });
    expect(sanitizarAjustes(null)).toMatchObject({ frecuenciaDias: 3, conservar: 5, carpeta: null });
  });
});

describe('limpieza', () => {
  const base = 1_700_000_000_000;
  test('conserva N regulares; las previas se cuentan aparte', () => {
    const reg = [1, 2, 3, 4].map(n => idCopia(base + n, 'automatica'));
    const prev = [11, 12, 13, 14, 15, 16].map(n => idCopia(base + n, 'importar'));
    expect(idsABorrar([...reg, ...prev], 3).sort()).toEqual([reg[0], prev[0]].sort());
  });
  test('no toca archivos que no reconoce', () => {
    expect(idsABorrar(['otro', 'x_y', ...[1, 2].map(n => idCopia(base + n, 'manual'))], 1)).toEqual([idCopia(base + 1, 'manual')]);
  });
  test('una copia previa no cuenta como última copia', () => {
    expect(fechaUltimaRegular([idCopia(base + 9, 'borrar'), idCopia(base, 'manual')])).toBe(base);
  });
  test('guardarCopia verifica y después limpia', async () => {
    const m = memoria();
    for (let i = 0; i < 5; i++) await guardarCopia(m, await armar(['a']), base + i, 3);
    expect([...m.datos.keys()]).toEqual([2, 3, 4].map(n => idCopia(base + n, 'manual')));
  });
  test('si la escritura sale mal, falla y no borra ninguna anterior', async () => {
    const m = memoria();
    for (let i = 0; i < 3; i++) await guardarCopia(m, await armar(['a']), base + i, 3);
    m.escribir = async (id, texto) => { m.datos.set(id, texto.slice(0, 20)); };
    await expect(guardarCopia(m, await armar(['b']), base + 9, 3)).rejects.toThrow('verificar');
    expect(m.datos.size).toBe(3);
  });
  test('la lista marca las dañadas', async () => {
    const m = memoria();
    await guardarCopia(m, await armar(['a', 'b']), base, 3);
    m.datos.set(idCopia(base + 1, 'automatica'), '{');
    expect((await listarCopias(m)).map(c => [c.motivo, c.sana, c.materias])).toEqual([['automatica', false, 0], ['manual', true, 2]]);
  });
});
