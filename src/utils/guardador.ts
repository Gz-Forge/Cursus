/**
 * Cola de guardado por perfil: siempre gana el último estado, reintenta si falla
 * y avisa cuando no pudo. Evita que un reintento viejo pise un cambio más nuevo.
 */
import { AppState } from '../types';

const ESPERAS_MS = [300, 1000];

export interface Guardador {
  /** Anota el estado para guardar. Resuelve true si quedó todo guardado. */
  encolar(id: string, estado: AppState): Promise<boolean>;
  /** Espera lo que esté en curso y reintenta lo pendiente. true = no queda nada sin guardar. */
  vaciar(): Promise<boolean>;
  /** Estado que todavía no se pudo guardar. */
  pendiente(id: string): AppState | undefined;
  olvidar(id: string): void;
}

export function crearGuardador(
  guardar: (id: string, estado: AppState) => Promise<void>,
  alCambiarError: (hayError: boolean) => void,
  esperar: (ms: number) => Promise<void> = ms => new Promise(r => setTimeout(r, ms)),
): Guardador {
  const pendientes = new Map<string, AppState>();
  let enCurso: Promise<boolean> | null = null;

  const guardarUno = async (id: string): Promise<boolean> => {
    for (let intento = 0; ; intento++) {
      const estado = pendientes.get(id);
      if (!estado) return true;
      try {
        await guardar(id, estado);
        // Si mientras tanto llegó uno más nuevo, queda pendiente y el bucle de afuera lo toma.
        if (pendientes.get(id) === estado) pendientes.delete(id);
        return true;
      } catch (e) {
        if (typeof __DEV__ !== 'undefined' && __DEV__) console.error('[guardador] fallo al guardar', id, e);
        if (intento >= ESPERAS_MS.length) return false;
        await esperar(ESPERAS_MS[intento]);
      }
    }
  };

  const procesar = async (): Promise<boolean> => {
    const fallidos = new Set<string>();
    for (;;) {
      const id = [...pendientes.keys()].find(k => !fallidos.has(k));
      if (id === undefined) break;
      if (!(await guardarUno(id))) fallidos.add(id);
    }
    enCurso = null; // sin await entre el break y esta línea: no se pierde ningún pedido
    const bien = pendientes.size === 0;
    alCambiarError(!bien);
    return bien;
  };

  const arrancar = (): Promise<boolean> => {
    if (enCurso) return enCurso;
    // El primer paso es asíncrono para que `enCurso` quede asignado antes de procesar.
    enCurso = Promise.resolve().then(procesar);
    return enCurso;
  };

  return {
    encolar: (id, estado) => { pendientes.set(id, estado); return arrancar(); },
    vaciar: () => (pendientes.size === 0 && !enCurso ? Promise.resolve(true) : arrancar()),
    pendiente: id => pendientes.get(id),
    olvidar: id => { pendientes.delete(id); },
  };
}
