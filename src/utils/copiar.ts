import * as Clipboard from 'expo-clipboard';
import { showAviso } from './avisos';

/** Copia un texto y dice si se pudo: el navegador puede no dar permiso. */
export async function copiarConAviso(texto: string, mensaje = '', titulo = 'Copiado'): Promise<void> {
  const ok = await Clipboard.setStringAsync(texto).catch(() => false);
  if (ok) showAviso(titulo, mensaje);
  else showAviso('No se pudo copiar', 'Probá de nuevo. En la web, revisá que el navegador permita copiar.');
}
