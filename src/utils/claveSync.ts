/** Contraseña de "Pasar a otro dispositivo": requisitos para enviar y generador. */

export const LARGO_MINIMO_CLAVE = 8;

export interface RequisitoClave {
  texto: string;
  cumple: boolean;
}

export function requisitosClave(clave: string): RequisitoClave[] {
  return [
    { texto: `Al menos ${LARGO_MINIMO_CLAVE} caracteres`, cumple: clave.length >= LARGO_MINIMO_CLAVE },
    { texto: 'Al menos 1 letra', cumple: /[a-zA-ZáéíóúüñÁÉÍÓÚÜÑ]/.test(clave) },
    { texto: 'Al menos 1 número', cumple: /[0-9]/.test(clave) },
  ];
}

export const claveValida = (clave: string): boolean => requisitosClave(clave).every(r => r.cumple);

// 32 símbolos, sin los que se confunden al copiarlos a mano (l, o, 0, 1). Con 32 no hay sesgo al tomar 5 bits.
const SIMBOLOS = 'abcdefghijkmnpqrstuvwxyz23456789';

export function generarClave(
  azar: (a: Uint8Array) => Uint8Array = a => crypto.getRandomValues(a),
): string {
  for (;;) {
    const clave = Array.from(azar(new Uint8Array(10)), b => SIMBOLOS[b & 31]).join('');
    if (claveValida(clave)) return clave;
  }
}
