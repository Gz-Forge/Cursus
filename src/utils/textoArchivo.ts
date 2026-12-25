/** Lo que Windows-1252 pone entre 0x80 y 0x9F; el resto de los bytes coincide con Unicode. */
const ALTOS_1252 = '\u20AC\x81\u201A\u0192\u201E\u2026\u2020\u2021\u02C6\u2030\u0160\u2039\u0152\x8D\u017D\x8F\x90\u2018\u2019\u201C\u201D\u2022\u2013\u2014\u02DC\u2122\u0161\u203A\u0153\x9D\u017E\u0178';

function unir(codigos: (i: number) => number, cantidad: number): string {
  const partes: string[] = [];
  for (let i = 0; i < cantidad; i += 8192) {
    const tramo: number[] = [];
    for (let j = i; j < Math.min(cantidad, i + 8192); j++) tramo.push(codigos(j));
    partes.push(String.fromCharCode(...tramo));
  }
  return partes.join('');
}

/**
 * Texto de un archivo que quizás no esté en UTF-8: Excel en Windows guarda los CSV en Windows-1252
 * ("Teórica" llegaba como "Te\uFFFDrica") y el "Texto Unicode" en UTF-16.
 * `utf8` es el contenido leído como UTF-8.
 */
export function textoDeArchivo(utf8: string, b: Uint8Array): string {
  const menorPrimero = b[0] === 0xFF && b[1] === 0xFE;
  if (menorPrimero || (b[0] === 0xFE && b[1] === 0xFF)) {
    const [alto, bajo] = menorPrimero ? [1, 0] : [0, 1];
    return unir(i => (b[2 + i * 2 + alto] << 8) | b[2 + i * 2 + bajo], (b.length - 2) >> 1);
  }
  // Con otras tildes bien leídas es UTF-8 y lo dañado es solo ese carácter.
  if (!utf8.includes('\uFFFD') || /[^\x00-\x7F\uFFFD]/.test(utf8)) return utf8;
  return unir(i => (b[i] >= 0x80 && b[i] < 0xA0 ? ALTOS_1252.charCodeAt(b[i] - 0x80) : b[i]), b.length);
}

/** Lee un archivo de la web o del escritorio. */
export async function leerTextoBlob(archivo: Blob): Promise<string> {
  const utf8 = await archivo.text();
  return utf8.includes('\uFFFD') ? textoDeArchivo(utf8, new Uint8Array(await archivo.arrayBuffer())) : utf8;
}

type Leer = (uri: string, opciones?: { encoding?: 'utf8' | 'base64' }) => Promise<string>;

/** Lee un archivo del teléfono. En iPhone, leer como UTF-8 uno que no lo es da error. */
export async function leerTextoTelefono(leer: Leer, uri: string): Promise<string> {
  const utf8 = await leer(uri).catch(() => null);
  if (utf8 !== null && !utf8.includes('\uFFFD')) return utf8;
  const binario = atob((await leer(uri, { encoding: 'base64' })).replace(/\s/g, ''));
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  return textoDeArchivo(utf8 ?? '\uFFFD', bytes);
}
