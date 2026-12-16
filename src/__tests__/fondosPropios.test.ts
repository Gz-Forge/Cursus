import { fondosTemporales, reemplazarFondos } from '../utils/fondosPropios';

const temp = 'file:///data/user/0/com.gzforge.cursus/cache/ImagePicker/a.png';
const propia = 'file:///data/user/0/com.gzforge.cursus/files/Fondos/b.png';
const img = (valor: string) => ({ tipo: 'imagen' as const, valor, movible: true });
const config: any = {
  temaPersonalizado: { acento: '#fff', fondoCarrera: img(temp), fondoHorario: img(propia), fondoConfig: { tipo: 'color', valor: '#000' } },
  temasGuardados: [{ id: 'x', colores: { fondoMetricas: img(temp) } }, { id: 'oscuro' }],
};

test('encuentra solo las que están en la caché, sin repetir', () => {
  expect(fondosTemporales(config)).toEqual([temp]);
  expect(fondosTemporales({} as any)).toEqual([]);
});

test('cambia la ruta en el tema activo y en los guardados, y no toca lo demás', () => {
  const r: any = reemplazarFondos(config, { [temp]: propia });
  expect(r.temaPersonalizado.fondoCarrera).toEqual(img(propia));
  expect(r.temaPersonalizado.fondoConfig.valor).toBe('#000');
  expect(r.temasGuardados[0].colores.fondoMetricas.valor).toBe(propia);
  expect(r.temasGuardados[1]).toEqual({ id: 'oscuro' });
  expect(config.temaPersonalizado.fondoCarrera.valor).toBe(temp);
});
