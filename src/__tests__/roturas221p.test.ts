/** Ronda 16 de test-vul. */
import { textoDescuento } from '../utils/periodosExamen';
import { coloresInvalidos, colorSemestre } from '../theme/sanitizarTema';
import { TEMAS_PREARMADOS } from '../theme/temasPrearmados';
import { contraste, rielApagado } from '../theme/contraste';
import { temaOscuro } from '../theme/colors';
import { Materia, TemaPersonalizado } from '../types';

const m = (id: string, oportunidadesExamen: number) => ({ id, nombre: `M${id}`, oportunidadesExamen }) as Materia;
const base = TEMAS_PREARMADOS.find(t => t.id === 'oscuro')!.colores as TemaPersonalizado;

test('R16-1: avisa qué descontó el modo automático', () => {
  expect(textoDescuento([m('1', 3), m('2', 2)], [m('1', 2), m('2', 2)])).toBe('Se descontó 1 oportunidad de examen a: M1.');
  expect(textoDescuento([m('1', 3), m('2', 1)], [m('1', 1), m('2', 0)])).toBe('Se descontó hasta 2 oportunidades de examen a: M1, M2.');
  const muchas = ['1', '2', '3', '4'];
  expect(textoDescuento(muchas.map(i => m(i, 3)), muchas.map(i => m(i, 2)))).toBe('Se descontó 1 oportunidad de examen a 4 materias.');
  expect(textoDescuento([m('1', 3)], [m('1', 3)])).toBe('');
});

test('R16-2: el riel apagado contrasta con la bolita blanca en todos los temas', () => {
  for (const t of TEMAS_PREARMADOS) {
    expect(contraste(rielApagado(t.colores.borde), '#FFFFFF')).toBeGreaterThanOrEqual(1.8);
  }
});

test('R16-6: nombra los colores a medio escribir y acepta los vacíos', () => {
  for (const t of TEMAS_PREARMADOS) expect(coloresInvalidos(t.colores)).toEqual([]);
  expect(coloresInvalidos({ ...base, acentoTexto: '' })).toEqual([]);
  expect(coloresInvalidos({ ...base, texto: '#12', coloresCarrera: { acentoGraficos: '12AB' } })).toEqual(['Texto principal', 'Gráficos de Carrera']);
  expect(coloresInvalidos({ ...base, coloresSemestres: { modo: 'por_semestre', porSemestre: { '2': '#1', '3': '' } } })).toEqual(['Color del semestre 2']);
  // Los que no se usan con el modo elegido no molestan.
  expect(coloresInvalidos({ ...base, coloresSemestres: { modo: 'paleta', colorUnico: '#1' } })).toEqual([]);
});

test('R16-7: el color del semestre se lee sobre el fondo y respeta lo elegido', () => {
  expect(contraste(colorSemestre(undefined, 1, 0, temaOscuro.semestres, '#000000'), '#000000')).toBeGreaterThanOrEqual(3);
  expect(colorSemestre({ modo: 'unico', colorUnico: '#123456' }, 4, 3, temaOscuro.semestres, '#000000')).toBe('#123456');
  expect(colorSemestre({ modo: 'por_semestre', porSemestre: { '4': '#ABCDEF' } }, 4, 0, temaOscuro.semestres, '#000000')).toBe('#ABCDEF');
  expect(colorSemestre({ modo: 'por_semestre', porSemestre: { '4': '#AB' } }, 4, 0, temaOscuro.semestres, '#000000')).toMatch(/^#[0-9A-F]{6}$/i);
});
