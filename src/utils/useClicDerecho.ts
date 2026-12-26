import { RefObject, useEffect, useRef } from 'react';
import { Platform } from 'react-native';

/**
 * Web y escritorio: hace algo con el clic derecho sobre ese elemento, sin abrir el menú del navegador.
 * Sin `alHacer` no escucha. El elemento puede aparecer y desaparecer.
 */
export function useClicDerecho(ref: RefObject<unknown>, alHacer?: () => void): void {
  const accion = useRef(alHacer);
  accion.current = alHacer;
  const puesto = useRef<{ nodo: HTMLElement; quitar: () => void } | null>(null);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const nodo = alHacer ? (ref.current as HTMLElement | null) : null;
    if ((puesto.current?.nodo ?? null) === nodo) return;
    puesto.current?.quitar();
    puesto.current = null;
    if (!nodo || typeof nodo.addEventListener !== 'function') return;
    const alClic = (e: Event) => {
      e.preventDefault();
      accion.current?.();
    };
    nodo.addEventListener('contextmenu', alClic);
    puesto.current = { nodo, quitar: () => nodo.removeEventListener('contextmenu', alClic) };
  });

  useEffect(() => () => {
    puesto.current?.quitar();
    puesto.current = null;
  }, []);
}
