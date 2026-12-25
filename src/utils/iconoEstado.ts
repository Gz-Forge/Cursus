/** Separa en dibujos: une lo que se ve como un solo emoji (familias, tonos de piel, teclas, banderas). */
function dibujos(texto: string): string[] {
  const lista: string[] = [];
  for (const c of texto) {
    const previo = lista[lista.length - 1];
    const seUne = previo !== undefined && (
      /^[\p{M}\u200D\u{1F3FB}-\u{1F3FF}\u{E0020}-\u{E007F}]$/u.test(c)
      || previo.endsWith('\u200D')
      || (/^[\u{1F1E6}-\u{1F1FF}]$/u.test(c) && /^[\u{1F1E6}-\u{1F1FF}]$/u.test(previo)));
    if (seUne) lista[lista.length - 1] = previo + c;
    else lista.push(c);
  }
  return lista;
}

/** Ícono de estado: un emoji (o un par), o hasta 3 letras o números. Va en cada tarjeta y no puede tapar el nombre. */
export function recortarIcono(texto: string): string {
  const lista = dibujos(texto.trim());
  // Los emojis de tecla (1️⃣) llevan un número pero son un solo dibujo.
  if (/[\p{L}\p{N}]/u.test(texto) && !texto.includes('\u20E3')) return lista.slice(0, 3).join('').trim();
  // Nunca se corta un emoji por la mitad: entran los que quepan enteros, y el primero siempre.
  let corto = '';
  for (const d of lista) {
    if (corto && [...corto + d].length > 8) break;
    corto += d;
  }
  return corto.trim();
}
