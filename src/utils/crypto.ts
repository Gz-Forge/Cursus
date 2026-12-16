import { Platform } from 'react-native';
import { gcm } from '@noble/ciphers/aes.js';
import { randomBytes } from '@noble/ciphers/utils.js';
import { pbkdf2, pbkdf2Async } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';

const SALT_BYTES = 16;
const IV_BYTES = 12;
const KEY_BYTES = 32;
// Viaja en el archivo cifrado: se puede subir más adelante sin romper la lectura.
const PBKDF2_ITERATIONS = 60_000;
const MAX_ITERATIONS = 1_000_000;
/** E2:<repeticiones>:<base64 de salt + iv + datos cifrados> */
const PREFIX = 'E2:';

function uint8ToBase64(arr: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < arr.length; i++) binary += String.fromCharCode(arr[i]);
  return btoa(binary);
}

function base64ToUint8(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const arr = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) arr[i] = binary.charCodeAt(i);
  return arr;
}

async function deriveKey(passphrase: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<Uint8Array> {
  const pass = new TextEncoder().encode(passphrase.normalize('NFC'));

  // Web Crypto API corre en C++ nativo — mucho más rápido que la implementación JS
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const keyMaterial = await crypto.subtle.importKey(
        'raw', pass, 'PBKDF2', false, ['deriveBits'],
      );
      const bits = await crypto.subtle.deriveBits(
        { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
        keyMaterial,
        KEY_BYTES * 8,
      );
      return new Uint8Array(bits);
    } catch {
      // Fallback a la implementación JS si el entorno no soporta crypto.subtle
    }
  }

  // Celular: módulo nativo propio. El cálculo en JavaScript llegó a tardar 55 segundos.
  if (Platform.OS !== 'web') {
    try {
      const { nativo } = await import('./nativo');
      if (nativo) return base64ToUint8(await nativo.pbkdf2(uint8ToBase64(pass), uint8ToBase64(salt), iterations, KEY_BYTES));
    } catch {
      // Sigue con JavaScript: más lento, mismo resultado.
    }
  }

  return pbkdf2Async(sha256, pass, salt, { c: iterations, dkLen: KEY_BYTES });
}

export async function encryptPayload(compressedData: string, passphrase: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const iv = randomBytes(IV_BYTES);
  const key = await deriveKey(passphrase, salt, PBKDF2_ITERATIONS);
  const data = new TextEncoder().encode(compressedData);
  const ciphertext = gcm(key, iv).encrypt(data); // incluye authTag (16 bytes) al final
  const combined = new Uint8Array(SALT_BYTES + IV_BYTES + ciphertext.length);
  combined.set(salt, 0);
  combined.set(iv, SALT_BYTES);
  combined.set(ciphertext, SALT_BYTES + IV_BYTES);
  return `${PREFIX}${PBKDF2_ITERATIONS}:${uint8ToBase64(combined)}`;
}

export async function decryptPayload(encryptedData: string, passphrase: string): Promise<string> {
  // Nunca aceptar datos sin cifrar: cualquiera podría haberlos puesto en el servidor.
  const partes = /^E2:(\d{1,7}):(.+)$/.exec(encryptedData);
  const iterations = partes ? Number(partes[1]) : 0;
  if (!partes || iterations < 1 || iterations > MAX_ITERATIONS) {
    throw new Error('Los datos no son de esta versión de Cursus. Actualizá la app en los dos dispositivos.');
  }

  let combined: Uint8Array<ArrayBuffer>;
  try {
    combined = base64ToUint8(partes[2]);
  } catch {
    throw new Error('Formato de datos inválido');
  }

  if (combined.length < SALT_BYTES + IV_BYTES + 16) {
    throw new Error('Datos encriptados demasiado cortos');
  }

  const salt = combined.slice(0, SALT_BYTES);
  const iv = combined.slice(SALT_BYTES, SALT_BYTES + IV_BYTES);
  const ciphertext = combined.slice(SALT_BYTES + IV_BYTES);
  const key = await deriveKey(passphrase, salt, iterations);

  try {
    const decrypted = gcm(key, iv).decrypt(ciphertext);
    return new TextDecoder().decode(decrypted);
  } catch {
    throw new Error('Contraseña incorrecta — verificá que sea la misma que ingresó el emisor');
  }
}
