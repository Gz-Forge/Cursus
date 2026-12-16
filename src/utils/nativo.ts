/** Módulo propio (modules/cursus-nativo). null en web, escritorio y Expo Go. */
import { requireOptionalNativeModule } from 'expo';

interface CursusNativo {
  /** Clave, sal y resultado en base64. */
  pbkdf2(clave: string, sal: string, repeticiones: number, largo: number): Promise<string>;
  /** Solo Android. */
  guardarComo?(origen: string, nombre: string, tipo: string): Promise<'guardada' | 'cancelada'>;
  /** Solo Android. */
  zoomMaximo?(): number;
}

export const nativo = requireOptionalNativeModule<CursusNativo>('CursusNativo');
