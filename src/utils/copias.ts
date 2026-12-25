/**
 * Copias de seguridad: lógica pura, sin React ni acceso a archivos.
 * El archivo es una exportación completa (versión 2) con un campo extra `copia`,
 * así "Cargar datos" y las versiones anteriores de la app también lo pueden leer.
 */
import { repararMaterias } from './repararMaterias';
import { AppState, Config, Materia, Perfil } from '../types';

export type MotivoCopia =
  | 'automatica' | 'manual'
  | 'importar' | 'sincronizar' | 'borrar' | 'eliminar' | 'restaurar';

const MOTIVOS: MotivoCopia[] = ['automatica', 'manual', 'importar', 'sincronizar', 'borrar', 'eliminar', 'restaurar'];

export const TEXTO_MOTIVO: Record<MotivoCopia, string> = {
  automatica: 'Automática',
  manual: 'Manual',
  importar: 'Antes de importar',
  sincronizar: 'Antes de sincronizar',
  borrar: 'Antes de borrar todo',
  eliminar: 'Antes de eliminar un perfil',
  restaurar: 'Antes de restaurar',
};

/** Las copias previas a una acción se cuentan aparte: no desplazan a las automáticas ni a las manuales. */
export const CONSERVAR_PREVIAS = 5;

export interface PerfilCopia {
  id: string;
  nombre: string;
  materias: Materia[];
  config: Config;
  modificadoEn?: number;
}

export interface ArchivoCopia {
  version: 2;
  exportadoEn: string;
  perfiles: PerfilCopia[];
  copia: { version: 1; motivo: MotivoCopia; app: string; activoId: string };
}

/** Dónde se guardan las copias internas. Hay una implementación por plataforma y una en memoria para los tests. */
export interface AlmacenCopias {
  listar(): Promise<string[]>;
  leer(id: string): Promise<string | null>;
  escribir(id: string, texto: string): Promise<void>;
  borrar(id: string): Promise<void>;
}

export interface InfoCopia {
  id: string;
  fecha: number;
  motivo: MotivoCopia;
  /** false = el archivo no se puede leer: se muestra, pero no se puede restaurar. */
  sana: boolean;
  materias: number;
  perfiles: number;
  caracteres: number;
}

const esRegular = (m: MotivoCopia) => m === 'automatica' || m === 'manual';

export function idCopia(fecha: number, motivo: MotivoCopia): string {
  return `${fecha}_${motivo}`;
}

export function datosDeId(id: string): { fecha: number; motivo: MotivoCopia } | null {
  const m = /^(\d{10,16})_([a-z]+)$/.exec(id);
  if (!m || !MOTIVOS.includes(m[2] as MotivoCopia)) return null;
  return { fecha: Number(m[1]), motivo: m[2] as MotivoCopia };
}

/** Ids válidos, del más nuevo al más viejo. */
export function ordenarIds(ids: string[]): string[] {
  return ids.filter(id => datosDeId(id)).sort((a, b) => datosDeId(b)!.fecha - datosDeId(a)!.fecha);
}

/** "cursus-copia-2026-12-16-1530.json", en hora local. */
export function nombreArchivo(fecha: Date): string {
  const d = (n: number) => String(n).padStart(2, '0');
  return `cursus-copia-${fecha.getFullYear()}-${d(fecha.getMonth() + 1)}-${d(fecha.getDate())}-${d(fecha.getHours())}${d(fecha.getMinutes())}.json`;
}

export async function construirCopia(o: {
  perfiles: Perfil[];
  activoId: string;
  estadoDe: (id: string) => Promise<AppState>;
  motivo: MotivoCopia;
  app: string;
  ahora: number;
}): Promise<ArchivoCopia> {
  const perfiles: PerfilCopia[] = [];
  for (const p of o.perfiles) {
    const e = await o.estadoDe(p.id);
    perfiles.push({
      id: p.id, nombre: p.nombre, materias: e.materias ?? [], config: e.config,
      ...(e.modificadoEn !== undefined ? { modificadoEn: e.modificadoEn } : {}),
    });
  }
  return {
    version: 2,
    exportadoEn: new Date(o.ahora).toISOString(),
    perfiles,
    copia: { version: 1, motivo: o.motivo, app: o.app, activoId: o.activoId },
  };
}

const esObjeto = (v: unknown): v is Record<string, any> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Lee y valida el texto de una copia interna. null = dañada. */
export function leerCopia(texto: string | null): ArchivoCopia | null {
  if (!texto) return null;
  try {
    const d = JSON.parse(texto);
    if (!esObjeto(d) || d.version !== 2 || !esObjeto(d.copia) || d.copia.version !== 1) return null;
    if (!Array.isArray(d.perfiles) || d.perfiles.length === 0) return null;
    const bien = d.perfiles.every((p: unknown) =>
      esObjeto(p) && typeof p.id === 'string' && typeof p.nombre === 'string' &&
      Array.isArray(p.materias) && repararMaterias(p.materias) !== null && esObjeto(p.config));
    return bien ? (d as ArchivoCopia) : null;
  } catch {
    return null;
  }
}

export function totalMaterias(a: ArchivoCopia): number {
  return a.perfiles.reduce((n, p) => n + p.materias.length, 0);
}

/** Dos copias con la misma firma tienen los mismos datos (no mira la fecha ni el motivo). */
export function firmaCopia(a: ArchivoCopia): string {
  return JSON.stringify(a.perfiles.map(({ modificadoEn, ...resto }) => resto));
}

const inicioDelDia = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };

/**
 * Si ya toca hacer la copia automática. Cuenta días de calendario: con "cada día",
 * abrir la app hoy a las 8 alcanza aunque la copia de ayer haya sido a las 9.
 */
export function debeCopiar(frecuenciaDias: number, ultima: number | null, ahora: number): boolean {
  if (frecuenciaDias <= 0) return false;
  if (ultima === null || ultima > ahora) return true; // nunca hubo, o se atrasó el reloj
  const dias = Math.round((inicioDelDia(ahora) - inicioDelDia(ultima)) / 86_400_000);
  return dias >= frecuenciaDias;
}

/**
 * Qué copias sobran. Llamar solo después de verificar una copia nueva: la más nueva nunca se borra.
 * Las de fecha futura (se hicieron con el reloj adelantado) cuentan como las más viejas.
 */
export function idsABorrar(ids: string[], conservar: number, ahora: number = Date.now()): string[] {
  const futura = (id: string) => datosDeId(id)!.fecha > ahora;
  const todas = ordenarIds(ids);
  const orden = [...todas.filter(id => !futura(id)), ...todas.filter(futura)];
  const regulares = orden.filter(id => esRegular(datosDeId(id)!.motivo));
  const previas = orden.filter(id => !esRegular(datosDeId(id)!.motivo));
  return [...regulares.slice(Math.max(1, conservar)), ...previas.slice(CONSERVAR_PREVIAS)];
}

/** Fecha de la última copia automática o manual, sin contar las de fecha futura. */
export function fechaUltimaRegular(ids: string[], ahora: number = Date.now()): number | null {
  const id = ordenarIds(ids).find(i => esRegular(datosDeId(i)!.motivo) && datosDeId(i)!.fecha <= ahora);
  return id ? datosDeId(id)!.fecha : null;
}

/** Escribe, vuelve a leer para verificar y recién entonces borra las que sobran. */
export async function guardarCopia(
  almacen: AlmacenCopias, archivo: ArchivoCopia, fecha: number, conservar: number,
): Promise<string> {
  const id = idCopia(fecha, archivo.copia.motivo);
  const texto = JSON.stringify(archivo);
  await almacen.escribir(id, texto);
  if ((await almacen.leer(id)) !== texto) {
    await almacen.borrar(id).catch(() => {});
    throw new Error('La copia no se pudo verificar');
  }
  try {
    for (const viejo of idsABorrar(await almacen.listar(), conservar, fecha)) {
      if (viejo !== id) await almacen.borrar(viejo);
    }
  } catch {
    // La copia nueva ya está a salvo; las que sobran se borran la próxima vez.
  }
  return id;
}

export async function listarCopias(almacen: AlmacenCopias): Promise<InfoCopia[]> {
  const infos: InfoCopia[] = [];
  for (const id of ordenarIds(await almacen.listar())) {
    const texto = await almacen.leer(id).catch(() => null);
    const a = leerCopia(texto);
    infos.push({
      id, ...datosDeId(id)!, sana: a !== null,
      materias: a ? totalMaterias(a) : 0, perfiles: a?.perfiles.length ?? 0, caracteres: texto?.length ?? 0,
    });
  }
  return infos;
}
