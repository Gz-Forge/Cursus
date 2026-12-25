/** Correcciones de la ronda 12 y R11-8 (ver Registro_test-vul.md). */
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
import { readFileSync } from 'fs';
import { CONFIG_DEFAULT } from '../store/useStore';
import { contar, creditosTxt } from '../utils/cantidad';
import { horariosOcupados } from '../utils/horarioSelector';
import { bloquesDeFilas, parsearCSV } from '../utils/horarioImportExport';
import { datosImagenHorario } from '../utils/imagenHorario';
import { reconstruirMaterias, resumenConfig } from '../utils/importCompleto';
import { textoOportunidades } from '../utils/oportunidades';
import { proximoPeriodo } from '../utils/periodosExamen';
import { codificarEvaluacionesQr, entraEnQr } from '../utils/qrPayload';

const QR = require('qrcode');
const M = (n: number, o: any = {}): any => ({
  id: 'm' + n, numero: n, nombre: 'Materia ' + n, semestre: 1, creditosQueDA: 6, creditosNecesarios: 0, previasNecesarias: [], esPreviaDe: [],
  cursando: false, usarNotaManual: false, notaManual: null, tipoNotaManual: 'porcentaje', evaluaciones: [], oportunidadesExamen: 3, bloques: [], faltas: [], ...o,
});
const E = (i: number, o: any = {}): any => ({ id: 'k' + ((i * 7919) % 46656).toString(36) + i, tipo: 'simple', nombre: 'Entrega ' + i, pesoEnMateria: 2, tipoNota: 'numero', nota: i % 12, notaMaxima: 12, ...o });

describe('R12-1: un QR al que no le entran los datos', () => {
  it('lo que se dibuja siempre entra', () => {
    for (const n of [1, 10, 25, 30, 35, 40, 50]) {
      const s = codificarEvaluacionesQr(Array.from({ length: n }, (_, i) => E(i, { fecha: `2026-0${1 + (i % 9)}-1${i % 10}`, hora: 480 + i * 13 })))!;
      if (entraEnQr(s)) expect(() => QR.create(s, { errorCorrectionLevel: 'L' })).not.toThrow();
      else expect(() => QR.create(s, { errorCorrectionLevel: 'L' })).toThrow();
    }
  });
  it('justo en el límite, también con tildes', () => {
    expect([entraEnQr('a'.repeat(2953)), entraEnQr('a'.repeat(2954)), entraEnQr('ñ'.repeat(2000))]).toEqual([true, false, false]);
    expect(() => QR.create('a'.repeat(2953), { errorCorrectionLevel: 'L' })).not.toThrow();
    expect(() => QR.create('a'.repeat(2954), { errorCorrectionLevel: 'L' })).toThrow();
  });
});

describe('R12-2 y R12-3: archivos completos', () => {
  const viejo = (numero: number, semestre: number, creditos_da: number) => ({ nombre: 'Electiva', numero, semestre, creditos_da });
  it('dos materias con el mismo nombre en el formato viejo', () => {
    const horarios = [{ materia: M(1, { nombre: 'Electiva', semestre: 2, creditosQueDA: 5, cursando: true }) }];
    const ver = (p: any) => reconstruirMaterias(p, 3).map(m => [m.numero, m.semestre, m.creditosQueDA, m.cursando]);
    expect(ver({ materias: [viejo(1, 2, 5), viejo(2, 4, 8)], horarios })).toEqual([[1, 2, 5, true], [2, 4, 8, false]]);
    expect(ver({ materias: [viejo(1, 2, 5), viejo(2, 4, 8)], horarios: [{ materia: { ...horarios[0].materia, id: 'm2', numero: 2, semestre: 4, creditosQueDA: 8 } }] })).toEqual([[1, 2, 5, false], [2, 4, 8, true]]);
    // Con un nombre único alcanza el nombre, aunque el número no coincida.
    expect(ver({ materias: [viejo(7, 2, 5)], horarios })).toEqual([[1, 2, 5, true]]);
  });
  it('a la primera, a otra o a todas les falta un dato', () => {
    const { evaluaciones, ...sin } = M(1);
    const con = M(2, { usarNotaManual: true, notaManual: 90, creditosQueDA: 9 });
    const { evaluaciones: _e, ...conSin } = con;
    for (const materias of [[sin, con], [con, sin], [sin, conSin]]) {
      const m = reconstruirMaterias({ materias }, 3).find(x => x.numero === 2)!;
      expect([m.notaManual, m.creditosQueDA, m.evaluaciones]).toEqual([90, 9, []]);
    }
  });
});

it('R12-4: el salón de una fila importada llega a la clase', () => {
  expect(bloquesDeFilas(parsearCSV('05/01/2027\t08:00\t10:00\tTeorica\tAula 12'))[0].salon).toBe('Aula 12');
  const codigo = readFileSync('src/screens/HorarioScreen.tsx', 'utf8');
  expect(codigo.match(/bloquesDeFilas\(importFilas\)/g)).toHaveLength(2);
});

it('R12-5: el examen de una materia que ya no se cursa ocupa; sus clases no', () => {
  const m = M(1, { evaluaciones: [E(1, { fecha: '2026-12-23', hora: 600 })], bloques: [{ id: 'b', fecha: '2026-12-23', horaInicio: 480, horaFin: 540, tipo: 'teorica' }] });
  expect(horariosOcupados([m], '2026-12-23')).toEqual([{ inicio: 600, fin: 660 }]);
  expect(horariosOcupados([{ ...m, cursando: true }], '2026-12-23')).toHaveLength(2);
  expect(horariosOcupados([m], '2026-12-23', m.evaluaciones[0].id)).toEqual([]);
});

it('R12-7: en pleno período dice que está en curso', () => {
  const c: any = { ...CONFIG_DEFAULT, examenRepetirCiclo: true, periodosExamen: [{ inicio: '20-12', fin: '10-01' }, { inicio: '01-07', fin: '20-07' }] };
  const t = (hoy: string) => textoOportunidades(3, 3, proximoPeriodo(c, hoy), hoy);
  for (const d of ['2026-12-20', '2026-12-31', '2027-01-05', '2027-01-10']) expect(t(d)).toBe('3 de 3 · período en curso');
  expect(t('2026-12-19')).toBe('3 de 3 · próximo período: diciembre');
  expect(t('2027-01-11')).toBe('3 de 3 · próximo período: julio');
});

it('R12-8: en la imagen del horario ningún recuadro pisa a otro', () => {
  const b = (i: number, a: number, f: number) => ({ id: 'b' + i, fecha: '2026-12-21', horaInicio: a, horaFin: f, tipo: 'teorica' as const });
  for (const bloques of [[b(1, 480, 495), b(2, 495, 510), b(3, 510, 600)], [b(1, 480, 485), b(2, 485, 490), b(3, 490, 495)], [b(1, 480, 600), b(2, 600, 720)]]) {
    const r = datosImagenHorario([M(1, { cursando: true, bloques })], CONFIG_DEFAULT, ['2026-12-21'])!.bloques;
    for (const p of r) for (const q of r) {
      if (p.id < q.id) expect(p.y < q.y + q.alto && q.y < p.y + p.alto && p.x < q.x + q.ancho && q.x < p.x + p.ancho).toBe(false);
    }
    if (bloques[0].horaFin === 600) expect(new Set(r.map(x => x.x)).size).toBe(1); // las clases normales siguen a todo el ancho
  }
});

it('R12-9 y R12-10: uno en singular', () => {
  expect([creditosTxt(1), creditosTxt(2), creditosTxt(0), creditosTxt(7.5), creditosTxt(1.004)]).toEqual(['1 crédito', '2 créditos', '0 créditos', '7,5 créditos', '1 crédito']);
  expect(contar(1, 'bloque agregado', 'bloques agregados')).toBe('1 bloque agregado');
  const p: any = { nombre: 'x', materias: [], config: { notaMaxima: 12 }, configIgnorados: ['tema'], imagenesDescartadas: false };
  expect(resumenConfig(p)).toMatch(/1 ajuste de configuración aplicado\.[^]*1 ajuste no se pudo aplicar: tema/);
});

it('no quedan textos con "(s)" ni promedios con dos decimales', () => {
  const leer = (f: string) => readFileSync('src/' + f, 'utf8');
  for (const f of ['screens/HorarioScreen.tsx', 'screens/ImportarExportarScreen.tsx', 'screens/CrearMateriaScreen.tsx', 'screens/EditMateriaScreen.tsx', 'components/QrScannerModal.tsx', 'utils/importCompleto.ts']) {
    expect(leer(f)).not.toMatch(/\} ?(bloque|campo|evento|ajuste|ignorado|materia)\(s\)/);
  }
  expect(leer('screens/MetricsScreen.tsx')).not.toMatch(/fmtNum\((promedioEnEscala|d\.value|datosLinea\[puntoPromedio\]\.value), 2\)/);
});
