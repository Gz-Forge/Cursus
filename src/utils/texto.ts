/** Sin tildes y en minúsculas. Es la única para comparar textos sin distinguirlos: usarla en todo buscador nuevo. */
export const sinTildes = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** "A", "A o B", "A, B o C"; "u" delante de "o": "Química u Óptica". */
export function unirConO(partes: string[]): string {
  const ultima = partes[partes.length - 1] ?? '';
  return partes.length < 2 ? ultima : `${partes.slice(0, -1).join(', ')} ${/^(h?o|8|11\b)/.test(sinTildes(ultima).trim()) ? 'u' : 'o'} ${ultima}`;
}

/** "A", "A y B", "A, B y C"; "e" delante de "i": "Física e Inglés". */
export function unirConY(partes: string[]): string {
  const ultima = partes[partes.length - 1] ?? '';
  return partes.length < 2 ? ultima : `${partes.slice(0, -1).join(', ')} ${/^h?i(?![aeou])/.test(sinTildes(ultima).trim()) ? 'e' : 'y'} ${ultima}`;
}

/** Nombre en un solo renglón, sin espacios de más. */
export const enUnRenglon = (s: string): string => s.replace(/\s+/g, ' ').trim();

/** Nombre para un archivo: sin los signos que un sistema no acepta. "Física I/II" → "Física_I-II". */
export const paraArchivo = (s: string): string =>
  enUnRenglon(s).replace(/[\\/:*?"<>|]/g, '-').replace(/ /g, '_').replace(/^\.+/, '').slice(0, 80).replace(/[\uD800-\uDBFF]$/, '') || 'materia';
