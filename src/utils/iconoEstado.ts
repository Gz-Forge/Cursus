/** Ícono de estado: un emoji (o un par), o hasta 3 letras o números. Va en cada tarjeta y no puede tapar el nombre. */
export function recortarIcono(texto: string): string {
  const simbolos = [...texto.trim()];
  // Los emojis de tecla (1️⃣) llevan un número pero son un solo dibujo.
  const conLetras = /[\p{L}\p{N}]/u.test(texto) && !texto.includes('\u20E3');
  return simbolos.slice(0, conLetras ? 3 : 8).join('').trim();
}
