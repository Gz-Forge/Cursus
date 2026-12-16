import { crearGuardador } from '../utils/guardador';

const est = (n: number): any => ({ materias: [], config: { n } });
const sinEspera = async () => {};

test('guarda siempre el último estado y en orden', async () => {
  const guardados: any[] = [];
  const g = crearGuardador(async (_, e) => { await Promise.resolve(); guardados.push((e.config as any).n); }, () => {}, sinEspera);
  g.encolar('p1', est(1));
  await Promise.resolve();
  await Promise.resolve();
  g.encolar('p1', est(2));
  expect(await g.encolar('p1', est(3))).toBe(true);
  expect(guardados[guardados.length - 1]).toBe(3);
  expect(g.pendiente('p1')).toBeUndefined();
});

test('reintenta y no avisa si al final guarda', async () => {
  let n = 0;
  const errores: boolean[] = [];
  const g = crearGuardador(async () => { if (++n < 3) throw new Error('x'); }, e => errores.push(e), sinEspera);
  expect(await g.encolar('p1', est(1))).toBe(true);
  expect(n).toBe(3);
  expect(errores).toEqual([false]);
});

test('si sigue fallando avisa, conserva lo pendiente y vaciar lo reintenta', async () => {
  let falla = true;
  const errores: boolean[] = [];
  const g = crearGuardador(async () => { if (falla) throw new Error('x'); }, e => errores.push(e), sinEspera);
  expect(await g.encolar('p1', est(1))).toBe(false);
  expect(g.pendiente('p1')).toEqual(est(1));
  falla = false;
  expect(await g.vaciar()).toBe(true);
  expect(errores).toEqual([true, false]);
});

test('un perfil que falla no frena a otro', async () => {
  const ok: string[] = [];
  const g = crearGuardador(async id => { if (id === 'p1') throw new Error('x'); ok.push(id); }, () => {}, sinEspera);
  g.encolar('p1', est(1));
  expect(await g.encolar('p2', est(2))).toBe(false);
  expect(ok).toEqual(['p2']);
});
