/** Ronda 15 de test-vul (emulador Android). */
import { altoAsa, zonaToque } from '../utils/horarioSelector';
import { contraste, legibleSobre, naranjaAviso } from '../theme/contraste';
import { temaClaro, temaOscuro } from '../theme/colors';

describe('Ronda 15', () => {
  it('una clase corta se puede mover desde el medio en el selector de hora', () => {
    for (const pxMin of [0.2, 0.36, 0.6, 1.5]) {
      for (const dur of [15, 30, 60, 120]) {
        expect(zonaToque(600 + dur / 2, 600, 600 + dur, pxMin)).toBe('cuerpo');
        expect(zonaToque(600, 600, 600 + dur, pxMin)).toBe('inicio');
        expect(zonaToque(600 + dur, 600, 600 + dur, pxMin)).toBe('fin');
      }
    }
  });
  it('los bordes se agarran también desde afuera, y lejos es afuera', () => {
    expect(zonaToque(590, 600, 660, 0.5)).toBe('inicio');
    expect(zonaToque(670, 600, 660, 0.5)).toBe('fin');
    expect(zonaToque(400, 600, 660, 0.5)).toBe('afuera');
    expect(zonaToque(900, 600, 660, 0.5)).toBe('afuera');
  });
  it('los bordes para estirar dejan lugar para mover el bloque', () => {
    for (let alto = 12; alto <= 400; alto++) {
      const medio = alto - altoAsa(alto, 'arriba') - altoAsa(alto, 'abajo');
      expect(medio).toBeGreaterThanOrEqual(alto / 3);
      expect(altoAsa(alto, 'abajo')).toBeGreaterThan(0);
    }
    expect(altoAsa(18, 'arriba')).toBe(0);
    expect(altoAsa(75, 'arriba')).toBe(16);
  });
  it('los avisos naranjas se leen sobre los dos temas', () => {
    for (const t of [temaClaro, temaOscuro]) {
      for (const fondo of [t.fondo, t.superficie, t.tarjeta]) expect(contraste(naranjaAviso(fondo), fondo)).toBeGreaterThanOrEqual(4.5);
    }
    expect(naranjaAviso(temaOscuro.tarjeta)).toBe('#FF9800');
    expect(contraste(legibleSobre('#FF9800', '#FFFFFF'), '#FFFFFF')).toBeLessThan(4.5); // el mínimo de siempre no cambió
  });
});
