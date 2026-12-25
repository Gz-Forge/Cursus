import { Dispatch, SetStateAction, useCallback, useEffect, useRef } from 'react';
import { Materia } from '../types';
import { modificarPerfil, useStore } from '../store/useStore';
import { showAviso } from './avisos';
import { avisoPeso } from './calculos';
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
  if (perfilActivoId !== perfil) {
    void modificarPerfil(perfil, e => (e.materias.some(x => x.id === materiaId)
      ? { ...e, materias: e.materias.map(x => (x.id === materiaId ? borrado.restaurar(x) : x)) }
      : null));
    return;
  }
  const m = materias.find(x => x.id === materiaId);
  if (!m) return;
  const restaurada = borrado.restaurar(m);
  guardarMateria(restaurada);
  avisarSiSobra(m, restaurada);
}

/** Si mientras tanto se agregó otra evaluación, al recuperar la borrada se pasa del 100%: se avisa. */
function avisarSiSobra(antes: Materia, despues: Materia): void {
  const aviso = avisoPeso(despues.evaluaciones);
  if (despues.evaluaciones.length > antes.evaluaciones.length && aviso?.startsWith('Sobran')) {
    showAviso('Evaluación recuperada', `${aviso}: revisá el peso de cada una.`);
  }
}

/**
 * Lo mismo, dentro del formulario de una materia. Si al tocar "Deshacer" ya se salió de la pantalla,
 * se aplica sobre la materia guardada; si se descartó, no hay nada que recuperar.
 */
export function useBorradoConDeshacer(form: Materia, setForm: Dispatch<SetStateAction<Materia>>) {
  const materiaId = form.id;
  const formRef = useRef(form);
  formRef.current = form;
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
        if (montado.current) {
          const restaurada = borrado.restaurar(formRef.current);
          setForm(borrado.restaurar);
          avisarSiSobra(formRef.current, restaurada);
        } else restaurarEnStore(perfil, materiaId, borrado);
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
