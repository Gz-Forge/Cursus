/** Copias fuera de la app: guardar en el dispositivo, compartir (Drive y otras) y carpeta visible. */
import { Platform } from 'react-native';
import { isTauri } from './platform';
import * as web from './fileIOWeb';

export type ResultadoGuardar = 'guardada' | 'descargada' | 'cancelada';

const JSON_MIME = 'application/json';

/** iPhone usa una sola hoja para las dos cosas ("Guardar en Archivos" y Drive están ahí). */
export const tieneGuardarAparte = Platform.OS !== 'ios';
export const tieneCompartir = Platform.OS !== 'web';
/** Carpeta visible elegida por el usuario: Android y escritorio. En iPhone, Copias ya se ve en Archivos. */
export const tieneCarpeta = Platform.OS === 'android' || isTauri();

const sinExt = (nombre: string) => nombre.replace(/\.json$/, '');

async function escribirSaf(carpeta: string, nombre: string, texto: string): Promise<string> {
  const { StorageAccessFramework: SAF } = await import('expo-file-system/legacy');
  const uri = await SAF.createFileAsync(carpeta, sinExt(nombre), JSON_MIME);
  await SAF.writeAsStringAsync(uri, texto);
  return uri;
}

export async function guardarEnDispositivo(nombre: string, texto: string): Promise<ResultadoGuardar> {
  if (isTauri()) {
    const { save } = await import('@tauri-apps/plugin-dialog');
    const { writeTextFile } = await import('@tauri-apps/plugin-fs');
    const ruta = await save({ defaultPath: nombre, filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (!ruta) return 'cancelada';
    await writeTextFile(ruta, texto);
    return 'guardada';
  }
  if (Platform.OS === 'web') {
    await web.exportarArchivo(nombre, texto);
    return 'descargada';
  }
  // "Guardar como" del sistema: no pide acceso a carpetas y deja elegir cualquier lugar.
  const { nativo } = await import('./nativo');
  if (!nativo?.guardarComo) throw new Error('Falta el módulo nativo');
  const ruta = await archivoTemporal(nombre, texto);
  return nativo.guardarComo(ruta, nombre, JSON_MIME);
}

async function archivoTemporal(nombre: string, texto: string): Promise<string> {
  const FS = await import('expo-file-system/legacy');
  const ruta = `${FS.cacheDirectory}${nombre}`;
  await FS.writeAsStringAsync(ruta, texto);
  return ruta;
}

/** Abre el menú de compartir del sistema. No informa si el usuario terminó de enviar el archivo. */
export async function compartirCopia(nombre: string, texto: string): Promise<void> {
  const Sharing = await import('expo-sharing');
  const ruta = await archivoTemporal(nombre, texto);
  await Sharing.shareAsync(ruta, { mimeType: JSON_MIME, UTI: 'public.json', dialogTitle: 'Guardar copia' });
}

/** "content://…/tree/primary%3ADocuments%2FCursus" → "Documents/Cursus". */
export function nombreCarpeta(uri: string): string {
  if (!uri.startsWith('content://')) return uri;
  const ultimo = decodeURIComponent(uri.split('/').pop() ?? uri);
  return ultimo.includes(':') ? ultimo.slice(ultimo.indexOf(':') + 1) || 'Almacenamiento' : ultimo;
}

export async function elegirCarpeta(): Promise<{ uri: string; nombre: string } | null> {
  if (isTauri()) {
    const { open } = await import('@tauri-apps/plugin-dialog');
    const ruta = await open({ directory: true, multiple: false, recursive: true });
    return typeof ruta === 'string' ? { uri: ruta, nombre: ruta } : null;
  }
  const { StorageAccessFramework: SAF } = await import('expo-file-system/legacy');
  const permiso = await SAF.requestDirectoryPermissionsAsync();
  return permiso.granted ? { uri: permiso.directoryUri, nombre: nombreCarpeta(permiso.directoryUri) } : null;
}

/** Devuelve la ruta del archivo creado. */
export async function escribirEnCarpeta(carpeta: string, nombre: string, texto: string): Promise<string> {
  if (isTauri()) {
    const { join } = await import('@tauri-apps/api/path');
    const { writeTextFile } = await import('@tauri-apps/plugin-fs');
    const ruta = await join(carpeta, nombre);
    await writeTextFile(ruta, texto);
    return ruta;
  }
  return escribirSaf(carpeta, nombre, texto);
}

export async function borrarDeCarpeta(archivo: string): Promise<void> {
  if (isTauri()) {
    const { remove } = await import('@tauri-apps/plugin-fs');
    await remove(archivo);
    return;
  }
  const { StorageAccessFramework: SAF } = await import('expo-file-system/legacy');
  await SAF.deleteAsync(archivo, { idempotent: true });
}
