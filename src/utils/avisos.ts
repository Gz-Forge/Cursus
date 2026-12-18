import { create } from 'zustand';
import { avisarTutorial } from '../tutorial/anclas';

/** Avisos breves: aparecen abajo y se van solos. Hay uno por vez; el nuevo reemplaza al anterior. */
export interface AccionAviso {
  label: string;
  onPress: () => void;
}

export interface Aviso {
  id: number;
  titulo: string;
  mensaje: string;
  accion?: AccionAviso;
}

export const DURACION_AVISO = 3000;
export const DURACION_AVISO_CON_ACCION = 6000;

/** Un texto largo se queda un poco más, para que dé tiempo a leerlo. */
export function duracionAviso(a: Pick<Aviso, 'titulo' | 'mensaje' | 'accion'>): number {
  if (a.accion) return DURACION_AVISO_CON_ACCION;
  const letras = a.titulo.length + a.mensaje.length;
  return Math.min(DURACION_AVISO_CON_ACCION, Math.max(DURACION_AVISO, letras * 60));
}

interface EstadoAvisos {
  aviso: Aviso | null;
  /** Capas que pueden dibujar el aviso: la pantalla y cada ventana abierta. Lo dibuja la última. */
  capas: number[];
}

export const useAvisos = create<EstadoAvisos>(() => ({ aviso: null, capas: [] }));

let contador = 0;
let reloj: ReturnType<typeof setTimeout> | null = null;

function detenerReloj(): void {
  if (reloj) clearTimeout(reloj);
  reloj = null;
}

/** Cierra el aviso visible; con `id`, solo si sigue siendo ese. */
export function cerrarAviso(id?: number): void {
  if (id !== undefined && useAvisos.getState().aviso?.id !== id) return;
  detenerReloj();
  useAvisos.setState({ aviso: null });
}

export function showAviso(titulo: string, mensaje = '', accion?: AccionAviso): void {
  detenerReloj();
  const aviso: Aviso = { id: ++contador, titulo, mensaje, accion };
  useAvisos.setState({ aviso });
  reloj = setTimeout(() => cerrarAviso(aviso.id), duracionAviso(aviso));
}

/** El sistema puede pedir más tiempo (opción de accesibilidad "Tiempo para actuar"). */
export function extenderAviso(id: number, ms: number): void {
  if (useAvisos.getState().aviso?.id !== id) return;
  detenerReloj();
  reloj = setTimeout(() => cerrarAviso(id), ms);
}

export function usarAccion(aviso: Aviso): void {
  // Un segundo toque mientras se va no repite la acción.
  if (useAvisos.getState().aviso?.id !== aviso.id) return;
  cerrarAviso(aviso.id);
  aviso.accion?.onPress();
  if (aviso.accion?.label === 'Deshacer') avisarTutorial('deshecho');
}

export function agregarCapa(): number {
  const id = ++contador;
  useAvisos.setState(s => ({ capas: [...s.capas, id] }));
  return id;
}

export function quitarCapa(id: number): void {
  useAvisos.setState(s => ({ capas: s.capas.filter(c => c !== id) }));
}
