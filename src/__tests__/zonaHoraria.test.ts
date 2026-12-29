/** R22-13: cambiar la zona horaria con la app abierta. */
import { cambioLaZona, fechaLocal, medirDesfase } from '../utils/zonaHoraria';
import { hoyIso } from '../utils/calendario';
import { plazoVencido } from '../utils/plazoExamen';

const Original = Intl.DateTimeFormat;
/** Imita a Android: el sistema ya está en `zona`, y el motor de JavaScript sigue en la de antes. */
function sistemaEn(zona: string | null) {
  (Intl as any).DateTimeFormat = zona === null ? Original
    : function (l: string, o: object) { return new Original(l, { ...o, timeZone: zona }); };
}

beforeEach(() => { jest.useFakeTimers().setSystemTime(Date.UTC(2026, 11, 29, 18, 10)); });
afterEach(() => { sistemaEn(null); cambioLaZona(); jest.useRealTimers(); });

test.each([
  ['Pacific/Auckland', '2026-12-30', 7, 10],
  ['Pacific/Honolulu', '2026-12-29', 8, 10],
  ['Asia/Kolkata', '2026-12-29', 23, 40],
  ['America/Montevideo', '2026-12-29', 15, 10],
])('R22-13: en %s hoy es %s', (zona, dia, hora, min) => {
  sistemaEn(zona);
  cambioLaZona();
  expect(hoyIso()).toBe(dia);
  expect([fechaLocal().getHours(), fechaLocal().getMinutes()]).toEqual([hora, min]);
});

test('R22-13: avisa solo cuando cambia', () => {
  sistemaEn('Pacific/Auckland'); cambioLaZona();
  expect(cambioLaZona()).toBe(false);
  sistemaEn('Pacific/Honolulu');
  expect(cambioLaZona()).toBe(true);
  expect(cambioLaZona()).toBe(false);
});

test('R22-13: el plazo de examen usa el día de la zona nueva', () => {
  const m = { fechaInicioPlazo: '2025-12-29' }, c = { plazoExamenAnios: 1 };
  sistemaEn('Pacific/Honolulu'); cambioLaZona();
  expect(plazoVencido(m, c)).toBe(false);
  sistemaEn('Pacific/Auckland'); cambioLaZona();
  expect(plazoVencido(m, c)).toBe(true);
});

test('sin formateador de fechas queda la hora del motor', () => {
  (Intl as any).DateTimeFormat = function () { throw new Error('no hay'); };
  expect(medirDesfase()).toBe(0);
});
