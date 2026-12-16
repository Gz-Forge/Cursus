/** Copias internas: archivos privados en el celular, IndexedDB en web y escritorio. */
import { Platform } from 'react-native';
import { AlmacenCopias } from './copias';

const EXT = '.json';

async function carpetaNativa() {
  const FS = await import('expo-file-system/legacy');
  const dir = `${FS.documentDirectory}Copias/`;
  if (!(await FS.getInfoAsync(dir)).exists) await FS.makeDirectoryAsync(dir, { intermediates: true });
  return { FS, dir };
}

const nativo: AlmacenCopias = {
  async listar() {
    const { FS, dir } = await carpetaNativa();
    return (await FS.readDirectoryAsync(dir)).filter(f => f.endsWith(EXT)).map(f => f.slice(0, -EXT.length));
  },
  async leer(id) {
    const { FS, dir } = await carpetaNativa();
    const ruta = `${dir}${id}${EXT}`;
    return (await FS.getInfoAsync(ruta)).exists ? FS.readAsStringAsync(ruta) : null;
  },
  async escribir(id, texto) {
    const { FS, dir } = await carpetaNativa();
    // Se escribe con otro nombre y se renombra: un corte a mitad no deja una copia a medias.
    const temporal = `${dir}${id}.tmp`;
    await FS.writeAsStringAsync(temporal, texto);
    await FS.moveAsync({ from: temporal, to: `${dir}${id}${EXT}` });
  },
  async borrar(id) {
    const { FS, dir } = await carpetaNativa();
    await FS.deleteAsync(`${dir}${id}${EXT}`, { idempotent: true });
  },
};

const BASE = 'cursus-copias';
const TABLA = 'copias';

function abrirBase(): Promise<IDBDatabase> {
  return new Promise((ok, mal) => {
    const r = indexedDB.open(BASE, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore(TABLA); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => mal(r.error);
  });
}

async function enTabla<T>(modo: IDBTransactionMode, f: (t: IDBObjectStore) => IDBRequest): Promise<T> {
  const base = await abrirBase();
  try {
    return await new Promise<T>((ok, mal) => {
      const tx = base.transaction(TABLA, modo);
      const r = f(tx.objectStore(TABLA));
      tx.oncomplete = () => ok(r.result as T);
      tx.onerror = () => mal(tx.error);
      tx.onabort = () => mal(tx.error);
    });
  } finally {
    base.close();
  }
}

// IndexedDB y no localStorage: ahí están los perfiles y el límite es de unos 5 MB.
const web: AlmacenCopias = {
  listar: async () => (await enTabla<IDBValidKey[]>('readonly', t => t.getAllKeys())).map(String),
  leer: async id => (await enTabla<string | undefined>('readonly', t => t.get(id))) ?? null,
  escribir: async (id, texto) => { await enTabla('readwrite', t => t.put(texto, id)); },
  borrar: async id => { await enTabla('readwrite', t => t.delete(id)); },
};

export const almacenCopias: AlmacenCopias = Platform.OS === 'web' ? web : nativo;
