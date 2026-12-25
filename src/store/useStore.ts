import { create } from 'zustand';
import { Materia, Config, AppState, Perfil } from '../types';
import {
  migrarSiNecesario,
  cargarMeta,
  guardarMeta,
  cargarPerfilEstado,
  guardarPerfilEstado,
  eliminarPerfilEstado,
  claveMeta,
  clavePerfil,
  recortarNombre,
  nombreLibre,
  hayLugarParaPerfil,
  perfilesPropios,
} from '../utils/perfiles';
import { renumerarMaterias, calcularEstadoFinal, ajustarFechaPlazo, ajustarFechasPlazo } from '../utils/calculos';
import { cambiarPrevias } from '../utils/previas';
import { migrarPeriodosExamen } from '../utils/periodosExamen';
import { migrarTemas } from '../theme/temasGuardados';
import { registrarUso } from '../utils/oportunidades';
import { crearGuardador } from '../utils/guardador';
import { restaurarMateria } from '../utils/deshacer';
import { showAviso } from '../utils/avisos';

export const CONFIG_DEFAULT: Config = {
  tema: 'oscuro',
  notaMaxima: 12,
  umbralExoneracion: 85,
  umbralAprobacion: 60,
  umbralPorExamen: 45,
  mostrarNotaComo: 'numero',
  umbralExamenExoneracion: 55,
  usarEstadoAprobado: true,
  aprobadoHabilitaPrevias: false,
  oportunidadesExamenDefault: 3,
  tiposFormacion: [],
  abrevTeorica: 'T',
  abrevPractica: 'P',
  abrevParcial: '★',
  abrevOtro: 'O',
  labelTeorica: 'Teórica',
  labelPractica: 'Práctica',
  labelParcial: 'Parcial',
  labelOtro: 'Otro',
  mostrarNombreCompletoEnBloque: false,
  modoExamen: 'manual',
  periodosExamen: [],
  fechasEjecutadas: [],
  tarjetaCreditosBadge: 'da',
  tarjetaBadgeOrden: 'da_primero',
  tarjetaMostrarNota: true,
  tarjetaNota: 'numero',
  tarjetaPrevias: 'todas',
  tarjetaPreviasFormato: 'numero_nombre',
  tarjetaAvisoPrevias: true,
  tarjetaAvisoCreditos: true,
  tarjetaAvisoCreditosExtendida: true,
  tarjetaTipoFormacion: true,
  tarjetaCreditosExtendida: 'ambos',
  tarjetaMostrarToggleCursando: true,
  coloresHorario: {},
  horarioMostrarEvaluaciones: true,
  horarioPrimerDia: 'lunes',
  horarioFiltroOcultos: [],
  horarioFiltroOcultarEvaluaciones: false,
  horarioMostrarLineaHoraActual: true,
  barraProgresoEvaluaciones: true,
  mostrarCuantoNecesitas: true,
  cuantoNecesitasVista: 'escalera',
  encabezadoSemestreEstilo: 'materias',
  encabezadoSemestreCreditos: false,
  encabezadoSemestreCreditosCuenta: 'exonerados',
  carreraCifrasEstilo: 'simple',
  creditosModalAgruparTipo: false,
  tarjetaDiseno: 'clasica',
  metricasCreditosContar: 'exonerados_aprobados',
  vistaMapa: 'semestre',
  metricasOcultas: [],
  cuelloBotellaUmbral: 3,
  cuelloBotellaSoloSiguiente: false,
  cuelloBotellaSemestresAdelante: 1,
  cuelloBotellaMostrarCursando: true,
  plazoExamenAnios: 0,
  plazoExamenAplica: 'ambas',
  semestreExpandidoMap: {},
  mostrarFelicitaciones: true,
  frasesUsadas: [],
  mostrarFelicitacionesAnio: true,
  frasesAnioUsadas: [],
  horarioCuentaRegresiva: true,
  idioma: 'es',
  mostrarNovedadesAlActualizar: true,
  logros: [],
};

interface Store extends AppState {
  cargado: boolean;
  /** true si el último guardado falló después de reintentar: hay cambios solo en memoria. */
  errorGuardado: boolean;
  perfilActivoId: string;
  perfiles: Perfil[];

  cargar: () => Promise<void>;
  guardarMateria: (m: Materia) => void;
  reemplazarMaterias: (nuevas: Materia[]) => void;
  /** Reemplaza materias y configuración del perfil activo en una sola escritura. */
  reemplazarEstado: (materias: Materia[], config: Config) => Promise<void>;
  /** Punto 125: vacía las materias y deja la config de fábrica en el perfil activo (conserva el perfil y su nombre). */
  borrarDatosPerfilActivo: () => Promise<void>;
  /** Borra la materia y devuelve la función que la recupera (no hace nada si ya se cambió de perfil). */
  eliminarMateria: (id: string, numero: number) => () => void;
  actualizarConfig: (c: Partial<Config>) => void;
  /** `veces`: cuántos períodos terminaron (default 1). Devuelve las que se quedaron sin oportunidades. */
  decrementarPeriodoExamen: (veces?: number) => Materia[];
  /** Otra pestaña guardó `clave`: toma esos datos, para no pisarlos con los de esta. Solo web. */
  recargarDeOtraPestana: (clave: string) => Promise<void>;

  cambiarPerfil: (id: string) => Promise<void>;
  crearPerfil: (nombre: string, extra?: Pick<Perfil, 'tutorial'>) => Promise<void>;
  renombrarPerfil: (id: string, nombre: string) => Promise<void>;
  eliminarPerfil: (id: string) => Promise<void>;
}

/**
 * Config de un perfil recién leído del storage: aplica las migraciones sobre la config guardada
 * (antes de mezclarla con los defaults, porque si no `periodosExamen: []` taparía las fechas viejas)
 * y la mezcla con CONFIG_DEFAULT. `migrada` indica que hay que volver a persistir.
 */
function configDeEstado(estado: AppState): { config: Config; migrada: boolean; materias: Materia[] } {
  const cambiosPeriodos = migrarPeriodosExamen((estado.config ?? {}) as Config);
  const cambiosTemas = migrarTemas((estado.config ?? {}) as Config);
  const cambios = cambiosPeriodos || cambiosTemas ? { ...(cambiosPeriodos ?? {}), ...(cambiosTemas ?? {}) } : null;
  const config: Config = { ...CONFIG_DEFAULT, ...estado.config, ...(cambios ?? {}) };
  // Se podía escribir 2,5: la cuenta nunca llegaba justo a cero.
  const oport = config.oportunidadesExamenDefault;
  if (!Number.isInteger(oport)) config.oportunidadesExamenDefault = Math.max(1, Math.floor(oport) || 1);
  // 2.1.0: migración idempotente del plazo para examen (solo completa fechas que faltan, si el plazo está activo).
  const materiasOrig = estado.materias ?? [];
  const materias = ajustarFechasPlazo(materiasOrig, config);
  return {
    config,
    materias,
    migrada: cambios !== null || materias !== materiasOrig,
  };
}

let ultimaAccion: Promise<unknown> = Promise.resolve();
/** Las acciones sobre la lista de perfiles van de a una: cada una la lee y la escribe entera. */
function enFila<A extends unknown[]>(accion: (...a: A) => Promise<void>): (...a: A) => Promise<void> {
  return (...a) => {
    const turno = ultimaAccion.then(() => accion(...a));
    ultimaAccion = turno.catch(() => {});
    return turno;
  };
}

/** Fecha de hoy 'YYYY-MM-DD' en hora local. */
function hoyLocalIso(): string {
  const d = new Date();
  const dos = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}

/** Único camino para guardar cambios del store (ver guardador.ts). */
export const guardador = crearGuardador(
  guardarPerfilEstado,
  hayError => {
    if (useStore.getState().errorGuardado !== hayError) useStore.setState({ errorGuardado: hayError });
  },
);

export const useStore = create<Store>((set, get) => ({
  materias: [],
  config: CONFIG_DEFAULT,
  cargado: false,
  errorGuardado: false,
  perfilActivoId: '',
  perfiles: [],

  cargar: async () => {
    await migrarSiNecesario();
    const meta = await cargarMeta();
    // Se leen todos para detectar perfiles dañados apenas abre la app, no al cambiar de perfil.
    for (const p of meta.perfiles) if (p.id !== meta.activoId) await cargarPerfilEstado(p.id);
    const estado = await cargarPerfilEstado(meta.activoId);
    const { config, migrada, materias: materiasMigradas } = configDeEstado(estado);
    if (migrada) {
      // Con await: si quedara en segundo plano podría terminar después de un cambio del usuario y pisarlo.
      try {
        await guardarPerfilEstado(meta.activoId, { materias: materiasMigradas, config }, { marcarModificado: false });
      } catch (e) {
        if (typeof __DEV__ !== 'undefined' && __DEV__) console.error('[store] cargar: fallo al persistir la migración', e);
      }
    }
    set({
      materias: materiasMigradas,
      config,
      perfilActivoId: meta.activoId,
      perfiles: meta.perfiles,
      cargado: true,
    });
  },

  recargarDeOtraPestana: async (clave) => {
    const { perfilActivoId, cargado } = get();
    if (!cargado) return;
    if (clave === claveMeta) {
      const meta = await cargarMeta();
      if (meta.perfiles.some(p => p.id === perfilActivoId)) set({ perfiles: meta.perfiles });
      else await get().cargar(); // la otra pestaña borró este perfil
      return;
    }
    if (clave !== clavePerfil(perfilActivoId)) return;
    const { config, materias } = configDeEstado(await cargarPerfilEstado(perfilActivoId));
    // Lo que se esté guardando acá es más nuevo que lo que llegó.
    if (guardador.pendiente(perfilActivoId) || get().perfilActivoId !== perfilActivoId) return;
    set({ materias, config });
  },

  guardarMateria: (materia) => {
    const { perfilActivoId, config, materias } = get();
    const renumeradas = renumerarMaterias(materias, ajustarFechaPlazo(materia, config));
    set({ materias: renumeradas });
    guardador.encolar(perfilActivoId, { materias: renumeradas, config });
  },

  reemplazarMaterias: (nuevasIn) => {
    const { perfilActivoId, config } = get();
    const nuevas = ajustarFechasPlazo(nuevasIn, config);
    set({ materias: nuevas });
    guardador.encolar(perfilActivoId, { materias: nuevas, config });
  },

  reemplazarEstado: async (materiasIn, config) => {
    const { perfilActivoId } = get();
    const materias = ajustarFechasPlazo(materiasIn, config);
    // Primero se guarda: si falla, la pantalla sigue mostrando lo que había.
    await guardador.vaciar();
    await guardarPerfilEstado(perfilActivoId, { materias, config });
    guardador.olvidar(perfilActivoId);
    set({ materias, config, errorGuardado: false });
  },

  borrarDatosPerfilActivo: async () => {
    await get().reemplazarEstado([], { ...CONFIG_DEFAULT });
  },

  eliminarMateria: (id, numero) => {
    const { perfilActivoId, config, materias } = get();
    const sinEliminada = materias.filter(m => !(m.id === id && m.numero === numero));
    // Limpiar referencias a la materia eliminada en todas las demás
    const nuevas = sinEliminada.map(m => ({
      ...m,
      ...cambiarPrevias(m, n => (n === numero ? undefined : n)),
      esPreviaDe: m.esPreviaDe.filter(n => n !== numero),
    }));
    set({ materias: nuevas });
    guardador.encolar(perfilActivoId, { materias: nuevas, config });

    const borrada = materias.find(m => m.id === id && m.numero === numero);
    return () => {
      if (!borrada) return;
      void modificarPerfil(perfilActivoId, ahora => (ahora.materias.some(m => m.id === borrada.id) ? null : {
        config: ahora.config,
        // Si nada cambió desde entonces, vuelve todo exactamente igual.
        materias: ahora.materias === nuevas
          ? materias
          : ajustarFechasPlazo(restaurarMateria(ahora.materias, materias, borrada), ahora.config),
      }));
    };
  },

  actualizarConfig: (parcial) => {
    const { perfilActivoId, materias, config: configActual } = get();
    const config = { ...configActual, ...parcial };
    // 2.1.0: al cambiar el plazo para examen, las materias que ya están en un estado al que aplica empiezan hoy.
    const plazoCambio = parcial.plazoExamenAnios !== undefined || parcial.plazoExamenAplica !== undefined;
    const materiasNuevas = plazoCambio ? ajustarFechasPlazo(materias, config) : materias;
    set(materiasNuevas !== materias ? { config, materias: materiasNuevas } : { config });
    guardador.encolar(perfilActivoId, { materias: materiasNuevas, config });
  },

  decrementarPeriodoExamen: (veces = 1) => {
    const { perfilActivoId, materias, config } = get();
    const antes = new Map(materias.map(m => [m.id, m.oportunidadesExamen]));
    const hoy = hoyLocalIso();
    const nuevas = materias.map(m => {
      const estado = calcularEstadoFinal(m, config);
      if (estado === 'aprobado' || estado === 'reprobado') {
        let usada = m;
        for (let i = 0; i < Math.min(veces, m.oportunidadesExamen); i++) {
          usada = { ...registrarUso(usada, hoy, 'periodo'), oportunidadesExamen: usada.oportunidadesExamen - 1 };
        }
        // Si se queda sin oportunidades pasa a recursar: ajustarFechaPlazo le borra la fecha del plazo.
        return ajustarFechaPlazo(usada, config);
      }
      return m;
    });
    set({ materias: nuevas });
    guardador.encolar(perfilActivoId, { materias: nuevas, config });
    return nuevas.filter(
      m => m.oportunidadesExamen === 0 && (antes.get(m.id) ?? 0) > 0,
    );
  },

  cambiarPerfil: enFila(async (id: string) => {
    const { perfilActivoId } = get();
    if (id === perfilActivoId) return;
    if (!(await guardador.vaciar())) throw new Error('Hay cambios sin guardar');
    // No se persiste el perfil activo aquí: cada mutación (guardarMateria, eliminarMateria,
    // actualizarConfig) ya persiste al storage inmediatamente. Un save redundante aquí
    // compite en escritura async con esas mutaciones (race condition R3-06).
    if (!(await cargarMeta()).perfiles.some(p => p.id === id)) return; // se borró mientras esperaba
    const estado = await cargarPerfilEstado(id);
    const { config, migrada, materias: materiasMigradas } = configDeEstado(estado);
    if (migrada) {
      await guardarPerfilEstado(id, { materias: materiasMigradas, config }, { marcarModificado: false });
    }
    const meta = await cargarMeta();
    await guardarMeta({ ...meta, activoId: id });
    set({
      materias: materiasMigradas,
      config,
      perfilActivoId: id,
    });
  }),

  crearPerfil: enFila(async (nombre: string, extra?: Pick<Perfil, 'tutorial'>) => {
    if (!(await guardador.vaciar())) throw new Error('Hay cambios sin guardar');
    const meta = await cargarMeta();
    if (!extra?.tutorial && !hayLugarParaPerfil(meta.perfiles)) return;
    let n = Date.now();
    while (meta.perfiles.some(p => p.id === `p${n}`)) n++;
    const id = `p${n}`;
    const nuevoEstado: AppState = { materias: [], config: CONFIG_DEFAULT };
    // guardar estado actual antes de cambiar
    await guardarPerfilEstado(get().perfilActivoId, { materias: get().materias, config: get().config }, { marcarModificado: false });
    await guardarPerfilEstado(id, nuevoEstado);
    const nuevaMeta: PerfilesMeta = {
      activoId: id,
      perfiles: [...meta.perfiles, { id, nombre: extra?.tutorial ? recortarNombre(nombre) : nombreLibre(nombre, meta.perfiles), ...extra }],
    };
    await guardarMeta(nuevaMeta);
    set({
      materias: [],
      config: CONFIG_DEFAULT,
      perfilActivoId: id,
      perfiles: nuevaMeta.perfiles,
    });
  }),

  renombrarPerfil: enFila(async (id: string, nombre: string) => {
    const meta = await cargarMeta();
    const nuevaMeta = {
      ...meta,
      perfiles: meta.perfiles.map(p =>
        p.id === id ? { ...p, nombre: nombreLibre(nombre, meta.perfiles, id) } : p,
      ),
    };
    await guardarMeta(nuevaMeta);
    set({ perfiles: nuevaMeta.perfiles });
  }),

  eliminarPerfil: enFila(async (id: string) => {
    const meta = await cargarMeta();
    const borrado = meta.perfiles.find(p => p.id === id);
    if (!borrado) return;
    // El último perfil propio no se borra, aunque quede el del tutorial.
    if (!borrado.tutorial && perfilesPropios(meta.perfiles).length <= 1) return;
    await guardador.vaciar();
    const nuevosPerfiles = meta.perfiles.filter(p => p.id !== id);
    // Con dos pestañas, el perfil en uso acá puede no ser el último que se guardó como activo.
    const enUso = get().perfilActivoId === id;
    const nuevoActivoId =
      nuevosPerfiles.some(p => p.id === meta.activoId) ? meta.activoId : (perfilesPropios(nuevosPerfiles)[0] ?? nuevosPerfiles[0]).id;
    const nuevaMeta: PerfilesMeta = { activoId: nuevoActivoId, perfiles: nuevosPerfiles };
    // El que queda en uso se lee antes de borrar: si falla, no se borró nada.
    const siguiente = enUso ? configDeEstado(await cargarPerfilEstado(nuevoActivoId)) : null;
    guardador.olvidar(id);
    await eliminarPerfilEstado(id);
    await guardarMeta(nuevaMeta);
    if (siguiente) {
      const { config, migrada, materias: materiasMigradas } = siguiente;
      if (migrada) {
        await guardarPerfilEstado(nuevoActivoId, { materias: materiasMigradas, config }, { marcarModificado: false });
      }
      set({
        materias: materiasMigradas,
        config,
        perfilActivoId: nuevoActivoId,
        perfiles: nuevosPerfiles,
      });
    } else {
      set({ perfiles: nuevosPerfiles });
    }
  }),
}));

/**
 * Cambia los datos de un perfil, esté en uso o no: "Deshacer" puede tocarse después de cambiar de perfil.
 * `cambiar` devuelve null si no hay nada que hacer. Con otro perfil en uso, avisa dónde quedó el cambio.
 */
export async function modificarPerfil(id: string, cambiar: (estado: AppState) => AppState | null): Promise<void> {
  const enUso = (): boolean => {
    const { perfilActivoId, materias, config } = useStore.getState();
    if (perfilActivoId !== id) return false;
    const nuevo = cambiar({ materias, config });
    if (nuevo) {
      useStore.setState(nuevo);
      guardador.encolar(id, nuevo);
    }
    return true;
  };
  if (enUso()) return;
  const perfil = (await cargarMeta()).perfiles.find(p => p.id === id);
  if (!perfil) {
    showAviso('No se pudo deshacer', 'Ese perfil ya no existe.');
    return;
  }
  const { materias, config } = configDeEstado(await cargarPerfilEstado(id));
  if (enUso()) return; // mientras se leía, se volvió a ese perfil
  const nuevo = cambiar({ materias, config });
  if (!nuevo) return;
  await guardarPerfilEstado(id, nuevo);
  showAviso(`Recuperado en "${perfil.nombre}"`, '');
}

// re-export type helper
type PerfilesMeta = import('../types').PerfilesMeta;
