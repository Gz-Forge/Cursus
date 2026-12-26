import { sanitizarConfigImportada } from '../utils/configImport';
import { textoSobre } from '../theme/contraste';
import { cadenaDe, caminoA, CUADRO, curva, dibujoColumnas, dibujoFilas } from '../utils/mapaPrevias';

const m = (numero: number, previasNecesarias: number[] = [], semestre = 1) => ({ id: `m${numero}`, numero, previasNecesarias, semestre });
const ns = (l: { numero: number }[]) => l.map(x => x.numero);
const nunca = () => false;

// 1 → 2 → 4 → 5,  1 → 3 → 4   (4 pide también a la 1 directamente)
const rombo = [m(1), m(2, [1], 2), m(3, [1], 2), m(4, [1, 2, 3], 3), m(5, [4], 4), m(6)];

describe('cadena de previas', () => {
  it('separa directas de indirectas, sin repetidos', () => {
    const c = cadenaDe(rombo, 'm5')!;
    expect(ns(c.previas)).toEqual([4]);
    expect(ns(c.previasIndirectas)).toEqual([1, 2, 3]);
    const d = cadenaDe(rombo, 'm1')!;
    expect(ns(d.habilita)).toEqual([2, 3, 4]);
    expect(ns(d.habilitaIndirectas)).toEqual([5]);
  });

  it('una materia suelta no tiene cadena; una que no existe da null', () => {
    expect(cadenaDe(rombo, 'm6')).toEqual({ previas: [], previasIndirectas: [], habilita: [], habilitaIndirectas: [] });
    expect(cadenaDe(rombo, 'x')).toBeNull();
  });

  it('ignora previas que no existen, repetidas o a sí misma', () => {
    const c = cadenaDe([m(1), m(2, [1, 1, 99, 2])], 'm2')!;
    expect(ns(c.previas)).toEqual([1]);
    expect(c.habilita).toEqual([]);
  });

  it('no se cuelga con previas circulares', () => {
    const c = cadenaDe([m(1, [3]), m(2, [1]), m(3, [2])], 'm1')!;
    expect(ns(c.previas)).toEqual([3]);
    expect(ns(c.previasIndirectas)).toEqual([2]);
  });
});

describe('camino a una materia', () => {
  it('ordena por etapas', () => {
    const c = caminoA(rombo, 'm5', nunca)!;
    expect(c.etapas.map(ns)).toEqual([[1], [2, 3], [4]]);
    expect(c).toMatchObject({ faltan: 4, yaCumplidas: 0, circular: false });
  });

  it('descuenta lo cumplido y no pide las previas de una cumplida', () => {
    const c = caminoA(rombo, 'm5', x => x.numero === 1 || x.numero === 2)!;
    expect(c.etapas.map(ns)).toEqual([[3], [4]]);
    expect(c.yaCumplidas).toBe(2);
    // La 4 está cumplida aunque falten sus previas: no queda nada por hacer
    expect(caminoA(rombo, 'm5', x => x.numero === 4)!.etapas).toEqual([]);
  });

  it('sin previas no hay etapas', () => {
    expect(caminoA(rombo, 'm6', nunca)).toEqual({ etapas: [], faltan: 0, yaCumplidas: 0, circular: false });
    expect(caminoA(rombo, 'x', nunca)).toBeNull();
  });

  it('con previas circulares termina y lo avisa', () => {
    const c = caminoA([m(1, [2]), m(2, [1]), m(3, [1]), m(4, [3])], 'm4', nunca)!;
    expect(c.circular).toBe(true);
    expect(c.faltan).toBe(3);
    expect(c.etapas.flat()).toHaveLength(3);
  });
});

describe('dibujo del mapa completo', () => {
  const carrera = [...Array(9)].map((_, i) => m(i + 1, [], 1)).concat([m(10, [1], 2), m(11, [9], 2)]);
  const seSolapan = (d: ReturnType<typeof dibujoFilas>) => {
    const c = [...d.cajas.values()];
    return c.some((a, i) => c.slice(i + 1).some(b =>
      a.x < b.x + b.ancho && b.x < a.x + a.ancho && a.y < b.y + b.alto && b.y < a.y + a.alto));
  };

  it('en el celular las que no entran pasan a otro renglón, sin salirse ni pisarse', () => {
    const d = dibujoFilas(carrera, 300);
    expect(d.cajas.size).toBe(11);
    expect(seSolapan(d)).toBe(false);
    for (const c of d.cajas.values()) {
      expect(c.x + CUADRO).toBeLessThanOrEqual(300);
      expect(c.y + CUADRO).toBeLessThanOrEqual(d.alto);
    }
    expect(d.cajas.get('m10')!.y).toBeGreaterThan(d.cajas.get('m9')!.y);
    expect(d.semestres.map(s => s.semestre)).toEqual([1, 2]);
  });

  it('en escritorio hay una columna por semestre', () => {
    const d = dibujoColumnas(carrera);
    expect(seSolapan(d)).toBe(false);
    expect(new Set([...d.cajas.values()].map(c => c.x)).size).toBe(2);
    expect(d.ancho).toBeGreaterThan(d.cajas.get('m10')!.x);
  });

  it('una carrera vacía o un ancho mínimo no rompen', () => {
    expect(dibujoFilas([], 300).cajas.size).toBe(0);
    expect(dibujoColumnas([]).cajas.size).toBe(0);
    expect(seSolapan(dibujoFilas(carrera, 10))).toBe(false);
  });

  it('la curva une el borde de una caja con el de la otra', () => {
    const a = { id: 'a', x: 0, y: 0, ancho: 10, alto: 10 };
    const b = { id: 'b', x: 50, y: 60, ancho: 10, alto: 10 };
    expect(curva(a, b, false)).toBe('M5 10 C5 22 55 48 55 60');
    expect(curva(a, b, true)).toBe('M10 5 C28 5 32 65 50 65');
  });
});

describe('configuración y colores', () => {
  it('al importar, la vista del mapa solo acepta las que existen', () => {
    expect(JSON.stringify(sanitizarConfigImportada({ vistaMapa: 'cadena' }))).toContain('"vistaMapa":"cadena"');
    expect(JSON.stringify(sanitizarConfigImportada({ vistaMapa: 'otra' }))).not.toContain('"vistaMapa":"otra"');
  });
  it('elige letra negra sobre colores claros', () => {
    expect(textoSobre('#FFD700')).toBe('#121212');
    expect(textoSobre('#1A237E')).toBe('#FFFFFF');
    // Números chicos del mapa sobre el verde de aprobada y el gris de por cursar.
    expect([textoSobre('#4CAF50', 3), textoSobre('#9E9E9E', 3)]).toEqual(['#121212', '#121212']);
  });
});
