import { Dispatch, SetStateAction, useCallback, useEffect, useRef } from 'react';
import { Materia } from '../types';
import { useStore } from '../store/useStore';
import { showAviso } from './avisos';
import { Borrado } from './deshacer';

/** Borra algo de una materia ya guardada y ofrece deshacerlo. */
export function borrarEnMateria(materia: Materia, borrado: Borrado | null, texto: string): void {
  if (!borrado) return;
  const perfil = useStore.getState().perfilActivoId;
  useStore.getState().guardarMateria(borrado.quitar(materia));
  showAviso(texto, '', { label: 'Deshacer', onPress: () => restaurarEnStore(perfil, materia.id, borrado) });
}

function restaurarEnStore(perfil: string, materiaId: string, borrado: Borrado): void {
  const { perfilActivoId, materias, guardarMateria } = useStore.getState();
  if (perfilActivoId !== perfil) return;
  const m = materias.find(x => x.id === materiaId);
  if (m) guardarMateria(borrado.restaurar(m));
}

/**
 * Lo mismo, dentro del formulario de una materia. Si al tocar "Deshacer" ya se salió de la pantalla,
 * se aplica sobre la materia guardada; si se descartó, no hay nada que recuperar.
 */
export function useBorradoConDeshacer(materiaId: string, setForm: Dispatch<SetStateAction<Materia>>) {
  const montado = useRef(true);
  useEffect(() => {
    montado.current = true;
    return () => { montado.current = false; };
  }, []);

  return useCallback((borrado: Borrado | null, texto: string) => {
    if (!borrado) return;
    const perfil = useStore.getState().perfilActivoId;
    setForm(borrado.quitar);
    showAviso(texto, '', {
      label: 'Deshacer',
      onPress: () => {
        if (montado.current) setForm(borrado.restaurar);
        else restaurarEnStore(perfil, materiaId, borrado);
      },
    });
  }, [materiaId, setForm]);
}

/** "Evaluación borrada", "Grupo borrado"… con el nombre si tiene. */
export function textoEvaluacionBorrada(b: { nombre: string; tipo: string } | null): string {
  if (!b) return '';
  if (b.tipo === 'prueba') return `${b.nombre}: prueba borrada`;
  const que = b.tipo === 'grupo' ? 'grupo borrado' : 'evaluación borrada';
  return b.nombre ? `${b.nombre}: ${que}` : que.charAt(0).toUpperCase() + que.slice(1);
}
