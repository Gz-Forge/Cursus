/** Lo que está dentro de un bloque ```json, o entre la primera llave o corchete y el último. */
function recortarJson(texto: string): string | null {
  const cerco = texto.match(/```[a-z]*\s*\n([\s\S]*?)\n?\s*```/i);
  if (cerco) return cerco[1];
  const desde = texto.search(/[[{]/);
  const hasta = Math.max(texto.lastIndexOf(']'), texto.lastIndexOf('}'));
  return desde >= 0 && hasta > desde ? texto.slice(desde, hasta + 1) : null;
}

/**
 * `JSON.parse` que acepta la marca invisible (BOM) que agrega el Bloc de notas al principio del archivo,
 * y el texto que una IA pone alrededor del JSON.
 */
export const leerJson = (texto: string): any => {
  const limpio = texto.replace(/^\uFEFF/, '');
  try {
    return JSON.parse(limpio);
  } catch (error) {
    const recorte = recortarJson(limpio);
    if (recorte === null) throw error;
    // Si tampoco así se entiende, el error que sirve es el del texto original.
    try { return JSON.parse(recorte); } catch { throw error; }
  }
};
