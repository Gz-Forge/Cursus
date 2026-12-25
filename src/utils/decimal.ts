/**
 * 2.1.0: números con coma decimal (es-UY/AR). Funciones puras.
 */

/** Redondeo a `decimales`, sin el ruido con el que se guardan (2,05 daba 2,0 con `toFixed`, y 7,45 daba 7,5). */
export function redondear(n: number, decimales: number): number {
  const p = 10 ** decimales;
  return (Math.sign(n) * Math.round(sinRuido(Math.abs(n) * p))) / p;
}

/**
 * Número → texto con coma y sin ceros sobrantes (7.5 → "7,5", 18.75 → "18,75", 8 → "8", 1/3 → "0,33").
 * `maxDecimales` redondea (default 2). Con `fijos` se muestran siempre esos decimales (7.5, fijos 2 → "7,50").
 * No finito → ''.
 */
export function formatearDecimal(n: number, maxDecimales = 2, fijos?: number): string {
  if (typeof n !== 'number' || !isFinite(n)) return '';
  if (fijos !== undefined) {
    const f = Math.max(0, Math.min(20, Math.floor(fijos)));
    const t = (f <= 6 ? redondear(n, f) : n).toFixed(f);
    return (Number(t) === 0 && t.startsWith('-') ? t.slice(1) : t).replace('.', ',');
  }
  const m = Math.max(0, Math.min(20, Math.floor(maxDecimales)));
  return String(m <= 6 ? redondear(n, m) || 0 : Number(n.toFixed(m))).replace('.', ',');
}

const DECIMAL_RE = /^(\d+[.,]?\d*|[.,]\d+)$/;

/**
 * Texto → número. Acepta "7,5" y "7.5", con espacios alrededor; "7," se toma como 7.
 * Vacío o inválido → null. No acepta separador de miles ("1.234,5" es inválido) ni signos.
 */
export function parsearDecimal(texto: string): number | null {
  if (typeof texto !== 'string') return null;
  const t = texto.trim();
  if (t === '' || !DECIMAL_RE.test(t)) return null;
  const n = Number(t.replace(',', '.'));
  return isFinite(n) ? n : null;
}

/** Número pegado con separador de miles: "1.234,5" y "1,234.5" → "1234,5". Lo demás queda igual. */
function sinMiles(texto: string): string {
  const t = texto.trim();
  if (/^\d{1,3}(\.\d{3})+,\d+$/.test(t) || /^\d{1,3}(\.\d{3}){2,}$/.test(t)) return t.replace(/\./g, '');
  if (/^\d{1,3}(,\d{3})+\.\d+$/.test(t) || /^\d{1,3}(,\d{3}){2,}$/.test(t)) return t.replace(/,/g, '');
  return texto;
}

/**
 * Normaliza lo que el usuario va tipeando en un campo decimal: deja solo dígitos y una coma
 * ('.' pasa a ','), permite estados intermedios como "7," y limita los decimales.
 */
export function textoEditableDecimal(texto: string, maxDecimales = 2): string {
  const t = sinMiles(String(texto ?? '')).replace(/\./g, ',').replace(/[^\d,]/g, '');
  const i = t.indexOf(',');
  if (i === -1) return t;
  const entera = t.slice(0, i);
  const dec = t.slice(i + 1).replace(/,/g, '').slice(0, Math.max(0, maxDecimales));
  if (maxDecimales <= 0) return entera;
  return (entera === '' ? '0' : entera) + ',' + dec;
}

/** Semestre más alto que se acepta: 20 años. */
export const MAX_SEMESTRE = 40;

/** Como `textoEditableDecimal`, pero lo que pasa de `tope` queda en el tope: el campo no muestra algo que no se guarda. */
export function textoConTope(texto: string, maxDecimales: number, tope: number): string {
  const limpio = textoEditableDecimal(texto, maxDecimales);
  return (parsearDecimal(limpio) ?? 0) > tope ? formatearDecimal(tope, maxDecimales) : limpio;
}

/** Quita el ruido de sumar decimales (7,1 + 7,1 + 7,1 da 21,299999999999997). */
export const sinRuido = (n: number): number => Math.round(n * 1e6) / 1e6;
