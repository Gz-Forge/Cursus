import { repararConfig } from './configImport';
import { sinPreviaPropia } from './previas';
import { repararMaterias } from './repararMaterias';
import { storage } from './storage';
import { AppState, Perfil, PerfilesMeta } from '../types';

export const MAX_PERFILES = 3;
export const MAX_NOMBRE = 20;
/** Recorta sin partir un emoji por la mitad. */
export function recortarNombre(nombre: string): string {
  let out = '';
  for (const letra of nombre.trim()) {
    if (out.length + letra.length > MAX_NOMBRE) break;
    out += letra;
  }
  return out;
}

// ── Perfil del tutorial ──────────────────────────────────────────────────────
// Es oculto: no se lista, no cuenta para el tope y solo se usa durante el tutorial.

type ConMarca = { id: string; tutorial?: boolean };
/** Perfiles del usuario: sin el del tutorial. */
/** Hay otro perfil propio con ese nombre (sin mirar mayúsculas ni tildes). */
export function nombreRepetido(nombre: string, ps: (ConMarca & { id: string; nombre: string })[], salvo?: string): boolean {
  const igual = (s: string) => recortarNombre(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return ps.some(p => !p.tutorial && p.id !== salvo && igual(p.nombre) === igual(nombre));
}

/** El nombre, o "Nombre 2", "Nombre 3"… si ya hay un perfil que se llama así. */
export function nombreLibre(nombre: string, ps: (ConMarca & { id: string; nombre: string })[], salvo?: string): string {
  const base = recortarNombre(nombre);
  let libre = base;
  for (let n = 2; nombreRepetido(libre, ps, salvo); n++) {
    const fin = ` ${n}`;
    let corto = '';
    for (const letra of base) {
      if (corto.length + letra.length + fin.length > MAX_NOMBRE) break;
      corto += letra;
    }
    libre = corto.trim() + fin;
  }
  return libre;
}

export const perfilesPropios = <T extends ConMarca>(ps: T[]): T[] => ps.filter(p => !p.tutorial);
/** Para el selector: los propios, más el del tutorial solo mientras se está en él. */
export const perfilesALaVista = <T extends ConMarca>(ps: T[], activoId: string): T[] =>
  ps.filter(p => !p.tutorial || p.id === activoId);
/** El tope de perfiles cuenta solo los propios. */
export const hayLugarParaPerfil = (ps: ConMarca[]): boolean => perfilesPropios(ps).length < MAX_PERFILES;

const KEY_META = '@tabla_cursos_perfiles_meta';
/** Segunda copia de la lista de perfiles (nombres, activo y cuál es el del tutorial), por si se pierde la primera. */
const KEY_META_RESPALDO = '@tabla_cursos_meta_respaldo';
const KEY_LEGACY = '@tabla_cursos_state';
const PREFIJO_PERFIL = '@tabla_cursos_perfil_';
const keyPerfil = (id: string) => `${PREFIJO_PERFIL}${id}`;
export { KEY_META as claveMeta, keyPerfil as clavePerfil };
const PREFIJO_DANADO = '@tabla_cursos_danado_';
const keyDanado = (id: string) => `${PREFIJO_DANADO}${id}`;

// ── Perfiles dañados ─────────────────────────────────────────────────────────
// Un perfil que no se puede leer queda bloqueado para escritura hasta que el usuario
// decida, así ningún guardado automático pisa los datos originales.

/** id → texto original, o null si ni siquiera se pudo leer. */
const danados = new Map<string, string | null>();
const oyentesDanados = new Set<() => void>();
const avisarDanados = () => oyentesDanados.forEach(f => f());

export const perfilesDanados = (): string[] => [...danados.keys()];
export function suscribirDanados(f: () => void): () => void {
  oyentesDanados.add(f);
  return () => { oyentesDanados.delete(f); };
}

export class PerfilDanadoError extends Error {
  constructor(id: string) { super(`El perfil ${id} está dañado`); this.name = 'PerfilDanadoError'; }
}

function marcarDanado(id: string, raw: string | null) {
  if (danados.has(id) && danados.get(id) === raw) return;
  danados.set(id, raw);
  avisarDanados();
}

function desmarcarDanado(id: string) {
  if (danados.delete(id)) avisarDanados();
}

/** Guarda el texto original aparte y desbloquea el perfil. Si no se puede guardar aparte, falla y sigue bloqueado. */
export async function apartarPerfilDanado(id: string): Promise<void> {
  const raw = danados.get(id);
  if (raw) {
    // Si ya había uno apartado no se pisa: puede ser el que tenía todo.
    let clave = keyDanado(id);
    for (let n = 2; ; n++) {
      const previo = await storage.getItem(clave);
      if (previo === null || previo === raw) break;
      clave = `${keyDanado(id)}_${n}`;
    }
    await storage.setItem(clave, raw);
  }
  desmarcarDanado(id);
}

/** Borra los textos originales guardados por `apartarPerfilDanado`. */
export async function borrarDatosApartados(): Promise<void> {
  for (const k of await storage.getAllKeys()) if (k.startsWith(PREFIJO_DANADO)) await storage.removeItem(k);
}

function interpretarEstado(raw: string): AppState | null {
  try {
    const e = JSON.parse(raw);
    if (!e || typeof e !== 'object' || !Array.isArray(e.materias)) return null;
    const reparadas = repararMaterias(e.materias);
    if (!reparadas) return null;
    const materias = sinPreviaPropia(reparadas);
    const config = repararConfig(e.config);
    return materias === e.materias && config === e.config ? (e as AppState) : { ...e, materias, config };
  } catch {
    return null;
  }
}

const CONFIG_DEFAULT_PARCIAL = {
  tema: 'oscuro' as const,
  notaMaxima: 12,
  umbralExoneracion: 85,
  umbralAprobacion: 60,
  umbralPorExamen: 45,
  mostrarNotaComo: 'numero' as const,
  umbralExamenExoneracion: 55,
  usarEstadoAprobado: true,
  aprobadoHabilitaPrevias: false,
  oportunidadesExamenDefault: 3,
  tiposFormacion: [] as string[],
  abrevTeorica: 'T',
  abrevPractica: 'P',
  abrevParcial: '★',
  abrevOtro: 'O',
  labelTeorica: 'Teórica',
  labelPractica: 'Práctica',
  labelParcial: 'Parcial',
  labelOtro: 'Otro',
  mostrarNombreCompletoEnBloque: false,
  modoExamen: 'manual' as const,
  periodosExamen: [] as import('../types').PeriodoExamen[],
  fechasEjecutadas: [] as string[],
  tarjetaCreditosBadge: 'da' as const,
  tarjetaBadgeOrden: 'da_primero' as const,
  tarjetaMostrarNota: true,
  tarjetaNota: 'numero' as const,
  tarjetaPrevias: 'todas' as const,
  tarjetaPreviasFormato: 'numero_nombre' as const,
  tarjetaAvisoPrevias: true,
  tarjetaAvisoCreditos: true,
  tarjetaAvisoCreditosExtendida: true,
  tarjetaTipoFormacion: true,
  tarjetaCreditosExtendida: 'ambos' as const,
  tarjetaMostrarToggleCursando: true,
  coloresHorario: {} as Record<string, Partial<Record<import('../types').TipoBloque, import('../types').ColorBloque>>>,
  horarioMostrarEvaluaciones: true,
  horarioPrimerDia: 'lunes' as const,
  horarioFiltroOcultos: [] as import('../types').TipoBloque[],
  horarioFiltroOcultarEvaluaciones: false,
  horarioMostrarLineaHoraActual: true,
  mostrarFelicitaciones: true,
  frasesUsadas: [] as number[],
};

/**
 * Ejecutar al iniciar la app. Si existe el state legacy y no existe la meta,
 * migra los datos existentes al perfil "p1" y elimina la clave legacy.
 * Si no existe nada, crea un perfil vacío "p1".
 */
export async function migrarSiNecesario(): Promise<void> {
  const metaRaw = await storage.getItem(KEY_META);
  if (metaRaw) { // ya migrado
    if (interpretarMeta(metaRaw)) await respaldarMeta(metaRaw);
    return;
  }

  // Se perdió la lista de perfiles pero los perfiles están: reconstruirla, nunca pisarlos.
  const recuperada = await reconstruirMeta();
  if (recuperada) {
    await guardarMeta(recuperada);
    return;
  }

  const legacyRaw = await storage.getItem(KEY_LEGACY);
  let estadoLegacy: AppState | null = null;
  if (legacyRaw) {
    try {
      estadoLegacy = JSON.parse(legacyRaw);
    } catch {
      // Datos legacy corruptos: se guardan aparte y se arranca con estado vacío
      await storage.setItem(keyDanado('legacy'), legacyRaw);
      estadoLegacy = null;
    }
  }
  const estado: AppState = estadoLegacy ?? { materias: [], config: { ...CONFIG_DEFAULT_PARCIAL } };

  const meta: PerfilesMeta = {
    activoId: 'p1',
    perfiles: [{ id: 'p1', nombre: 'Perfil 1' }],
  };

  await storage.setItem(keyPerfil('p1'), JSON.stringify(estado));
  await storage.setItem(KEY_META, JSON.stringify(meta));

  if (legacyRaw) {
    await storage.removeItem(KEY_LEGACY);
  }
}

/** Arma la lista de perfiles a partir de los que hay guardados. null si no hay ninguno. */
async function reconstruirMeta(): Promise<PerfilesMeta | null> {
  const ids = (await storage.getAllKeys())
    .filter(k => k.startsWith(PREFIJO_PERFIL))
    .map(k => k.slice(PREFIJO_PERFIL.length))
    .sort();
  if (ids.length === 0) return null;
  // Con el respaldo vuelven los nombres, el orden, el activo y la marca del tutorial.
  const raw = await storage.getItem(KEY_META_RESPALDO).catch(() => null);
  const respaldo = raw ? interpretarMeta(raw) : null;
  const conocidos = (respaldo?.perfiles ?? []).filter(p => ids.includes(p.id));
  const nuevos = ids.filter(id => !conocidos.some(p => p.id === id));
  const perfiles = [...conocidos, ...nuevos.map((id, i) => ({ id, nombre: `Perfil ${conocidos.length + i + 1}` }))];
  const activoId = respaldo && ids.includes(respaldo.activoId) ? respaldo.activoId : perfiles[0].id;
  return { ...respaldo, activoId, perfiles };
}

/** Si falla no importa: la lista principal ya se guardó. */
async function respaldarMeta(texto: string): Promise<void> {
  try { await storage.setItem(KEY_META_RESPALDO, texto); } catch { /* sin respaldo */ }
}

function interpretarMeta(raw: string): PerfilesMeta | null {
  try {
    const m = JSON.parse(raw);
    if (!m || !Array.isArray(m.perfiles) || m.perfiles.length === 0) return null;
    if (!m.perfiles.every((p: any) => typeof p?.id === 'string' && typeof p?.nombre === 'string')) return null;
    const activoId = m.perfiles.some((p: any) => p.id === m.activoId) ? m.activoId : m.perfiles[0].id;
    return { ...m, activoId };
  } catch {
    return null;
  }
}

export async function cargarMeta(): Promise<PerfilesMeta> {
  const raw = await storage.getItem(KEY_META);
  const leida = raw ? interpretarMeta(raw) : null;
  if (leida) return leida;
  // Meta ausente o corrupta: reconstruirla con los perfiles que existan
  let meta = await reconstruirMeta();
  if (!meta) {
    meta = { activoId: 'p1', perfiles: [{ id: 'p1', nombre: 'Perfil 1' }] };
    // Con su contenido: un perfil de la lista sin contenido se toma como dañado.
    await storage.setItem(keyPerfil('p1'), JSON.stringify({ materias: [], config: { ...CONFIG_DEFAULT_PARCIAL } }));
  }
  await guardarMeta(meta);
  return meta;
}

export async function guardarMeta(meta: PerfilesMeta): Promise<void> {
  const texto = JSON.stringify(meta);
  await storage.setItem(KEY_META, texto);
  await respaldarMeta(texto);
}

/** Lee un perfil. Si está dañado o falta su contenido devuelve uno vacío, lo marca y bloquea los guardados sobre él. */
export async function cargarPerfilEstado(id: string): Promise<AppState> {
  const vacio: AppState = { materias: [], config: { ...CONFIG_DEFAULT_PARCIAL } };
  let raw: string | null;
  try {
    raw = await storage.getItem(keyPerfil(id));
  } catch {
    marcarDanado(id, null);
    return vacio;
  }
  // Todo perfil de la lista tiene contenido desde que se crea: si no está, se perdió y hay que avisar.
  const estado = raw ? interpretarEstado(raw) : null;
  if (!estado) {
    marcarDanado(id, raw);
    return vacio;
  }
  desmarcarDanado(id);
  return estado;
}

/**
 * Guarda el estado de un perfil y anota cuándo se modificó (punto 16).
 * Con `marcarModificado: false` (guardados de resguardo, sin cambios del
 * usuario) se conserva la fecha anterior.
 */
export async function guardarPerfilEstado(
  id: string,
  estado: AppState,
  opciones: { marcarModificado?: boolean } = {},
): Promise<void> {
  if (danados.has(id)) throw new PerfilDanadoError(id);
  let modificadoEn: number | undefined = Date.now();
  if (opciones.marcarModificado === false) {
    modificadoEn = estado.modificadoEn;
    if (modificadoEn === undefined) {
      try {
        const previo = await storage.getItem(keyPerfil(id));
        modificadoEn = previo ? (JSON.parse(previo) as AppState).modificadoEn : undefined;
      } catch { modificadoEn = undefined; }
    }
  }
  await storage.setItem(keyPerfil(id), JSON.stringify({ ...estado, modificadoEn }));
}

export async function eliminarPerfilEstado(id: string): Promise<void> {
  await storage.removeItem(keyPerfil(id));
  desmarcarDanado(id);
}
