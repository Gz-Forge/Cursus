/** Guardar o compartir un PNG (base64, sin el prefijo "data:"). */
import { Platform } from 'react-native';
import { isTauri } from './platform';
import type { ResultadoGuardar } from './copiasDestino';

const PNG = 'image/png';

async function archivoTemporal(nombre: string, base64: string): Promise<string> {
  const FS = await import('expo-file-system/legacy');
  const ruta = `${FS.cacheDirectory}${nombre}`;
  await FS.writeAsStringAsync(ruta, base64, { encoding: FS.EncodingType.Base64 });
  return ruta;
}

export async function guardarImagen(nombre: string, base64: string): Promise<ResultadoGuardar> {
  if (isTauri()) {
    const { save } = await import('@tauri-apps/plugin-dialog');
    const { writeFile } = await import('@tauri-apps/plugin-fs');
    const ruta = await save({ defaultPath: nombre, filters: [{ name: 'PNG', extensions: ['png'] }] });
    if (!ruta) return 'cancelada';
    await writeFile(ruta, Uint8Array.from(atob(base64), c => c.charCodeAt(0)));
    return 'guardada';
  }
  if (Platform.OS === 'web') {
    const a = document.createElement('a');
    a.href = `data:${PNG};base64,${base64}`;
    a.download = nombre;
    a.click();
    return 'descargada';
  }
  const { nativo } = await import('./nativo');
  if (!nativo?.guardarComo) throw new Error('Falta el módulo nativo');
  return nativo.guardarComo(await archivoTemporal(nombre, base64), nombre, PNG);
}

export async function compartirImagen(nombre: string, base64: string): Promise<void> {
  const Sharing = await import('expo-sharing');
  await Sharing.shareAsync(await archivoTemporal(nombre, base64), { mimeType: PNG, UTI: 'public.png', dialogTitle: 'Compartir imagen' });
}
