import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn() } }));
jest.mock('@tauri-apps/plugin-fs', () => ({
  readTextFile: jest.fn(async (ruta: string, o?: { encoding?: string }) =>
    new (jest.requireActual('util').TextDecoder)(o?.encoding === 'x-user-defined' ? 'latin1' : 'utf-8').decode((global as any).__archivos[ruta])),
}));

import { leerTextoBlob, leerTextoTelefono, textoDeArchivo } from '../utils/textoArchivo';
import { parsearCSV } from '../utils/horarioImportExport';
import { textoDeEvaluacion } from '../utils/vistaMes';
import { contar } from '../utils/cantidad';
import { contraste, legibleSobre } from '../theme/contraste';

const CSV = 'Fecha;Inicio;Fin;Tipo;Salón\r\n10/03/2027;08:00;10:00;Teórica;Ñandú 5\r\n';
const ansi = (t: string) => Uint8Array.from([...t].map(c => (c === '€' ? 0x80 : c === '–' ? 0x96 : c.charCodeAt(0))));
const utf16 = (t: string, menor = true) => new Uint8Array(Buffer.concat([Buffer.from(menor ? [0xFF, 0xFE] : [0xFE, 0xFF]), menor ? Buffer.from(t, 'utf16le') : Buffer.from(t, 'utf16le').swap16()]));
const utf8De = (b: Uint8Array) => Buffer.from(b).toString('utf8');
const leer = (b: Uint8Array) => textoDeArchivo(utf8De(b), b);

describe('R17-1: archivos que no están en UTF-8', () => {
  it('CSV de Excel (Windows-1252), también con € y –', () => {
    expect(leer(ansi(CSV))).toBe(CSV);
    expect(leer(ansi('5 € – ñ'))).toBe('5 € – ñ');
    expect(parsearCSV(leer(ansi(CSV)))[0]).toMatchObject({ tipo: 'teorica', salon: 'Ñandú 5' });
  });
  it('"Texto Unicode" (UTF-16) en los dos órdenes', () => {
    expect(leer(utf16(CSV))).toBe(CSV);
    expect(leer(utf16(CSV, false))).toBe(CSV);
  });
  it('un UTF-8 correcto, o con un solo carácter dañado, queda igual', () => {
    const b = new Uint8Array(Buffer.from('Análisis 🎓', 'utf8'));
    expect(leer(b)).toBe('Análisis 🎓');
    const roto = new Uint8Array(Buffer.concat([Buffer.from('Análisis ', 'utf8'), Buffer.from([0xE9])]));
    expect(leer(roto)).toBe('Análisis \uFFFD');
  });
  it('un archivo largo no se corta', () => {
    const t = 'Teórica;'.repeat(30000);
    expect(leer(ansi(t))).toBe(t);
  });
  it('web, teléfono y escritorio', async () => {
    const b = ansi(CSV);
    expect(await leerTextoBlob({ text: async () => utf8De(b), arrayBuffer: async () => b.buffer } as any)).toBe(CSV);
    const tel = async (_: string, o?: any) => (o?.encoding === 'base64' ? Buffer.from(b).toString('base64') : utf8De(b));
    expect(await leerTextoTelefono(tel, 'x')).toBe(CSV);
    // iPhone: leer como UTF-8 da error.
    const ios = async (_: string, o?: any) => { if (o?.encoding === 'base64') return Buffer.from(b).toString('base64'); throw new Error('utf8'); };
    expect(await leerTextoTelefono(ios, 'x')).toBe(CSV);
    (global as any).__archivos = { a: b };
    const { leerTextoEscritorio } = await import('../utils/textoArchivoEscritorio');
    expect(await leerTextoEscritorio('a')).toBe(CSV);
  });
  it('si el archivo no se puede leer, el error llega', async () => {
    await expect(leerTextoTelefono(async () => { throw new Error('no'); }, 'x')).rejects.toThrow('no');
  });
});

describe('R17-2: "hs" después de la hora', () => {
  it.each(['8:00 a 10:00 hs', '8:00 hs a 10:00 hs', '08:00 10:00 hs.', '8:00hs-10:00hs', '8:00 - 10:00 horas'])('%s', h => {
    expect(parsearCSV(`10/03/2027 ${h} Teórico Aula 3`)[0]).toMatchObject({ horaInicio: 480, horaFin: 600, tipo: 'teorica', salon: 'Aula 3' });
  });
  it('no toca los textos', () => {
    expect(parsearCSV('10/03/2027;8:00;10:00;Práctica;Hall 2 hs')[0]).toMatchObject({ salon: 'Hall 2 hs' });
  });
});

it('R17-8: el color de letra de la evaluación', () => {
  const c: any = { coloresHorario: { m: { parcial: { fondo: '#FF0', texto: '#111' } } }, coloresEvaluacionesSimples: { e: { fondo: '#FF0', texto: '#222' } }, coloresEvaluacionesGrupales: { fondo: '#0F0', texto: '#333' }, coloresGruposEvaluacion: { g: { fondo: '#0F0', texto: '#444' } } };
  expect(textoDeEvaluacion({ materiaId: 'm', evaluacionId: 'e' } as any, c)).toBe('#222');
  expect(textoDeEvaluacion({ materiaId: 'm', evaluacionId: 'x' } as any, c)).toBe('#111');
  expect(textoDeEvaluacion({ materiaId: 'm', evaluacionId: 'e', grupoId: 'g' } as any, c)).toBe('#444');
  expect(textoDeEvaluacion({ materiaId: 'm', evaluacionId: 'e', grupoId: 'h' } as any, c)).toBe('#333');
  expect(textoDeEvaluacion({ materiaId: 'z', evaluacionId: 'z' } as any, {} as any)).toBe('#FFFFFF');
});

it('R17-9: plural de evaluación', () => {
  expect([contar(1, 'evaluación', 'evaluaciones'), contar(2, 'evaluación', 'evaluaciones')]).toEqual(['1 evaluación', '2 evaluaciones']);
});

it('R17-5: los colores de estado se leen sobre una tarjeta clara', () => {
  for (const c of ['#FFD700', '#FF9800', '#4CAF50', '#F44336']) expect(contraste(legibleSobre(c, '#FFFFFF', 4.5), '#FFFFFF')).toBeGreaterThanOrEqual(4.5);
});

describe('En el código', () => {
  const src = join(__dirname, '..');
  const leerArch = (r: string) => readFileSync(join(src, r), 'utf8');
  it('R17-1: ningún importador lee sin pasar por textoArchivo', () => {
    for (const a of ['utils/fileIO.ts', 'utils/fileIOWeb.ts', 'utils/horarioImportExport.ts', 'utils/importExportNative.ts', 'components/ZonaArchivo.tsx']) {
      expect(leerArch(a)).not.toMatch(/readTextFile\(|\.text\(\)|await FileSystem\.readAsStringAsync\(/);
    }
  });
  it('R17-4: sin texto blanco fijo sobre el acento en avisos, archivos y tutorial', () => {
    expect(leerArch('components/ZonaArchivo.tsx')).not.toContain("'#fff'");
    expect(leerArch('tutorial/CapaTutorial.tsx').match(/'#fff'/g)).toHaveLength(1); // la tilde sobre verde
    expect(leerArch('contexts/AlertContext.tsx')).toContain("config.destructivo ? '#fff' : tema.sobreAcento");
  });
  it('R17-11: las pantallas con título no suman el margen de arriba', () => {
    for (const a of readdirSync(join(src, 'screens'))) expect(leerArch(`screens/${a}`)).not.toMatch(/<SafeAreaView (?!edges)/);
  });
  it('R17-12: una tilde con alto de renglón fijo no crece con la letra', () => {
    for (const a of ['screens/PromptsIAScreen.tsx', 'components/FiltrosBusqueda.tsx', 'tutorial/CapaTutorial.tsx']) {
      expect(leerArch(a)).not.toMatch(/<Text style=\{\{[^}]*lineHeight[^}]*\}\}>✓/);
    }
  });
});
