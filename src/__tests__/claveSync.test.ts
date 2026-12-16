import { claveValida, generarClave, requisitosClave } from '../utils/claveSync';

test.each([
  ['', false], ['abc123', false], ['12345678', false], ['abcdefgh', false], ['--------', false],
  ['abcdefg1', true], ['ñandúes7', true], ['mi clave 9', true],
])('%p → %p', (clave, ok) => expect(claveValida(clave)).toBe(ok));

test('dice qué falta', () => {
  expect(requisitosClave('abc').map(r => r.cumple)).toEqual([false, true, false]);
});

test('la generada siempre cumple y no usa símbolos confusos', () => {
  for (let i = 0; i < 300; i++) {
    const c = generarClave();
    expect(claveValida(c)).toBe(true);
    expect(c).toMatch(/^[a-z2-9]{10}$/);
    expect(c).not.toMatch(/[lo]/);
  }
});

test('si el azar no da ningún número, vuelve a intentar', () => {
  let n = 0;
  const clave = generarClave(a => a.fill(n++ === 0 ? 0 : 0).map((_, i) => (n > 1 && i === 0 ? 31 : 0)));
  expect(clave).toBe('9aaaaaaaaa');
});
