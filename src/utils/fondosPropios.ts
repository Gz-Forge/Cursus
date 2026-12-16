/**
 * Imágenes de fondo elegidas en el celular. El selector las deja en la caché, que el sistema
 * puede vaciar: se copian a una carpeta propia de la app.
 */
import { Platform } from 'react-native';
import { Config, FondoPantalla, TemaPersonalizado } from '../types';

const CLAVES = ['fondoCarrera', 'fondoHorario', 'fondoMetricas', 'fondoConfig'] as const;

const esTemporal = (f?: FondoPantalla): f is FondoPantalla =>
  f?.tipo === 'imagen' && /^file:.*\/(cache|Caches)\//.test(f.valor);

const fondosDe = (t?: TemaPersonalizado) => CLAVES.map(k => t?.[k]);

/** Imágenes de la configuración que todavía están en la caché, sin repetir. */
export function fondosTemporales(config: Config): string[] {
  const temas = [config.temaPersonalizado, ...(config.temasGuardados ?? []).map(t => t.colores)];
  return [...new Set(temas.flatMap(fondosDe).filter(esTemporal).map(f => f.valor))];
}

/** Cambia las rutas según `nuevas` en el tema activo y en los guardados. */
export function reemplazarFondos(config: Config, nuevas: Record<string, string>): Partial<Config> {
  const tema = <T extends TemaPersonalizado | undefined>(t: T): T => {
    if (!t) return t;
    const out = { ...t };
    for (const k of CLAVES) {
      const f = out[k];
      if (f && nuevas[f.valor]) out[k] = { ...f, valor: nuevas[f.valor] };
    }
    return out;
  };
  return {
    temaPersonalizado: tema(config.temaPersonalizado),
    ...(config.temasGuardados
      ? { temasGuardados: config.temasGuardados.map(t => (t.colores ? { ...t, colores: tema(t.colores) } : t)) }
      : {}),
  };
}

/** Copia la imagen a la carpeta de la app y devuelve la ruta nueva. */
export async function conservarFondo(uri: string): Promise<string> {
  if (Platform.OS === 'web') return uri;
  const FS = await import('expo-file-system/legacy');
  const dir = `${FS.documentDirectory}Fondos/`;
  await FS.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
  const destino = `${dir}${uri.split('/').pop()}`;
  await FS.copyAsync({ from: uri, to: destino });
  return destino;
}

/** Pasa a la carpeta propia los fondos de versiones anteriores que sigan en la caché. null = no había nada que cambiar. */
export async function rescatarFondos(config: Config): Promise<Record<string, string> | null> {
  if (Platform.OS === 'web') return null;
  const nuevas: Record<string, string> = {};
  for (const uri of fondosTemporales(config)) {
    try { nuevas[uri] = await conservarFondo(uri); } catch { /* el sistema ya la borró: no hay qué rescatar */ }
  }
  return Object.keys(nuevas).length > 0 ? nuevas : null;
}
