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

/**
 * Sin caracteres de control, de ancho cero ni marcas que dan vuelta la escritura: vienen al copiar de un PDF, no se ven,
 * y hacen que un nombre parezca otro. El que une emojis (U+200D) se deja.
 */
export const sinInvisibles = (s: string): string =>
  s.replace(/[\u0000-\u0008\u000e-\u001f\u007f-\u009f\u00ad\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '');

/** Nombre en un solo renglón, sin espacios de más. Vacío si no tiene nada que se vea. */
export const enUnRenglon = (s: string): string => {
  const limpio = sinInvisibles(s).replace(/\s+/g, ' ').trim();
  return /^[\s\u200c\u200d\ufe0f]*$/.test(limpio) ? '' : limpio;
};

/** Nombre para un archivo: sin los signos que un sistema no acepta. "Física I/II" → "Física_I-II". */
export const paraArchivo = (s: string): string =>
  enUnRenglon(s).replace(/[\\/:*?"<>|]/g, '-').replace(/ /g, '_').replace(/^\.+/, '').slice(0, 80).replace(/[\uD800-\uDBFF]$/, '') || 'materia';
