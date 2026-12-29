import type { Config, TemaPersonalizado } from '../types';
import { FONDOS } from './configImport';

/** Imágenes de fondo que un tema carga desde internet: el sitio que las tiene puede ver la conexión de quien lo usa. */
export interface ImagenesWeb {
  cantidad: number;
  /** Sitios de donde salen, sin repetir. */
  sitios: string[];
}

const esWeb = (valor: unknown): valor is string => typeof valor === 'string' && /^https?:\/\//i.test(valor);

/** "https://usuario@sitio.com:80/foto.jpg" → "sitio.com:80". */
const sitioDe = (url: string): string =>
  (url.replace(/^https?:\/\//i, '').split(/[/\\?#]/)[0].split('@').pop() ?? '').toLowerCase().slice(0, 60) || 'un sitio desconocido';

const temasDe = (config: Partial<Config>): TemaPersonalizado[] =>
  [config.temaPersonalizado, ...(config.temasGuardados ?? []).map(t => t.colores)].filter((t): t is TemaPersonalizado => !!t);

export function imagenesWebDe(config: Partial<Config> | undefined): ImagenesWeb {
  const urls = new Set(temasDe(config ?? {}).flatMap(t => FONDOS.flatMap(f => {
    const fondo = t[f];
    return fondo?.tipo === 'imagen' && esWeb(fondo.valor) ? [fondo.valor] : [];
  })));
  return { cantidad: urls.size, sitios: [...new Set([...urls].map(sitioDe))] };
}

/** La misma configuración sin esas imágenes: colores, temas e imágenes que vienen en el archivo quedan igual. */
export function sinImagenesWeb(config: Partial<Config>): Partial<Config> {
  const limpiar = (t: TemaPersonalizado): TemaPersonalizado => {
    const limpio = { ...t };
    for (const f of FONDOS) if (limpio[f]?.tipo === 'imagen' && esWeb(limpio[f]?.valor)) delete limpio[f];
    return limpio;
  };
  return {
    ...config,
    ...(config.temaPersonalizado ? { temaPersonalizado: limpiar(config.temaPersonalizado) } : {}),
    ...(config.temasGuardados
      ? { temasGuardados: config.temasGuardados.map(t => (t.colores ? { ...t, colores: limpiar(t.colores) } : t)) }
      : {}),
  };
}

/** Los sitios en una frase: "a.com", "a.com y b.com" o "a.com, b.com y 3 más". */
export function textoSitios(sitios: string[]): string {
  if (sitios.length <= 2) return sitios.join(' y ');
  return `${sitios.slice(0, 2).join(', ')} y ${sitios.length - 2} más`;
}
