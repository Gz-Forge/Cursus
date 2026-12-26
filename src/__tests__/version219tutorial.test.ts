import * as fs from 'fs';
import * as path from 'path';
import { Config, Materia } from '../types';
import { ANCLAS, anclaEnRuta, LECCIONES, PESTANAS } from '../tutorial/tipos';
import { REGLAS, Foto } from '../tutorial/reglas';
import { dondeEsta, marco, topVentana } from '../tutorial/posicion';
import { carreraEjemplo, lunesDe, MATERIA_EJEMPLO } from '../tutorial/carreraEjemplo';
import { ajustesElegidos, aLugar, anterior, aPendiente, GUARDADO_VACIO, leerGuardado, pasoEn, resumenTemas, siguiente, temasPorDefecto, trasLeccion, ultimaBasica } from '../tutorial/motor';
import { alAvisar, avisarTutorial } from '../tutorial/anclas';
import { calcularEstadoFinal } from '../utils/calculos';
import { sumarDias } from '../utils/calendario';

const pasos = LECCIONES.flatMap(l => l.pasos);

function fuentes(dir: string): string {
  return fs.readdirSync(dir, { withFileTypes: true }).map(e => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return ['__tests__', '__mocks__', 'i18n'].includes(e.name) ? '' : fuentes(p);
    return /\.tsx?$/.test(e.name) && !p.includes(`tutorial${path.sep}tipos`) ? fs.readFileSync(p, 'utf8') : '';
  }).join('\n');
}
const codigo = fuentes(path.join(__dirname, '..'));

describe('contenido del tutorial', () => {
  it('8 lecciones, 44 pasos con id único y textos cortos', () => {
    expect(LECCIONES).toHaveLength(8);
    expect(pasos).toHaveLength(44);
    expect(new Set(pasos.map(p => p.id)).size).toBe(44);
    for (const p of pasos) expect(p.t.length + (p.d?.length ?? 0)).toBeLessThanOrEqual(230);
  });

  it('todo lo que señala o espera está declarado y en la pantalla correcta', () => {
    for (const p of pasos) {
      const ids = [p.ancla, ...(p.guia ?? [])];
      for (const id of ids) expect([p.id, id, !!ANCLAS[id]]).toEqual([p.id, id, true]);
      // En la pantalla del paso tiene que haber algo para marcar.
      const ruta = p.ruta === 'Tabs' ? 'Carrera' : p.ruta;
      expect([p.id, ids.some(id => anclaEnRuta(id, ruta))]).toEqual([p.id, true]);
      const [tipo, valor] = p.fin.split(':');
      if (tipo === 'aparece') expect([p.id, !!ANCLAS[valor]]).toEqual([p.id, true]);
      else if (tipo === 'estado') expect([p.id, typeof REGLAS[valor]]).toEqual([p.id, 'function']);
      else if (tipo === 'evento') expect(codigo).toContain(`avisarTutorial('${valor}')`);
      else expect(p.fin).toBe('leer');
    }
  });

  it('cada ancla existe en alguna pantalla', () => {
    const plantillas: Record<string, string[]> = {
      'tab-': PESTANAS, 'panel-': ['notas', 'horario', 'app', 'datos'], 'edit-': ['general', 'asistencia'],
      'vista-': ['carrera', 'mapa', 'busqueda'], 'mapa-': ['completo', 'camino'], 'ver-': ['semana', 'mes', 'general', 'graficos'],
    };
    for (const id of Object.keys(ANCLAS)) {
      // El formulario de materia es uno solo: anclaCrear y anclaEditar registran el elemento según la pantalla.
      const enFormulario = codigo.includes(`anclaCrear('${id}')`) ? 'CrearMateria' : codigo.includes(`anclaEditar('${id}')`) ? 'EditMateria' : null;
      if (enFormulario) expect([id, ANCLAS[id].ruta]).toEqual([id, enFormulario]);
      const directa = !!enFormulario || codigo.includes(`ancla('${id}')`) || codigo.includes(`<Ancla id="${id}">`);
      const armada = Object.entries(plantillas).some(([pre, l]) => l.some(x => id === pre + x) && codigo.includes('ancla(`' + pre + '${'));
      expect([id, directa || armada]).toEqual([id, true]);
    }
  });
});

describe('motor', () => {
  it('avanza, vuelve y termina la lección', () => {
    expect(siguiente({ leccion: 0, paso: 0 })).toEqual({ leccion: 0, paso: 1 });
    expect(siguiente({ leccion: 0, paso: 2 })).toBeNull();
    expect(anterior({ leccion: 1, paso: 0 }).paso).toBe(0);
    expect(pasoEn({ leccion: 99, paso: 0 })).toBeNull();
    expect(ultimaBasica()).toBe(5);
  });

  it('retoma por id, aunque el paso ya no exista', () => {
    const p = aPendiente({ leccion: 3, paso: 4 });
    expect(p).toEqual({ leccion: 'mapa', paso: '4.5' });
    expect(aLugar(p)).toEqual({ leccion: 3, paso: 4 });
    expect(aLugar({ leccion: 'mapa', paso: 'viejo' })).toEqual({ leccion: 3, paso: 0 });
    expect(aLugar({ leccion: 'quitada', paso: '1' })).toBeNull();
  });

  it('lo guardado dañado no rompe', () => {
    for (const raw of [null, '', '{', '[]', '"x"', 'null', '{"hechas":3,"pendiente":{"leccion":1}}']) expect(leerGuardado(raw)).toEqual(GUARDADO_VACIO);
    const g = { ofrecido: true, hechas: ['notas'], pendiente: { leccion: 'mapa', paso: '4.1' }, elegidas: ['mapa'], origen: 'p1' };
    expect(leerGuardado(JSON.stringify(g))).toEqual(g);
    // Lo guardado por una versión sin lista de temas.
    const { elegidas, ...viejo } = g;
    expect(leerGuardado(JSON.stringify(viejo))).toEqual({ ...g, elegidas: [] });
  });

  it('la lista arranca con los básicos que faltan y suma los pasos', () => {
    const ids = LECCIONES.map(l => l.id);
    expect(temasPorDefecto([])).toEqual(ids.slice(0, 6));
    expect(temasPorDefecto([ids[0], ids[7]])).toEqual(ids.slice(1, 6));
    expect(temasPorDefecto(ids)).toEqual([]);
    expect([resumenTemas(temasPorDefecto([])), resumenTemas(ids), resumenTemas(['mapa'])]).toEqual(['6 temas, 33 pasos', '8 temas, 44 pasos', '1 tema, 8 pasos']);
  });

  it('con temas elegidos sigue solo con esos, en orden, y termina en el último', () => {
    const ids = LECCIONES.map(l => l.id);
    const elegidas = [ids[6], ids[1], ids[3]];
    const a = trasLeccion(1, elegidas);
    expect(a).toEqual({ sigue: 3, elegidas: [ids[3], ids[6]] });
    const b = trasLeccion(3, a.elegidas);
    expect(b).toEqual({ sigue: 6, elegidas: [ids[6]] });
    expect(trasLeccion(6, b.elegidas)).toEqual({ sigue: null, elegidas: [] });
    // Una suelta en el medio no saca a las elegidas; las que ya no existen se ignoran.
    expect(trasLeccion(0, a.elegidas)).toEqual({ sigue: 3, elegidas: [ids[3], ids[6]] });
    expect(trasLeccion(1, [ids[1], 'quitada'])).toEqual({ sigue: null, elegidas: [] });
  });

  it('una lección suelta sigue con la de abajo', () => {
    expect(trasLeccion(2, [])).toEqual({ sigue: 3, elegidas: [] });
    expect(trasLeccion(LECCIONES.length - 1, [])).toEqual({ sigue: null, elegidas: [] });
  });

  it('a la carrera propia pasan solo los ajustes que se cambiaron', () => {
    const inicial = { notaMaxima: 12, tema: 'oscuro', umbralExoneracion: 85 };
    expect(ajustesElegidos(inicial, { ...inicial, notaMaxima: 10, mostrarFelicitaciones: false } as any)).toEqual({ notaMaxima: 10 });
  });

  it('los avisos llegan hasta que se deja de escuchar', () => {
    const f = jest.fn();
    const soltar = alAvisar(f);
    avisarTutorial('x');
    soltar();
    avisarTutorial('y');
    expect(f.mock.calls).toEqual([['x']]);
  });
});

describe('carrera de ejemplo', () => {
  const config = {
    notaMaxima: 12, umbralExoneracion: 85, umbralAprobacion: 60, umbralPorExamen: 45, umbralExamenExoneracion: 55, usarEstadoAprobado: true,
  } as unknown as Config;

  it.each(['2026-12-18', '2027-01-03', '2028-02-29'])('el %s la semana tiene clases', hoy => {
    const ms = carreraEjemplo(hoy);
    const lunes = lunesDe(hoy);
    expect(new Date(`${lunes}T12:00:00`).getDay()).toBe(1);
    expect(lunes <= hoy && hoy <= sumarDias(lunes, 6)).toBe(true);
    const esta = ms.flatMap(m => m.bloques ?? []).filter(b => b.fecha >= lunes && b.fecha <= sumarDias(lunes, 6));
    expect(esta).toHaveLength(6);
  });

  it('previas válidas, ids únicos y estados variados', () => {
    const ms = carreraEjemplo('2026-12-18');
    const numeros = new Set(ms.map(m => m.numero));
    for (const m of ms) {
      for (const p of m.previasNecesarias) {
        expect(numeros.has(p)).toBe(true);
        expect(ms.find(x => x.numero === p)!.esPreviaDe).toContain(m.numero);
      }
    }
    const opciones = ms.flatMap(m => m.previasOpciones ?? []);
    expect(opciones.length).toBeGreaterThan(0);
    for (const g of opciones) expect([g.length > 1, g.every(n => numeros.has(n))]).toEqual([true, true]);
    const ids = ms.flatMap(m => [m.id, ...(m.bloques ?? []).map(b => b.id), ...m.evaluaciones.map(e => e.id)]);
    expect(new Set(ids).size).toBe(ids.length);
    const estados = new Set(ms.map(m => calcularEstadoFinal(m, config)));
    for (const e of ['exonerado', 'aprobado', 'cursando', 'por_cursar', 'reprobado'] as const) expect([e, estados.has(e)]).toEqual([e, true]);
    const ej = ms.find(m => m.id === MATERIA_EJEMPLO)!;
    expect(ej.evaluaciones.filter(e => e.tipo === 'simple' && e.nota === null)).toHaveLength(1);
    expect(ej.faltas).toHaveLength(1);
  });
});

describe('reglas', () => {
  const base = (): Foto => ({ materias: carreraEjemplo('2026-12-18'), config: { notaMaxima: 12, tema: 'oscuro' } as Config });
  const con = (cambio: (m: Materia) => Materia, config = {}): Foto => {
    const b = base();
    return { materias: b.materias.map(m => (m.id === MATERIA_EJEMPLO ? cambio(m) : m)), config: { ...b.config, ...config } as Config };
  };
  const ev = { id: 'n', tipo: 'simple' as const, nombre: 'x', pesoEnMateria: 10, tipoNota: 'numero' as const, nota: 8, notaMaxima: 12 };
  const casos: Record<string, Foto> = {
    notaMaxima: con(m => m, { notaMaxima: 10 }),
    tema: con(m => m, { tema: 'claro' }),
    materiaNueva: { ...base(), materias: [...base().materias, { ...base().materias[0], id: 'nueva' }] },
    cursando: { ...base(), materias: base().materias.map(m => (m.numero === 9 ? { ...m, cursando: true } : m)) },
    evaluacionConNota: con(m => ({ ...m, evaluaciones: [...m.evaluaciones, ev] })),
    grupo: con(m => ({ ...m, evaluaciones: [...m.evaluaciones, { id: 'g', tipo: 'grupo', nombre: '', pesoEnMateria: 10, subEvaluaciones: [] }] })),
    previaNueva: con(m => ({ ...m, previasNecesarias: [...m.previasNecesarias, 2] })),
    bloqueNuevo: con(m => ({ ...m, bloques: [...m.bloques!, { ...m.bloques![0], id: 'n' }] })),
    bloqueMovido: con(m => ({ ...m, bloques: m.bloques!.map((b, i) => (i ? b : { ...b, horaInicio: b.horaInicio + 15 })) })),
    faltaNueva: con(m => ({ ...m, faltas: [...m.faltas!, { id: 'n', fecha: '2026-12-18', tipo: 'teorica' }] })),
  };
  it('hay un caso por regla', () => expect(Object.keys(casos).sort()).toEqual(Object.keys(REGLAS).sort()));
  it.each(Object.keys(casos))('%s: se cumple con el cambio y no sin él', r => {
    expect(REGLAS[r](base(), base())).toBe(false);
    expect(REGLAS[r](base(), casos[r])).toBe(true);
  });
  it('una evaluación sin nota o sin peso todavía no cumple; una evaluación con fecha cuenta como bloque', () => {
    expect(REGLAS.evaluacionConNota(base(), con(m => ({ ...m, evaluaciones: [...m.evaluaciones, { ...ev, nota: null }] })))).toBe(false);
    expect(REGLAS.evaluacionConNota(base(), con(m => ({ ...m, evaluaciones: [...m.evaluaciones, { ...ev, pesoEnMateria: 0 }] })))).toBe(false);
    expect(REGLAS.bloqueNuevo(base(), con(m => ({ ...m, evaluaciones: [...m.evaluaciones, { ...ev, fecha: '2026-12-18' }] })))).toBe(true);
  });
});

describe('posición de la ventana', () => {
  const pantalla = { alto: 800, arriba: 30, abajo: 60 };
  const tapa = (top: number, alto: number, e: { y: number; alto: number }) => top < e.y + e.alto && top + alto > e.y;
  it('no tapa el elemento si entra arriba o abajo', () => {
    for (let y = 30; y <= 690; y += 20) {
      const e = { x: 0, y, ancho: 100, alto: 50 };
      const top = topVentana(pantalla, 200, e);
      expect([y, tapa(top, 200, e)]).toEqual([y, false]);
      expect(top).toBeGreaterThanOrEqual(30);
      expect(top + 200).toBeLessThanOrEqual(740);
    }
  });
  it('sin elemento va abajo; con el teclado abierto, encima de él', () => {
    expect(topVentana(pantalla, 200, null)).toBe(528);
    expect(topVentana({ alto: 450, arriba: 30, abajo: 0 }, 200, null)).toBe(238);
  });
  it('con un elemento enorme deja libre la parte de arriba', () => {
    expect(topVentana(pantalla, 200, { x: 0, y: 150, ancho: 300, alto: 1500 })).toBe(528);
  });
  it('sobre una hoja que sube desde abajo prefiere arriba, si entra', () => {
    expect(topVentana(pantalla, 200, { x: 0, y: 450, ancho: 300, alto: 60 }, true)).toBe(42);
    expect(topVentana(pantalla, 200, { x: 0, y: 100, ancho: 300, alto: 60 }, true)).toBe(528);
  });
  it('avisa hacia dónde deslizar', () => {
    const e = (y: number) => ({ x: 0, y, ancho: 10, alto: 40 });
    expect(dondeEsta(pantalla, e(900), false)).toBe('abajo');
    expect(dondeEsta(pantalla, e(-50), false)).toBe('arriba');
    expect(dondeEsta(pantalla, e(300), false)).toBe('visible');
    expect(dondeEsta(pantalla, e(760), true)).toBe('visible');
  });
  it('el marco no se sale de la pantalla', () => {
    const m = marco({ x: -10, y: 100, ancho: 900, alto: 3000 }, 400, pantalla);
    expect(m.x).toBe(2);
    expect(m.x + m.ancho).toBeLessThanOrEqual(400);
    expect(m.y + m.alto).toBeLessThanOrEqual(800);
  });
});
