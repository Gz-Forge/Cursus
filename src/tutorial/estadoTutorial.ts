import { create } from 'zustand';
import { CONFIG_DEFAULT, useStore } from '../store/useStore';
import { storage } from '../utils/storage';
import { perfilesPropios } from '../utils/perfiles';
import { hoyIso } from '../utils/calendario';
import { showAviso } from '../utils/avisos';
import { sumarTemas } from '../theme/temasGuardados';
import { navegacion } from '../navigation/navegacion';
import { LECCIONES } from './tipos';
import { carreraEjemplo, MATERIA_EJEMPLO } from './carreraEjemplo';
import { Foto, REGLAS } from './reglas';
import { PESTANAS } from './tipos';
import {
  ajustesElegidos, aLugar, anterior, aPendiente, Guardado, GUARDADO_VACIO, leerGuardado, Lugar, pasoEn, siguiente, trasLeccion,
} from './motor';

const CLAVE = '@cursus_tutorial';
const NOMBRE_PERFIL = 'Tutorial';
const PAUSA_VERDE = 900;

export type Ventana = 'inicio' | 'elegir' | 'retomar' | 'caminos' | 'salir' | 'finLeccion' | 'final';

interface EstadoTutorial {
  guardado: Guardado;
  ventana: Ventana | null;
  /** Paso en curso; null si no se está haciendo el tutorial. */
  lugar: Lugar | null;
  hecho: boolean;
  achicada: boolean;
  ocupado: boolean;
  /** Capas que pueden dibujar el tutorial: la pantalla y cada ventana abierta. Lo dibuja la última. */
  capas: number[];
}

export const useTutorial = create<EstadoTutorial>(() => ({
  guardado: GUARDADO_VACIO, ventana: null, lugar: null, hecho: false, achicada: false, ocupado: false, capas: [],
}));

const set = (p: Partial<EstadoTutorial>) => useTutorial.setState(p);
const get = () => useTutorial.getState();
const foto = (): Foto => { const { materias, config } = useStore.getState(); return { materias, config }; };

let antes: Foto = foto();
let reloj: ReturnType<typeof setTimeout> | null = null;

function guardar(p: Partial<Guardado>): void {
  const guardado = { ...get().guardado, ...p };
  set({ guardado });
  // Si falla, a lo sumo se vuelve a ofrecer.
  storage.setItem(CLAVE, JSON.stringify(guardado)).catch(() => {});
}

export const perfilTutorial = () => useStore.getState().perfiles.find(p => p.tutorial) ?? null;
const enPerfilTutorial = () => perfilTutorial()?.id === useStore.getState().perfilActivoId;

/** Al abrir la app: ofrece empezar (instalación nueva) o seguir donde se dejó. */
export async function prepararTutorial(): Promise<void> {
  const guardado = leerGuardado(await storage.getItem(CLAVE).catch(() => null));
  set({ guardado });
  const { materias, perfiles } = useStore.getState();
  // `origen` queda en null al cerrar bien el tutorial: quien vuelve a su perfil de ejemplo a mirar no ve la ventana.
  if (enPerfilTutorial() && guardado.origen) set({ ventana: guardado.pendiente ? 'retomar' : 'final' });
  else if (!guardado.ofrecido && perfilesPropios(perfiles).length === 1 && materias.length === 0) set({ ventana: 'inicio' });
}

function irAPaso(lugar: Lugar): void {
  if (reloj) clearTimeout(reloj);
  reloj = null;
  antes = foto();
  set({ lugar, hecho: false, ventana: null });
  guardar({ pendiente: aPendiente(lugar) });
}

let destinoPendiente: { ruta: string; params: object } | null = null;

/**
 * Lleva a una pantalla. Con una ventana de la app abierta espera a que el usuario la cierre: al cambiar de pantalla,
 * Android la esconde pero sigue montada, y el tutorial quedaría dibujándose adentro, invisible.
 */
export function irALaPantalla(ruta: string, params: object = {}): void {
  if (!navegacion.isReady()) return;
  if (get().capas.length > 1) { destinoPendiente = { ruta, params }; return; }
  destinoPendiente = null;
  if (ruta === 'EditMateria') {
    const { materias } = useStore.getState();
    const m = materias.find(x => x.id === MATERIA_EJEMPLO) ?? materias[0];
    if (m) navegacion.navigate('EditMateria', { materiaId: m.id });
    return;
  }
  // `pop`: vuelve a las pestañas que ya están abiertas. Sin eso se apila otra copia y quedan dos de cada pantalla.
  if (PESTANAS.includes(ruta) || ruta === 'Tabs') navegacion.navigate('Tabs', { screen: ruta === 'Tabs' ? 'Carrera' : ruta }, { pop: true });
  else navegacion.navigate(ruta, params);
}

async function entrarAlPerfil(): Promise<boolean> {
  const st = useStore.getState();
  const propio = perfilTutorial();
  if (propio?.id === st.perfilActivoId) {
    if (!get().guardado.origen) guardar({ origen: st.perfiles.find(p => !p.tutorial)?.id ?? null });
    return true;
  }
  guardar({ origen: st.perfilActivoId });
  if (propio) await st.cambiarPerfil(propio.id);
  else {
    await st.crearPerfil(NOMBRE_PERFIL, { tutorial: true });
    await useStore.getState().reemplazarEstado(carreraEjemplo(hoyIso()), {
      ...CONFIG_DEFAULT,
      mostrarFelicitaciones: false, mostrarFelicitacionesAnio: false,
      tiposFormacion: ['Formación Básica', 'Formación Profesional', 'Formación General'],
    });
  }
  return true;
}

/** Empieza una lección (o sigue la que quedó a medias, si no se indica cuál). */
export async function empezarLeccion(indice?: number): Promise<void> {
  if (get().ocupado) return;
  set({ ocupado: true });
  try {
    guardar({ ofrecido: true });
    const lugar = indice === undefined ? aLugar(get().guardado.pendiente) ?? { leccion: 0, paso: 0 } : { leccion: indice, paso: 0 };
    if (!(await entrarAlPerfil())) return;
    const paso = pasoEn(lugar);
    if (!paso) return;
    irALaPantalla(paso.ruta);
    irAPaso(lugar);
    set({ achicada: false });
  } catch {
    showAviso('No pudimos abrir el tutorial', 'Revisá que haya espacio libre y probá de nuevo.');
  } finally {
    set({ ocupado: false });
  }
}

/** Hace, en orden, los temas marcados en la lista. */
export async function empezarTemas(ids: string[]): Promise<void> {
  const primera = LECCIONES.findIndex(l => ids.includes(l.id));
  if (primera < 0 || get().ocupado) return;
  guardar({ elegidas: LECCIONES.filter(l => ids.includes(l.id)).map(l => l.id) });
  await empezarLeccion(primera);
}

/** El usuario hizo lo que pedía el paso: se marca en verde y, tras un momento, se sigue. */
export function cumplirPaso(): void {
  const { lugar, hecho, ventana } = get();
  if (!lugar || hecho || ventana) return;
  set({ hecho: true });
  reloj = setTimeout(avanzar, PAUSA_VERDE);
}

export function avanzar(): void {
  const { lugar, guardado } = get();
  if (!lugar) return;
  if (reloj) clearTimeout(reloj);
  reloj = null;
  const sig = siguiente(lugar);
  if (sig) { irAPaso(sig); return; }
  const id = LECCIONES[lugar.leccion].id;
  const { sigue, elegidas } = trasLeccion(lugar.leccion, guardado.elegidas);
  // Lo próximo es la lección que sigue, también si se cierra la app en esta ventana.
  guardar({ hechas: [...new Set([...guardado.hechas, id])], elegidas, pendiente: sigue === null ? null : aPendiente({ leccion: sigue, paso: 0 }) });
  set({ hecho: false, ventana: sigue === null ? 'final' : 'finLeccion' });
}

export function retroceder(): void {
  const { lugar } = get();
  if (lugar && lugar.paso > 0) irAPaso(anterior(lugar));
}

/** Se cumple solo: cambió el perfil según la regla, o llegó un aviso de la pantalla. */
export function revisarRegla(): void {
  const { lugar, hecho, ventana } = get();
  const fin = lugar && !hecho && !ventana ? pasoEn(lugar)?.fin : null;
  if (!fin?.startsWith('estado:')) return;
  if (REGLAS[fin.slice(7)]?.(antes, foto())) cumplirPaso();
}

export function recibirAviso(evento: string): void {
  const { lugar } = get();
  if (lugar && pasoEn(lugar)?.fin === `evento:${evento}`) cumplirPaso();
}

/** El perfil activo dejó de ser el del tutorial (se cambió o se borró): se pausa sin molestar. */
export function revisarPerfil(): void {
  const { lugar, ocupado } = get();
  if (lugar && !ocupado && !enPerfilTutorial()) {
    if (reloj) clearTimeout(reloj);
    set({ lugar: null, ventana: null, hecho: false });
    showAviso('Tutorial en pausa', 'Podés retomarlo desde Ajustes > App.');
  }
}

export const abrirVentana = (ventana: Ventana | null) => set({ ventana });
export const achicar = (achicada: boolean) => set({ achicada });

/** La carrera a la que se vuelve al terminar: desde la que se entró o, si se borró, la primera. */
export function perfilDeVuelta() {
  const propios = useStore.getState().perfiles.filter(p => !p.tutorial);
  return propios.find(p => p.id === get().guardado.origen) ?? propios[0];
}

async function volverAlOrigen(): Promise<void> {
  const { perfilActivoId, cambiarPerfil } = useStore.getState();
  const destino = perfilDeVuelta();
  if (destino && destino.id !== perfilActivoId) await cambiarPerfil(destino.id);
}

/** Salir a mitad: se vuelve al perfil propio y queda anotado dónde seguir. */
export const salirDelTutorial = () => cerrarTutorial({ borrar: false, usarAjustes: false, seguirDespues: true });

export async function cerrarTutorial(o: { borrar: boolean; usarAjustes: boolean; seguirDespues?: boolean }): Promise<void> {
  if (get().ocupado) return;
  if (reloj) clearTimeout(reloj);
  set({ ocupado: true });
  try {
    const deTutorial = perfilTutorial();
    const elegidos = o.usarAjustes && enPerfilTutorial() ? ajustesElegidos(CONFIG_DEFAULT, useStore.getState().config) : {};
    await volverAlOrigen();
    if (Object.keys(elegidos).length > 0 && !enPerfilTutorial()) {
      const { config, actualizarConfig } = useStore.getState();
      actualizarConfig(elegidos.temasGuardados
        ? { ...elegidos, ...sumarTemas(config.temasGuardados ?? [], elegidos.temasGuardados, elegidos.temaGuardadoActivoId) }
        : elegidos);
    }
    if (o.borrar && deTutorial && !enPerfilTutorial()) {
      await useStore.getState().eliminarPerfil(deTutorial.id);
      guardar({ pendiente: null });
    }
    guardar({ origen: null, ...(o.seguirDespues ? {} : { elegidas: [] }) });
    irALaPantalla('Carrera');
    set({ lugar: null, hecho: false, ventana: useStore.getState().materias.length === 0 ? 'caminos' : null });
  } catch {
    showAviso('No pudimos cerrar el tutorial', 'Probá de nuevo.');
  } finally {
    set({ ocupado: false });
  }
}

/** "Continuar sin tutorial". */
export function omitirTutorial(): void {
  guardar({ ofrecido: true });
  set({ ventana: 'caminos' });
}

let contador = 0;
export function agregarCapaTutorial(): number {
  const id = ++contador;
  useTutorial.setState(s => ({ capas: [...s.capas, id] }));
  return id;
}
export function quitarCapaTutorial(id: number): void {
  useTutorial.setState(s => ({ capas: s.capas.filter(c => c !== id) }));
  const d = destinoPendiente;
  if (d && get().capas.length <= 1) setTimeout(() => irALaPantalla(d.ruta, d.params), 50);
}
