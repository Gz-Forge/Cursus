import { readFileSync } from 'fs';
import { join } from 'path';
import { desplazamientoHoy } from '../utils/horarioHoy';

const fuente = (r: string) => readFileSync(join(__dirname, '..', r), 'utf8');

describe('R22-8: la semana abre donde se vea hoy', () => {
  const anchos = [100, 50, 100, 50, 50, 50, 50];
  it('no se mueve si hoy ya entra', () => expect(desplazamientoHoy(anchos, 2, 350)).toBe(0));
  it('se mueve lo justo si hoy queda fuera', () => {
    expect(desplazamientoHoy(anchos, 5, 350)).toBe(50);
    expect(desplazamientoHoy(anchos, 6, 350)).toBe(100);
  });
  it('otra semana o medida desconocida: arranca en el primer día', () => {
    expect(desplazamientoHoy(anchos, -1, 350)).toBe(0);
    expect(desplazamientoHoy(anchos, 6, 0)).toBe(0);
  });
  it('un día más ancho que la pantalla se ve desde el comienzo', () => expect(desplazamientoHoy([100, 500], 1, 300)).toBe(100));
});

describe('ronda 22: lo que solo se ve en el teléfono', () => {
  it('R22-1: el menú cerrado no recibe toques', () => expect(fuente('components/FabSpeedDial.tsx')).toContain("pointerEvents={abierto ? 'auto' : 'none'}"));
  it.each(['contexts/AlertContext.tsx', 'components/ConfirmModal.tsx', 'components/BorrarTodoModal.tsx'])('R22-2 y R22-6: %s tiene tope de alto y se desplaza', r => {
    expect(fuente(r)).toContain("maxHeight: '100%'");
    expect(fuente(r)).toContain('<ScrollView');
  });
  it('R22-7: reintentar no borra lo escrito', () => expect(fuente('components/SyncDispositivosModal.tsx')).toMatch(/onPress=\{reintentar\}/));
  it('R22-9: las listas flotantes cuentan la barra de estado', () => {
    for (const r of ['components/SelectorDesplegable.tsx', 'components/FiltrosBusqueda.tsx']) expect(fuente(r)).toContain('altoBarraEstado()');
  });
});
