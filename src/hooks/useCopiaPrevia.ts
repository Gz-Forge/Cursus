import { useCallback } from 'react';
import { useAlert } from '../contexts/AlertContext';
import { MotivoCopia } from '../utils/copias';
import { copiaPrevia } from '../utils/copiasServicio';

/**
 * Copia antes de una acción que reemplaza o borra datos.
 * Devuelve true si se puede seguir: se hizo la copia, o falló y el usuario eligió seguir igual.
 */
export function useCopiaPrevia(): (motivo: MotivoCopia) => Promise<boolean> {
  const { showConfirm } = useAlert();
  return useCallback(async motivo => {
    try {
      await copiaPrevia(motivo);
      return true;
    } catch {
      return new Promise<boolean>(resolver => {
        showConfirm(
          'No pudimos hacer la copia previa',
          'Si seguís, no vas a poder volver atrás. Puede faltar espacio en el dispositivo.',
          () => resolver(true),
          { labelConfirmar: 'Seguir igual', destructivo: true, onCancelar: () => resolver(false) },
        );
      });
    }
  }, [showConfirm]);
}
