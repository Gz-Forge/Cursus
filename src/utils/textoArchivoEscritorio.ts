import { readTextFile } from '@tauri-apps/plugin-fs';
import { textoDeArchivo } from './textoArchivo';

/** Lee un archivo en el escritorio. */
export async function leerTextoEscritorio(ruta: string): Promise<string> {
  const utf8 = await readTextFile(ruta);
  if (!utf8.includes('\uFFFD')) return utf8;
  // La misma lectura (con su mismo permiso), dejando cada byte como un carácter.
  const crudo = await readTextFile(ruta, { encoding: 'x-user-defined' } as Parameters<typeof readTextFile>[1]);
  return textoDeArchivo(utf8, Uint8Array.from(crudo, c => c.charCodeAt(0) & 0xFF));
}
