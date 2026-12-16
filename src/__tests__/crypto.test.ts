import { encryptPayload, decryptPayload } from '../utils/crypto';

const PASS = 'clave-test-123';
const DATA = 'payload-comprimido-simulado-XYZ';

describe('encryptPayload', () => {
  it('retorna E2 con las repeticiones', async () => {
    const result = await encryptPayload(DATA, PASS);
    expect(/^E2:60000:/.test(result)).toBe(true);
  });

  it('dos encriptaciones del mismo dato producen resultados distintos (IV aleatorio)', async () => {
    const a = await encryptPayload(DATA, PASS);
    const b = await encryptPayload(DATA, PASS);
    expect(a).not.toBe(b);
  });
});

describe('decryptPayload', () => {
  it('encriptar + desencriptar con la misma clave recupera el dato original', async () => {
    const encrypted = await encryptPayload(DATA, PASS);
    const decrypted = await decryptPayload(encrypted, PASS);
    expect(decrypted).toBe(DATA);
  });

  it('lanza error con contraseña incorrecta', async () => {
    const encrypted = await encryptPayload(DATA, PASS);
    await expect(decryptPayload(encrypted, 'clave-incorrecta')).rejects.toThrow('Contraseña incorrecta');
  });

  it.each(['datos-sin-encriptar', 'E1:abcd', 'E2:0:abcd', 'E2:9999999:abcd', 'E2:abcd'])(
    'rechaza datos sin cifrar, viejos o con repeticiones fuera de rango: %s', async blob => {
      await expect(decryptPayload(blob, PASS)).rejects.toThrow('Actualizá la app');
    });

  it('la misma contraseña con acento escrita de dos formas funciona', async () => {
    const encrypted = await encryptPayload(DATA, 'camión2026'.normalize('NFD'));
    expect(await decryptPayload(encrypted, 'camión2026'.normalize('NFC'))).toBe(DATA);
  });

  it('lanza error si el blob está corrupto', async () => {
    await expect(decryptPayload('E2:60000:datos-corruptos!!!', PASS)).rejects.toThrow();
  });
});
