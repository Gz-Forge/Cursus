import { sanitizarTema } from '../theme/sanitizarTema';
import { sanitizarConfigImportada } from '../utils/configImport';
import { TemaPersonalizado } from '../types';

const base: TemaPersonalizado = {
  fondo: '#10201a', tarjeta: '#1e3528', texto: '#ffffff',
  textoSecundario: '#b9c7bf', acento: '#5cbf60', borde: '#2b4a39',
};

describe('2.1.6: color "Barras y ventanas" del tema personalizado', () => {
  test('sin elegirlo, las barras usan el fondo del tema (no el gris fijo)', () => {
    expect(sanitizarTema(base).superficie).toBe('#10201a');
  });

  test('si se elige, se usa ese color', () => {
    expect(sanitizarTema({ ...base, superficie: '#1f3a2c' }).superficie).toBe('#1f3a2c');
  });

  test('un valor inválido vuelve al fondo', () => {
    expect(sanitizarTema({ ...base, superficie: 'verde' }).superficie).toBe('#10201a');
  });

  test('se conserva al importar la configuración', () => {
    const { config } = sanitizarConfigImportada({ tema: 'personalizado', temaPersonalizado: { ...base, superficie: '#1f3a2c' } });
    expect((config as any).temaPersonalizado.superficie).toBe('#1f3a2c');
  });
});
