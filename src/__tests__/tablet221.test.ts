import { etiquetasEje, ejeDeNotas } from '../utils/metricas';
import { esTablet } from '../utils/anchoPantalla';

test('los números del eje van de 0 al máximo del propio gráfico', () => {
  expect(etiquetasEje(10, 5)).toEqual(['0', '2', '4', '6', '8', '10']);
  expect(etiquetasEje(1, 1)).toEqual(['0', '1']);
  const { maxValue, noOfSections } = ejeDeNotas(12);
  expect(etiquetasEje(maxValue, noOfSections)).toEqual(['0', '3', '6', '9', '12']);
});

test('tablet se decide por el lado corto, esté acostada o parada', () => {
  expect(esTablet(1280, 800)).toBe(true);
  expect(esTablet(800, 1280)).toBe(true);
  expect(esTablet(915, 412)).toBe(false);
});
