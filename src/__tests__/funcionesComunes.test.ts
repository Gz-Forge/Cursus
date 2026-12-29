import * as fs from 'fs';
import * as path from 'path';
import { fmtNum } from '../utils/ayudas';
import { formatearDecimal } from '../utils/decimal';
import { revisarFalta } from '../utils/faltas';
import { fmtMin } from '../utils/horarioSelector';
import { idNuevo } from '../utils/ids';
import { nombreRepetido as temaRepetido } from '../theme/temasGuardados';
import { sinTildes } from '../utils/texto';
import type { Config, Materia, RegistroFalta, TemaGuardado } from '../types';
import { expandirEventosICS, leerICS } from '../utils/horarioImportExport';
import { CONFIG_DEFAULT } from '../utils/configInicial';
import { CONFIG_DEFAULT as DEL_STORE } from '../store/useStore';
import { nombreTipo } from '../utils/tiposBloque';
import { elegirFrase, elegirFraseAnio } from '../utils/frases';
import { conEsPreviaDe, creditosAcumulados, creditosDeAvance } from '../utils/calculos';
import { creditosPerfil } from '../utils/resumenPerfil';
import { fechaCompleta, fechaCorta, fechaLarga } from '../utils/calendario';
import { eventosDeCalendario, semanasDeTexto } from '../utils/horarioImportExport';
import { limpiarTipos } from '../utils/minimosTipo';
import { sanitizarTipos } from '../utils/importExport';
import { listaDeNumeros } from '../utils/repararMaterias';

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
  it('la usa el formulario de materia', () => {
    expect(conTexto(/revisarFalta\(form\.faltas/).sort()).toEqual(['screens/FormularioMateria.tsx']);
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

describe('tipo de clase al importar un calendario', () => {
  const evento = (titulo: string, extra = '') =>
    expandirEventosICS(leerICS(`BEGIN:VCALENDAR\nBEGIN:VEVENT\nDTSTART:20260310T080000\nDTEND:20260310T100000\n${extra}SUMMARY:${titulo}\nEND:VEVENT\nEND:VCALENDAR`).eventos, 1)[0].tipo;

  it('una prueba o un final son un parcial, como al importar una tabla', () => {
    for (const t of ['Prueba 1', 'Final', 'Final de Física', 'Cálculo - Prueba 2', 'Cálculo: Final', 'Álgebra (final)']) expect([t, evento(t)]).toEqual([t, 'parcial']);
  });
  it('una materia que lleva esas palabras en el nombre sigue siendo una clase', () => {
    for (const t of ['Proyecto Final', 'Trabajo final de carrera', 'Pruebas de Software', 'Finalidad del derecho']) expect([t, evento(t)]).toEqual([t, 'otro']);
  });
  it('si se repite todas las semanas no es un examen', () => {
    expect(evento('Prueba de concepto', 'RRULE:FREQ=WEEKLY\n')).toBe('otro');
  });
});

describe('valores iniciales y nombres de tipo', () => {
  it('hay una sola lista de valores iniciales', () => {
    expect(conTexto(/umbralPorExamen: 45/)).toEqual(['utils/configInicial.ts']);
    expect(CONFIG_DEFAULT).toBe(DEL_STORE);
  });
  it('el nombre del tipo es el de Ajustes o el de siempre', () => {
    expect(nombreTipo({ ...CONFIG_DEFAULT, labelTeorica: 'Clase magistral', labelOtro: '' }, 'teorica')).toBe('Clase magistral');
    expect(nombreTipo({ ...CONFIG_DEFAULT, labelOtro: '' }, 'otro')).toBe('Otro');
    expect(conTexto(/config\.labelTeorica(\?\.trim\(\))?\s*\|\|/)).toEqual(['utils/tiposBloque.ts']);
  });
  it('las frases no se repiten hasta usarlas todas', () => {
    let usadas: number[] = [];
    const vistas = new Set<number>();
    for (let i = 0; i < 10; i++) { const r = elegirFrase(usadas); vistas.add(r.idx); usadas = r.nuevasUsadas; }
    expect(vistas.size).toBe(10);
    expect(elegirFraseAnio([]).nuevasUsadas).toHaveLength(1);
  });
});

describe('créditos obtenidos: el mismo número en Carrera, Métricas y perfiles', () => {
  const materia = (n: number, creditos: number, notaManual: number | null) => ({
    id: `m${n}`, numero: n, nombre: `M${n}`, semestre: 1, creditosQueDA: creditos, creditosNecesarios: 0, previasNecesarias: [], esPreviaDe: [],
    cursando: false, usarNotaManual: true, notaManual, tipoNotaManual: 'numero', evaluaciones: [], oportunidadesExamen: 3,
  }) as Materia;
  const materias = [materia(1, 6, 90), materia(2, 5, 70), materia(3, 6, null)]; // exonerada, aprobada y por cursar
  const con = (extra: Partial<Config>): Config => ({ ...CONFIG_DEFAULT, ...extra });

  it.each([
    [{}, 6],
    [{ creditosModalIncluirAprobado: true }, 11],
    [{ creditosModalIncluirAprobado: true, usarEstadoAprobado: false }, 6],
  ] as [Partial<Config>, number][])('%j cuenta %d', (extra, esperado) => {
    expect(creditosDeAvance(materias, con(extra))).toBe(esperado);
    expect(creditosPerfil({ materias, config: con(extra) })).toEqual({ obtenidos: esperado, total: 17 });
  });

  it('para habilitar materias las aprobadas cuentan siempre', () => {
    expect(creditosAcumulados(materias, con({}))).toBe(11);
  });

  it('Carrera y Métricas usan la misma regla', () => {
    for (const f of ['screens/CarreraScreen.tsx', 'screens/MetricsScreen.tsx']) expect(fs.readFileSync(path.join(RAIZ, f), 'utf8')).toContain('cuentaComoObtenida(calcularEstadoFinal(m, config), config)');
    expect(fs.readFileSync(path.join(RAIZ, 'screens/MetricsScreen.tsx'), 'utf8')).not.toContain('creditosAcumulados');
  });
});

describe('tercera revisión de código repetido', () => {
  const leer = (f: string) => fs.readFileSync(path.join(RAIZ, f), 'utf8');

  it('fechas: siempre con dos cifras', () => {
    expect([fechaCorta('2026-03-07'), fechaCompleta('2026-03-07'), fechaLarga('2026-03-07')]).toEqual(['07/03', '07/03/2026', 'Sáb 07/03/2026']);
    expect(fechaCompleta('sin fecha')).toBe('sin fecha');
  });

  it('semanas de un calendario: de 1 a 52', () => {
    expect([semanasDeTexto('1'), semanasDeTexto('52')]).toEqual([1, 52]);
    for (const mal of ['', '0', '-3', 'abc', '53']) expect(typeof semanasDeTexto(mal)).toBe('string');
  });

  it('un calendario sin clases avisa y no devuelve nada; uno bueno no avisa', () => {
    const avisar = jest.fn();
    expect(eventosDeCalendario('BEGIN:VCALENDAR\r\nEND:VCALENDAR', avisar)).toEqual([]);
    expect(avisar).toHaveBeenCalledWith('Sin clases', expect.any(String));
    avisar.mockClear();
    const bueno = ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'DTSTART:20270308T080000', 'DTEND:20270308T100000', 'SUMMARY:Cálculo', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    expect(eventosDeCalendario(bueno, avisar)).toHaveLength(1);
    expect(avisar).not.toHaveBeenCalled();
  });

  it('Horarios y la materia confirman el calendario en la misma vista previa', () => {
    for (const f of ['screens/HorarioScreen.tsx', 'screens/FormularioMateria.tsx']) {
      expect(leer(f)).toContain('<VistaPreviaImportModal');
      expect(leer(f)).toContain('eventosDeCalendario(texto, showAlert)');
    }
  });

  it('las pestañas dicen cuál está elegida', () => {
    expect(leer('components/Pestanas.tsx')).toContain('estadoA11y({ selected: activa === t.id })');
    for (const f of ['screens/ConfigScreen.tsx', 'screens/FormularioMateria.tsx']) expect(leer(f)).toContain('<Pestanas ');
  });

  it('esPreviaDe se rehace desde las previas, sin repetidos ni números de nadie', () => {
    const m = (numero: number, previasNecesarias: number[], esPreviaDe: number[]) => ({ id: `m${numero}`, numero, previasNecesarias, esPreviaDe }) as unknown as Materia;
    const antes = [m(1, [], [9]), m(2, [1, 1, 7], []), m(3, [1, 2], [])];
    expect(conEsPreviaDe(antes).map(x => x.esPreviaDe)).toEqual([[2, 3], [3], []]);
    expect(antes[0].esPreviaDe).toEqual([9]);
  });

  it('tipos y listas de números importados', () => {
    expect(limpiarTipos([' Básica ', 'basica', '', 3, 'Física'])).toEqual(['Básica', 'Física']);
    expect(limpiarTipos(['a', 'b', 'c'], 2)).toEqual(['a', 'b']);
    expect(limpiarTipos('a')).toEqual([]);
    expect(sanitizarTipos(Array.from({ length: 60 }, (_, i) => `t${i}`))).toHaveLength(50);
    expect(listaDeNumeros([1, '2', 'x', 1, null])).toEqual([1, 2]);
  });
});
