/** Lo que está dentro de un bloque ```json, o entre la primera llave o corchete y el último. */
function recortarJson(texto: string): string | null {
  const cerco = texto.match(/```[a-z]*\s*\n([\s\S]*?)\n?\s*```/i);
  if (cerco) return cerco[1];
  const desde = texto.search(/[[{]/);
  const hasta = Math.max(texto.lastIndexOf(']'), texto.lastIndexOf('}'));
  return desde >= 0 && hasta > desde ? texto.slice(desde, hasta + 1) : null;
}

/** Sin comentarios ni comas de más, que una IA suele dejar. Lo que está entre comillas no se toca. */
const sinComentarios = (texto: string): string => texto
  .replace(/"(?:\\.|[^"\\])*"|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, x => (x[0] === '"' ? x : ''))
  .replace(/"(?:\\.|[^"\\])*"|,(?=\s*[}\]])/g, x => (x[0] === '"' ? x : ''));

/**
 * `JSON.parse` que acepta la marca invisible (BOM) que agrega el Bloc de notas al principio del archivo,
 * el texto que una IA pone alrededor del JSON, los comentarios y las comas de más.
 */
export const leerJson = (texto: string): any => {
  const limpio = texto.replace(/^\uFEFF/, '');
  try {
    return JSON.parse(limpio);
  } catch (error) {
    const recorte = recortarJson(limpio);
    for (const intento of [recorte, sinComentarios(limpio), recorte && sinComentarios(recorte)]) {
      if (!intento) continue;
      try { return JSON.parse(intento); } catch { /* se prueba el siguiente */ }
    }
    // Si de ninguna forma se entiende, el error que sirve es el del texto original.
    throw error;
  }
};
