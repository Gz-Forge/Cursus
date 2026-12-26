import * as fs from 'fs';
import * as path from 'path';
import { fmtNum } from '../utils/ayudas';
import { formatearDecimal } from '../utils/decimal';
import { revisarFalta } from '../utils/faltas';
import { fmtMin } from '../utils/horarioSelector';
import { idNuevo } from '../utils/ids';
import { nombreRepetido as temaRepetido } from '../theme/temasGuardados';
import { sinTildes } from '../utils/texto';
import type { RegistroFalta, TemaGuardado } from '../types';

const RAIZ = path.join(__dirname, '..');
const archivos = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
  const p = path.join(dir, e.name);
  if (e.isDirectory()) return e.name === '__tests__' ? [] : archivos(p);
  return /\.tsx?$/.test(e.name) ? [p] : [];
});
const conTexto = (re: RegExp) => archivos(RAIZ).filter(p => re.test(fs.readFileSync(p, 'utf8'))).map(p => path.relative(RAIZ, p).replace(/\\/g, '/'));

describe('revisarFalta: lo mismo en Crear y en Editar materia', () => {
  const faltas = [{ id: 'f1', fecha: '2026-12-10', tipo: 'teorica' }] as RegistroFalta[];
  const hoy = '2026-12-26';
  it('no acepta un día que no llegó', () => {
    expect(revisarFalta([], { fecha: '2026-12-27', tipo: 'teorica' }, hoy)).toBe('futura');
    expect(revisarFalta([], { fecha: hoy, tipo: 'teorica' }, hoy)).toBeNull();
  });
  it('avisa si ya hay una del mismo tipo ese día', () => {
    expect(revisarFalta(faltas, { fecha: '2026-12-10', tipo: 'teorica' }, hoy)).toBe('repetida');
    expect(revisarFalta(faltas, { fecha: '2026-12-10', tipo: 'practica' }, hoy)).toBeNull();
    expect(revisarFalta(undefined, { fecha: '2026-12-10', tipo: 'teorica' }, hoy)).toBeNull();
  });
  it('las dos pantallas la usan', () => {
    expect(conTexto(/revisarFalta\(form\.faltas/).sort()).toEqual(['screens/CrearMateriaScreen.tsx', 'screens/EditMateriaScreen.tsx']);
  });
});

describe('una sola forma de cada cosa', () => {
  it('un tema se considera repetido aunque cambien tildes o mayúsculas, como los perfiles', () => {
    const temas = [{ id: 'a', nombre: 'Básico' }] as TemaGuardado[];
    expect(temaRepetido(temas, 'b', ' BASICO ')).toBe(true);
    expect(temaRepetido(temas, 'a', 'basico')).toBe(false);
  });
  it('los dos formatos de número redondean igual', () => {
    for (const n of [8.575, 10.075, 1.005, 7.5, 12, 0]) expect(fmtNum(n)).toBe(formatearDecimal(n));
    expect(fmtNum(8.575)).toBe('8,58');
  });
  it('la hora siempre lleva dos cifras', () => {
    expect(fmtMin(480)).toBe('08:00');
  });
  it('los identificadores no se repiten', () => {
    expect(new Set(Array.from({ length: 500 }, idNuevo)).size).toBe(500);
  });
  it('sinTildes', () => {
    expect(sinTildes('ÁÉÍÓÚ Ñandú Üb')).toBe('aeiou nandu ub');
  });
  it('nadie vuelve a escribir su propia copia', () => {
    expect(conTexto(/normalize\('NFD'\)/)).toEqual(['utils/texto.ts']);
    expect(conTexto(/\['Dom', 'Lun'/)).toEqual(['utils/calendario.ts']);
    expect(conTexto(/const esObjeto\b/)).toEqual(['utils/validar.ts']);
    expect(conTexto(/5 \* 1024 \* 1024/)).toEqual(['utils/validar.ts']);
  });
  it('los umbrales leen los números con el lector común', () => {
    expect(conTexto(/parseFloat\(t(xt)?\.replace/)).toEqual([]);
  });
  it('los interruptores de tarjetas usan el color de rellenos del tema', () => {
    expect(fs.readFileSync(path.join(RAIZ, 'screens/TarjetaConfigScreen.tsx'), 'utf8')).not.toMatch(/valor \? tema\.acento :/);
  });
});
