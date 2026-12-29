/** Ronda 29 de test-vul (2.2.1). */
import { readFileSync } from 'fs';
import { join } from 'path';
import { horaMovida } from '../utils/horarioLayout';
import { rangoDeTexto } from '../utils/calendario';

const fuente = (r: string) => readFileSync(join(__dirname, '..', r), 'utf8').replace(/\r\n/g, '\n');

test('R29-1 a 4: sin moverla de verdad, la hora queda como estaba', () => {
  for (const h of [487, 602, 607, 727, 1439]) for (const d of [0, 1, -1, 7, -7]) expect(horaMovida(h, h + d)).toBe(h);
});

test('R29-1 a 4: al moverla se sigue ajustando de a 15 minutos', () => {
  expect(horaMovida(607, 607 + 60)).toBe(660);
  expect(horaMovida(600, 615)).toBe(615);
  expect(horaMovida(600, 608)).toBe(615);
  expect(horaMovida(607, 599)).toBe(600);
});

test('R29-1 a 4: Horarios no redondea por su cuenta en ningún camino', () => {
  const s = fuente('screens/HorarioScreen.tsx');
  expect(s).not.toContain('ajustarAPaso(');
  expect(s.match(/&& seEstiro\(draft\)/g)).toHaveLength(3);
});

test('R29-5: un año de dos cifras es de este siglo', () => {
  expect(rangoDeTexto('01/01/27', '31/01/27', '2026-12-29')).toEqual({ desde: '2027-01-01', hasta: '2027-01-31' });
  expect(rangoDeTexto('01/12/26', '15/01', '2026-12-29')).toEqual({ desde: '2026-12-01', hasta: '2027-01-15' });
  // A medio escribir "2027" todavía no cuenta.
  expect(rangoDeTexto('01/02/20', '', '2026-12-29').desde).toBe('2026-02-01');
  expect(rangoDeTexto('01/02/202', '', '2026-12-29').desde).toBe('2026-02-01');
});

test('R29-6 a 9: las casillas y filas dicen su estado al lector de pantalla', () => {
  const h = fuente('screens/HorarioScreen.tsx');
  expect(h).toContain('estadoA11y({ checked: !oculto })');
  expect(h).toContain('estadoA11y({ checked: !config.horarioFiltroOcultarEvaluaciones })');
  expect(h).toContain('estadoA11y({ checked: importMateriasSelec.has(m.id) })');
  expect(fuente('screens/CarreraScreen.tsx')).toContain('estadoA11y({ checked: !oculto })');
  expect(fuente('screens/MetricsScreen.tsx')).toContain('estadoA11y({ expanded: abierta })');
});
