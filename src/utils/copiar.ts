import { Platform } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { showAviso } from './avisos';

/** Copia un texto y devuelve si se pudo. En la web, expo-clipboard dice que sí aunque el navegador se niegue. */
export async function copiarTexto(texto: string): Promise<boolean> {
  if (Platform.OS !== 'web') return Clipboard.setStringAsync(texto).catch(() => false);
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    // Sin permiso o sin https: queda la forma vieja, que sí avisa si no copió.
    const campo = document.createElement('textarea');
    campo.value = texto;
    campo.style.position = 'fixed';
    campo.style.opacity = '0';
    document.body.appendChild(campo);
    campo.select();
    try { return document.execCommand('copy'); } catch { return false; } finally { campo.remove(); }
  }
}

/** Copia un texto y dice si se pudo: el navegador puede no dar permiso. */
export async function copiarConAviso(texto: string, mensaje = '', titulo = 'Copiado'): Promise<void> {
  const ok = await copiarTexto(texto);
  if (ok) showAviso(titulo, mensaje);
  else showAviso('No se pudo copiar', 'Probá de nuevo. En la web, revisá que el navegador permita copiar.');
}
