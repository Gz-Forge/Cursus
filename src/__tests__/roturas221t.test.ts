import { readFileSync } from 'fs';
import { join } from 'path';
import { ejeDeNotas, moverEnOrden } from '../utils/metricas';
import { filasDeVistaPrevia, parsearCSV, textoImportados } from '../utils/horarioImportExport';
import { esClaro } from '../theme/contraste';
import { temaClaro, temaOscuro } from '../theme/colors';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { conVersion } = require('../../scripts/bump-version.js');
const raiz = join(__dirname, '..', '..');

describe('R20: cambiar la versión', () => {
  const vieja = JSON.parse(readFileSync(join(raiz, 'package.json'), 'utf8')).version;
  it.each([['package.json', 1], ['app.json', 1], ['src-tauri/tauri.conf.json', 1], ['package-lock.json', 2]])('%s', (archivo, veces) => {
    const antes = readFileSync(join(raiz, archivo as string), 'utf8');
    const { texto, count } = conVersion(archivo, antes, vieja, '9.8.7');
    expect(count).toBe(veces);
    expect(texto.split('\n').filter((l: string, i: number) => l !== antes.split('\n')[i])).toHaveLength(veces as number);
    expect(JSON.parse(texto).version ?? JSON.parse(texto).expo.version).toBe('9.8.7');
  });
  it('no toca una dependencia que tiene la misma versión', () => {
    const lock = '{\n  "version": "1.0.0",\n  "packages": {\n    "": {\n      "version": "1.0.0"\n    },\n    "node_modules/x": {\n      "version": "1.0.0"\n    }\n  }\n}';
    const { texto, count } = conVersion('package-lock.json', lock, '1.0.0', '2.0.0');
    expect(count).toBe(2);
    expect(JSON.parse(texto).packages['node_modules/x'].version).toBe('1.0.0');
  });
});

describe('R20: métricas', () => {
  it.each([7, 10, 12, 20, 100, 5, 6, 11, 1])('con nota máxima %s cada marca del eje es entera y llega al máximo', max => {
    const { maxValue, noOfSections } = ejeDeNotas(max);
    expect(maxValue).toBe(max);
    for (let i = 0; i <= noOfSections; i++) expect(Number.isInteger((max * i) / noOfSections)).toBe(true);
  });
  it('mueve en su lista y no pierde ninguna', () => {
    const listas = [['a', 'b', 'c'], ['x', 'y']];
    expect(moverEnOrden(listas, 'c', 'arriba')).toEqual(['a', 'c', 'b', 'x', 'y']);
    expect(moverEnOrden(listas, 'x', 'abajo')).toEqual(['a', 'b', 'c', 'y', 'x']);
    expect(moverEnOrden(listas, 'a', 'arriba')).toBeNull();
    expect(moverEnOrden(listas, 'x', 'arriba')).toBeNull();
    expect(moverEnOrden(listas, 'nada', 'arriba')).toBeNull();
  });
});

describe('R20: importar horarios', () => {
  it('la vista previa muestra toda fila con error', () => {
    const filas = Array.from({ length: 10 }, (_, i) => ({ error: i >= 6 && i <= 8 ? 'mal' : undefined, n: i })) as unknown as ReturnType<typeof parsearCSV>;
    expect(filasDeVistaPrevia(filas).map(f => (f as unknown as { n: number }).n)).toEqual([0, 1, 2, 3, 4, 6, 7, 8]);
    expect(filasDeVistaPrevia([])).toEqual([]);
  });
  it('el aviso dice lo que pasó', () => {
    expect(textoImportados(7, 0, [])).toEqual({ titulo: 'Importado', texto: '7 bloques agregados.' });
    expect(textoImportados(0, 0, []).titulo).toBe('No hay nada nuevo');
    expect(textoImportados(7, 3, []).texto).toContain('3 filas no se importaron porque tenían errores.');
    expect(textoImportados(1, 1, []).texto).toContain('1 fila no se importó porque tenía errores.');
    expect(textoImportados(7, 0, ['Física'], 'En curso').texto).toContain('"En curso"');
    expect(textoImportados(0, 0, ['Física']).texto).not.toContain('Física');
  });
});

it('R20: cada tema dice si es claro', () => {
  expect(esClaro(temaClaro.fondo)).toBe(true);
  expect(esClaro(temaOscuro.fondo)).toBe(false);
});
