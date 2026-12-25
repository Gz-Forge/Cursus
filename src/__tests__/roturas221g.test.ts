jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
import fs from 'fs';
import path from 'path';
import { CONFIG_DEFAULT } from '../store/useStore';
import { restaurarPerfil } from '../utils/copiasServicio';
import { textoEditableDecimal } from '../utils/decimal';
import { aplicarPerfilSync } from '../utils/deviceSnapshot';
import { recortarIcono } from '../utils/iconoEstado';
import { avanceDe, logrosDeshechos, logrosGanados } from '../utils/logros';
import { cargarMeta, guardarMeta, guardarPerfilEstado } from '../utils/perfiles';

const config = { ...(CONFIG_DEFAULT as any) };

describe('nombres de perfil al restaurar o sincronizar', () => {
  beforeEach(async () => {
    for (const id of ['p1', 'p2']) await guardarPerfilEstado(id, { materias: [], config } as any);
    await guardarMeta({ activoId: 'p1', perfiles: [{ id: 'p1', nombre: 'Medicina' }, { id: 'p2', nombre: 'Otro' }] } as any);
  });
  const nombres = async () => (await cargarMeta()).perfiles.map(p => p.nombre);
  const perfil = (id: string, nombre: string) => ({ id, nombre, materias: [], config } as any);
  const paquete = (nombre: string): any => ({
    meta: { activoId: 'z', perfiles: [{ id: 'z', nombre }] }, estados: [{ perfilId: 'z', materias: [], config }],
  });

  test('restaurar uno que ya no estaba', async () => {
    await restaurarPerfil(perfil('p9', 'medicina'));
    expect(await nombres()).toEqual(['Medicina', 'Otro', 'medicina 2']);
  });
  test('restaurar sobre el mismo perfil', async () => {
    await restaurarPerfil(perfil('p2', 'Medicina'));
    expect(await nombres()).toEqual(['Medicina', 'Medicina 2']);
  });
  test('restaurar el propio no le cambia el nombre', async () => {
    await restaurarPerfil(perfil('p1', 'Medicina'));
    expect(await nombres()).toEqual(['Medicina', 'Otro']);
  });
  test('recibir como nuevo y reemplazando', async () => {
    await aplicarPerfilSync(paquete('Medicina'), 'p2');
    expect(await nombres()).toEqual(['Medicina', 'Medicina 2']);
    await aplicarPerfilSync(paquete('Medicina'), 'nuevo');
    expect(await nombres()).toEqual(['Medicina', 'Medicina 2', 'Medicina 3']);
  });
  test('recibir el mismo sobre sí mismo conserva el nombre', async () => {
    await aplicarPerfilSync(paquete('Medicina'), 'p1');
    expect(await nombres()).toEqual(['Medicina', 'Otro']);
  });
});

test('números pegados con separador de miles', () => {
  expect(textoEditableDecimal('1.234,5')).toBe('1234,5');
  expect(textoEditableDecimal(' 1,234.56 ')).toBe('1234,56');
  expect(textoEditableDecimal('1.234.567')).toBe('1234567');
  expect(textoEditableDecimal('12.345,678', 1)).toBe('12345,6');
});

test('escribir decimales de a una tecla sigue igual', () => {
  const tipear = (teclas: string, dec: number) => [...teclas].reduce((t, c) => textoEditableDecimal(t + c, dec), '');
  expect(tipear('7.5', 2)).toBe('7,5');
  expect(tipear('7,5.', 2)).toBe('7,5');
  expect(tipear('1,234.', 4)).toBe('1,234');
  expect(tipear('1.2345', 4)).toBe('1,2345');
  expect(textoEditableDecimal('1.234', 4)).toBe('1,234');
});

test('los íconos de emoji no se cortan por la mitad', () => {
  expect(recortarIcono('1️⃣2️⃣3️⃣4️⃣')).toBe('1️⃣2️⃣');
  expect(recortarIcono('👨‍👩‍👧‍👦👨‍👩‍👧‍👦')).toBe('👨‍👩‍👧‍👦');
  expect(recortarIcono('👩🏽‍❤️‍💋‍👨🏻')).toBe('👩🏽‍❤️‍💋‍👨🏻');
  expect(recortarIcono('🇺🇾🇦🇷')).toBe('🇺🇾🇦🇷');
  expect(recortarIcono('🏴󠁧󠁢󠁥󠁮󠁧󠁿')).toBe('🏴󠁧󠁢󠁥󠁮󠁧󠁿');
  expect(recortarIcono(' ⭐ ')).toBe('⭐');
  expect(recortarIcono('abcd')).toBe('abc');
  expect(recortarIcono('')).toBe('');
});

test('todos los campos de texto dicen qué son', () => {
  const sin: string[] = [];
  const mirar = (dir: string) => fs.readdirSync(dir, { withFileTypes: true }).forEach(e => {
    const ruta = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== '__tests__') mirar(ruta); return; }
    // TextoAlSalir recibe la etiqueta de quien lo usa.
    if (!e.name.endsWith('.tsx') || e.name === 'TextoAlSalir.tsx') return;
    const t = fs.readFileSync(ruta, 'utf8');
    for (const m of t.matchAll(/<(TextInput|TextoAlSalir)\b/g)) {
      let nivel = 0, i = m.index! + m[0].length;
      for (; i < t.length; i++) {
        if (t[i] === '{') nivel++;
        else if (t[i] === '}') nivel--;
        else if (nivel === 0 && t.startsWith('/>', i)) break;
      }
      if (!t.slice(m.index!, i).includes('accessibilityLabel')) sin.push(`${e.name}:${t.slice(0, m.index!).split('\n').length}`);
    }
  });
  mirar(path.join(__dirname, '..'));
  expect(sin).toEqual([]);
});

describe('"Carrera completa" pide más de un año cargado', () => {
  const av = (...ms: [string, number, boolean][]) => avanceDe(ms.map(([id, semestre, exonerada]) => ({ id, semestre, exonerada })));
  const ganados = (a: ReturnType<typeof av>, b: ReturnType<typeof av>) => logrosGanados(a, b).map(l => l.tipo);

  test('con un semestre o un año no aparece', () => {
    expect(ganados(av(['a', 1, true], ['b', 1, false]), av(['a', 1, true], ['b', 1, true]))).not.toContain('carrera');
    expect(ganados(av(['a', 1, true], ['b', 2, false]), av(['a', 1, true], ['b', 2, true]))).toEqual(['semestre', 'anio']);
    expect(av().carrera).toBe(false);
  });
  test('con dos años sí, y se deshace si se corrige', () => {
    const antes = av(['a', 2, true], ['b', 3, false]), ahora = av(['a', 2, true], ['b', 3, true]);
    expect(ganados(antes, ahora)).toContain('carrera');
    expect(logrosDeshechos(ahora, antes).map(l => l.tipo)).toContain('carrera');
  });
  test('cargar el segundo año sin exonerar no la da; exonerarlo sí', () => {
    const uno = av(['a', 1, true]), dos = av(['a', 1, true], ['b', 3, false]);
    expect(ganados(uno, dos)).toEqual([]);
    expect(ganados(dos, av(['a', 1, true], ['b', 3, true]))).toContain('carrera');
  });
});
