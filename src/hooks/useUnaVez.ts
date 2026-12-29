import { useCallback, useRef } from 'react';

/** Lo que tarda la pantalla en cambiar después de terminar: un toque en ese momento también es repetido. */
const COLA_MS = 400;

/**
 * Para acciones que tardan (hacer una copia, crear un perfil, subir datos): mientras una está en marcha,
 * los toques repetidos no la empiezan de nuevo.
 */
export function useUnaVez(): <T>(accion: () => Promise<T>) => Promise<T | undefined> {
  const enCurso = useRef(false);
  return useCallback(async accion => {
    if (enCurso.current) return undefined;
    enCurso.current = true;
    try {
      return await accion();
    } finally {
      setTimeout(() => { enCurso.current = false; }, COLA_MS);
    }
  }, []);
}
