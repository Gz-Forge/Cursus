import { acercamientoAlLeer, acercamientoBusqueda, valorZoom } from '../utils/zoomQr';

test('la búsqueda empieza sin zoom, va y vuelve', () => {
  expect([0, 1, 2, 3, 4, 5, 6].map(acercamientoBusqueda)).toEqual([1, 1.4, 1.9, 2.5, 1.9, 1.4, 1]);
});

test('al leer, no se mueve si el tamaño está bien', () => {
  expect(acercamientoAlLeer(1.4, 0.5)).toBe(1.4);
});

test('al leer, acerca si el QR se ve chico y aleja si no entra, con límites', () => {
  expect(acercamientoAlLeer(1, 0.25)).toBeCloseTo(2.2);
  expect(acercamientoAlLeer(2.5, 0.95)).toBeCloseTo(1.447, 2);
  expect(acercamientoAlLeer(2, 0.05)).toBe(3);
  expect(acercamientoAlLeer(1, 0.9)).toBe(1);
});

test('medidas sin sentido no cambian nada', () => {
  for (const m of [0, NaN, 5]) expect(acercamientoAlLeer(1.9, m)).toBe(1.9);
});

test('Android usa el máximo real de la cámara; sin ese dato no hace zoom', () => {
  expect(valorZoom(2, 'android', 8)).toBe(0.25);
  expect(valorZoom(2, 'android', 1)).toBe(0);
  expect(valorZoom(1, 'ios', 1)).toBe(0);
  expect(valorZoom(2.5, 'ios', 1)).toBeCloseTo(0.199, 2);
});
