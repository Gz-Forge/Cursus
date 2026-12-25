/** Une las copias con el store, los ajustes y la carpeta visible. */
import { useStore, guardador, CONFIG_DEFAULT } from '../store/useStore';
import { almacenCopias } from './almacenCopias';
import {
  ArchivoCopia, MotivoCopia, PerfilCopia, construirCopia, datosDeId, debeCopiar, fechaUltimaRegular,
  firmaCopia, guardarCopia, leerCopia, nombreArchivo, ordenarIds, totalMaterias,
} from './copias';
import { guardarAjustesCopias, leerAjustesCopias } from './copiasAjustes';
import { borrarDeCarpeta, escribirEnCarpeta } from './copiasDestino';
import {
  PerfilDanadoError, hayLugarParaPerfil, apartarPerfilDanado, borrarDatosApartados, cargarMeta, cargarPerfilEstado,
  eliminarPerfilEstado, guardarMeta, guardarPerfilEstado, perfilesDanados,
  nombreLibre,
} from './perfiles';
import { APP_VERSION } from './novedades';

// Una operación por vez: una copia automática nunca se cruza con una restauración.
let cola: Promise<unknown> = Promise.resolve();
function enCola<T>(f: () => Promise<T>): Promise<T> {
  const r = cola.then(f, f);
  cola = r.catch(() => {});
  return r;
}

async function armar(motivo: MotivoCopia, ahora: number): Promise<ArchivoCopia> {
  const meta = await cargarMeta();
  // El perfil del tutorial es de ejemplo: no se copia.
  const perfiles = meta.perfiles.filter(p => !p.tutorial);
  const activoId = perfiles.some(p => p.id === meta.activoId) ? meta.activoId : perfiles[0]?.id ?? meta.activoId;
  const archivo = await construirCopia({
    perfiles, activoId, motivo, app: APP_VERSION, ahora,
    // Lo que está en memoria puede ser más nuevo que lo guardado (o no haberse podido guardar).
    estadoDe: async id => {
      const s = useStore.getState();
      if (id === s.perfilActivoId) return { materias: s.materias, config: s.config };
      return guardador.pendiente(id) ?? cargarPerfilEstado(id);
    },
  });
  // Un perfil dañado se lee vacío: copiarlo así haría pasar por buena una copia sin datos.
  const danado = perfilesDanados()[0];
  if (danado) throw new PerfilDanadoError(danado);
  return archivo;
}

async function guardarInterna(archivo: ArchivoCopia, ahora: number) {
  const { conservar } = await leerAjustesCopias();
  return guardarCopia(almacenCopias, archivo, ahora, conservar);
}

/** Copia manual. Devuelve el archivo para guardarlo afuera, aunque la copia interna falle. */
export function copiaManual(ahora = Date.now()): Promise<{ nombre: string; texto: string; interna: boolean }> {
  return enCola(async () => {
    const archivo = await armar('manual', ahora);
    const interna = await guardarInterna(archivo, ahora).then(() => true, () => false);
    return { nombre: nombreArchivo(new Date(ahora)), texto: JSON.stringify(archivo), interna };
  });
}

/** Copia antes de una acción que reemplaza o borra datos. Si no hay materias, no hay nada que copiar. */
export function copiaPrevia(motivo: MotivoCopia, ahora = Date.now()): Promise<void> {
  return enCola(async () => {
    const archivo = await armar(motivo, ahora);
    if (totalMaterias(archivo) > 0) await guardarInterna(archivo, ahora);
  });
}

async function copiarACarpeta(archivo: ArchivoCopia, ahora: number): Promise<void> {
  const a = await leerAjustesCopias();
  if (!a.carpeta) return;
  let creado: string;
  try {
    creado = await escribirEnCarpeta(a.carpeta.uri, nombreArchivo(new Date(ahora)), JSON.stringify(archivo));
  } catch {
    await guardarAjustesCopias({ errorCarpeta: true });
    return;
  }
  const lista = [creado, ...a.archivosCarpeta.filter(x => x !== creado)];
  for (const viejo of lista.slice(a.conservar)) await borrarDeCarpeta(viejo).catch(() => {});
  await guardarAjustesCopias({ archivosCarpeta: lista.slice(0, a.conservar), errorCarpeta: false });
}

/** Si se cumplió el plazo y hubo cambios, hace la copia. Devuelve true si la hizo. */
export function copiaAutomaticaSiToca(ahora = Date.now()): Promise<boolean> {
  return enCola(async () => {
    const { frecuenciaDias } = await leerAjustesCopias();
    if (frecuenciaDias === 0 || perfilesDanados().length > 0) return false;
    const ids = ordenarIds(await almacenCopias.listar());
    if (!debeCopiar(frecuenciaDias, fechaUltimaRegular(ids, ahora), ahora)) return false;
    const archivo = await armar('automatica', ahora);
    if (totalMaterias(archivo) === 0) return false;
    // Sin cambios desde la última automática o manual: no se repite.
    const ultima = ids.find(id => ['automatica', 'manual'].includes(datosDeId(id)!.motivo));
    const previa = ultima ? leerCopia(await almacenCopias.leer(ultima)) : null;
    if (previa && firmaCopia(previa) === firmaCopia(archivo)) return false;
    await guardarInterna(archivo, ahora);
    await copiarACarpeta(archivo, ahora);
    return true;
  });
}

export async function leerCopiaInterna(id: string): Promise<ArchivoCopia | null> {
  return leerCopia(await almacenCopias.leer(id));
}

const estadoDe = (p: PerfilCopia) => ({ materias: p.materias, config: p.config, modificadoEn: p.modificadoEn });

/** Deja la app con exactamente los perfiles de la copia. Llamar a copiaPrevia('restaurar') antes. */
export function restaurarTodo(a: ArchivoCopia): Promise<void> {
  return enCola(async () => {
    await guardador.vaciar();
    const anterior = await cargarMeta();
    for (const p of a.perfiles) {
      guardador.olvidar(p.id);
      await apartarPerfilDanado(p.id);
      await guardarPerfilEstado(p.id, estadoDe(p), { marcarModificado: false });
    }
    const ids = new Set(a.perfiles.map(p => p.id));
    await guardarMeta({
      activoId: ids.has(a.copia.activoId) ? a.copia.activoId : a.perfiles[0].id,
      perfiles: a.perfiles.map(({ id, nombre }) => ({ id, nombre })),
    });
    for (const p of anterior.perfiles) {
      if (ids.has(p.id)) continue;
      guardador.olvidar(p.id);
      await eliminarPerfilEstado(p.id);
    }
    await useStore.getState().cargar();
  });
}

/** Restaura un perfil: reemplaza el que tenga el mismo id o, si ya no existe, lo agrega. */
export function restaurarPerfil(p: PerfilCopia): Promise<'ok' | 'sin_lugar'> {
  return enCola(async () => {
    await guardador.vaciar();
    const meta = await cargarMeta();
    const existe = meta.perfiles.some(x => x.id === p.id);
    if (!existe && !hayLugarParaPerfil(meta.perfiles)) return 'sin_lugar';
    guardador.olvidar(p.id);
    await apartarPerfilDanado(p.id);
    await guardarPerfilEstado(p.id, estadoDe(p), { marcarModificado: false });
    const ficha = { id: p.id, nombre: nombreLibre(p.nombre, meta.perfiles, p.id) };
    await guardarMeta({
      ...meta,
      perfiles: existe ? meta.perfiles.map(x => (x.id === p.id ? ficha : x)) : [...meta.perfiles, ficha],
    });
    await useStore.getState().cargar();
    return 'ok';
  });
}

/** Última copia sana que tenga datos de ese perfil. */
export async function ultimaCopiaDePerfil(id: string): Promise<{ fecha: number; perfil: PerfilCopia } | null> {
  for (const idc of ordenarIds(await almacenCopias.listar())) {
    const a = leerCopia(await almacenCopias.leer(idc).catch(() => null));
    const perfil = a?.perfiles.find(p => p.id === id && p.materias.length > 0);
    if (perfil) return { fecha: datosDeId(idc)!.fecha, perfil };
  }
  return null;
}

/** Perfil dañado sin copia: aparta los datos originales y lo deja vacío. */
export function empezarVacio(id: string): Promise<void> {
  return enCola(async () => {
    guardador.olvidar(id);
    await apartarPerfilDanado(id);
    await guardarPerfilEstado(id, { materias: [], config: { ...CONFIG_DEFAULT } });
    await useStore.getState().cargar();
  });
}

export function borrarCopia(id: string): Promise<void> {
  return enCola(() => almacenCopias.borrar(id));
}

/** Borra las copias internas y los datos dañados apartados. No toca los perfiles ni los archivos fuera de la app. */
export function borrarTodasLasCopias(): Promise<void> {
  return enCola(async () => {
    for (const id of await almacenCopias.listar()) await almacenCopias.borrar(id);
    await borrarDatosApartados();
  });
}
