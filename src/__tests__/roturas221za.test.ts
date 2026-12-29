/** Ronda 27 de test-vul (2.2.1). */
import { readFileSync } from 'fs';
import { join } from 'path';
import { CONFIG_DEFAULT } from '../utils/configInicial';
import { codigoAlSubir, ERRORES } from '../utils/errores';
import { construirPayload } from '../utils/exportPayload';
import { nombreLibre, recortarNombre } from '../utils/perfiles';
import { enUnRenglon, paraArchivo } from '../utils/texto';
import { recortarLineas } from '../utils/textoSvg';

const leer = (r: string) => readFileSync(join(__dirname, '..', r), 'utf8').replace(/\r\n/g, '\n');

describe('nombres con caracteres que no se ven (R27-6, R27-7)', () => {
  it('se quitan los de control, de ancho cero y los que dan vuelta la escritura', () => {
    expect(enUnRenglon('\u200b\u2060 ')).toBe('');
    expect(enUnRenglon('\u202eacisíF')).toBe('acisíF');
    expect(enUnRenglon('Fí\u0000si\u0008ca\n  II')).toBe('Física II');
    expect(paraArchivo('\u202egnp.exe')).toBe('gnp.exe');
  });
  it('no rompe emojis unidos, tildes ni otros alfabetos', () => {
    for (const t of ['👩‍💻 Programación', 'Cálculo ❤️', 'Ñandú', '数学', 'رياضيات']) expect(enUnRenglon(t)).toBe(t);
  });
  it('la imagen no recibe caracteres que la hacen fallar', () => {
    expect(recortarLineas('Fí\u0000si\u0008ca', 500, 12, 1).join('')).toBe('Física');
  });
});

describe('perfiles sin nombre (R27-11)', () => {
  it('se les pone uno', () => {
    expect(nombreLibre('   ', [])).toBe('Perfil');
    expect(nombreLibre('\u200b', [{ id: 'a', nombre: 'Perfil' }] as any)).toBe('Perfil 2');
    expect(recortarNombre('  Ana  ')).toBe('Ana');
  });
});

describe('por qué no se pudo subir (R27-3)', () => {
  it('dice la causa que da el servidor', () => {
    expect(codigoAlSubir(new Error('servidor_ocupado'))).toBe('SYNC-06');
    expect(codigoAlSubir({ message: 'datos_demasiado_grandes' })).toBe('SYNC-07');
    expect(codigoAlSubir(new Error('Network request failed'))).toBe('SYNC-01');
    expect(ERRORES['SYNC-07'].mensaje).not.toMatch(/internet/);
  });
});

describe('exportar sin notas (R27-8)', () => {
  const con = (inclNotas: boolean) => construirPayload({
    inclNotas, inclEvaluaciones: false, inclHorarios: false, inclConfig: true,
    perfilesSelec: [{ id: 'p1', nombre: 'x' }],
    activo: { id: 'p1', materias: [], config: { ...CONFIG_DEFAULT, logros: [{ tipo: 'semestre', numero: 1, fecha: '2026-07-10' }] } },
  } as any);
  it('no lleva los logros; con notas sí', async () => {
    expect(JSON.stringify(await con(false))).not.toContain('logros');
    expect(JSON.stringify(await con(true))).toContain('logros');
  });
});

describe('pantallas (R27-1, 2, 4, 5, 10, 12, 13)', () => {
  const sync = leer('components/SyncDispositivosModal.tsx');
  const qr = leer('components/QrScannerModal.tsx');
  it('las acciones que tardan no se repiten con otro toque', () => {
    expect(sync.match(/unaVez\(\(\) => (aplicarPendingSync|iniciarEmisor)\(/g)).toHaveLength(3);
    expect(qr).toContain('unaVez(() => importarEn(destino))');
    expect(leer('components/PerfilSheet.tsx')).toContain('const handleCrear = () => unaVez(');
    expect(leer('screens/ImportarExportarScreen.tsx')).toMatch(/const ejecutarImportPerfil = .* => unaVez\(/);
  });
  it('el vencimiento del QR no depende del reloj de este dispositivo', () => {
    expect(qr).not.toMatch(/Date\.now\(\) > parsed\.exp/);
  });
  it('la contraseña a la vista no se corrige ni lleva mayúscula', () => {
    expect(sync.match(/autoCapitalize="none"\n\s+autoCorrect=\{false\}/g)).toHaveLength(2);
  });
  it('los puntos de las partes tienen un tope', () => {
    expect(qr).toContain('totalEsperado <= MAX_PUNTOS');
  });
});
