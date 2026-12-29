import LZString from 'lz-string';
import { MateriaJson, normalizarEvaluacionesImportadas, sanitizarTipos } from './importExport';
import { evaluacionesSinNotas } from './exportPayload';
import type { Evaluacion } from '../types';

/** Caracteres por QR. Menos por QR = cuadros más grandes y más fáciles de leer, aunque sean más QR. */
export const CHUNK_SIZE = 400;

interface MateriaCompacta {
  n?: number;   // numero (opcional)
  s: number;    // semestre
  nm: string;   // nombre
  cd?: number;  // creditos_da
  cn?: number;  // creditos_necesarios
  ct?: [number, string[]][]; // creditos_por_tipo
  p?: string[]; // previas
  u?: string[][]; // previas_una_de
  v?: string[]; // previas_a_la_vez
  pn?: number[]; // previas_numeros
  tf?: string;  // tipo_formacion
}

function aCompacta(m: MateriaJson): MateriaCompacta {
  const c: MateriaCompacta = { s: m.semestre, nm: m.nombre };
  if (m.numero !== undefined) c.n = m.numero;
  if (m.creditos_da !== undefined) c.cd = m.creditos_da;
  if (m.creditos_necesarios !== undefined) c.cn = m.creditos_necesarios;
  if (m.creditos_por_tipo !== undefined && m.creditos_por_tipo.length > 0) c.ct = m.creditos_por_tipo.map(x => [x.creditos, x.tipos]);
  if (m.previas !== undefined && m.previas.length > 0) c.p = m.previas;
  if (m.previas_una_de !== undefined && m.previas_una_de.length > 0) c.u = m.previas_una_de;
  if (m.previas_a_la_vez !== undefined && m.previas_a_la_vez.length > 0) c.v = m.previas_a_la_vez;
  if (m.previas_numeros !== undefined && m.previas_numeros.length > 0) c.pn = m.previas_numeros;
  if (m.tipo_formacion) c.tf = m.tipo_formacion;
  return c;
}

function aLarga(m: MateriaCompacta): MateriaJson {
  const j: MateriaJson = { semestre: m.s, nombre: m.nm };
  if (m.n !== undefined) j.numero = m.n;
  if (m.cd !== undefined) j.creditos_da = m.cd;
  if (m.cn !== undefined) j.creditos_necesarios = m.cn;
  if (Array.isArray(m.ct)) j.creditos_por_tipo = m.ct.filter(Array.isArray).map(([creditos, tipos]) => ({ creditos, tipos }));
  if (m.p !== undefined) j.previas = m.p;
  if (m.u !== undefined) j.previas_una_de = m.u;
  if (m.v !== undefined) j.previas_a_la_vez = m.v;
  if (Array.isArray(m.pn)) j.previas_numeros = m.pn;
  if (typeof m.tf === 'string' && m.tf) j.tipo_formacion = m.tf;
  return j;
}

/** Campos que no viajan en el QR cuando están vacíos. Con `c`, al leerlo se sabe que faltan por eso. */
const VACIOS = {
  creditos_da: 0, creditos_necesarios: 0, creditos_por_tipo: [], previas: [], previas_una_de: [], previas_a_la_vez: [],
  tipo_formacion: '',
};

/** QR de carrera: `{ t: tipos de formación, m: materias, c: 1 si trae todos los campos }`. */
export function encodeCarrera(materias: MateriaJson[], tipos: string[] = []): string {
  const completa = materias.every(m => Object.keys(VACIOS).every(k => m[k as keyof MateriaJson] !== undefined));
  return LZString.compressToBase64(JSON.stringify({ t: tipos, m: materias.map(aCompacta), ...(completa ? { c: 1 } : {}) }));
}

/** Acepta el formato nuevo `{t, m}` y el viejo (array de materias, sin tipos). */
export function decodeCarrera(encoded: string): { materias: MateriaJson[]; tipos: string[] } {
  const json = LZString.decompressFromBase64(encoded);
  if (!json) throw new Error('Payload QR inválido o corrupto');
  const datos = JSON.parse(json);
  if (Array.isArray(datos)) return { materias: (datos as MateriaCompacta[]).map(aLarga), tipos: [] };
  if (datos && typeof datos === 'object' && Array.isArray(datos.m)) {
    const materias = (datos.m as MateriaCompacta[]).map(aLarga);
    return { materias: datos.c === 1 ? materias.map(m => ({ ...VACIOS, ...m })) : materias, tipos: sanitizarTipos(datos.t) };
  }
  throw new Error('Payload QR inválido o corrupto');
}

export interface ChunkQR {
  i: number;
  t: number;
  d: string;
}

export function splitEnChunks(encoded: string): ChunkQR[] {
  const total = Math.ceil(encoded.length / CHUNK_SIZE);
  return Array.from({ length: total }, (_, i) => ({
    i,
    t: total,
    d: encoded.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE),
  }));
}

export function joinChunks(chunks: string[]): string {
  return chunks.join('');
}

/** Tope de partes de una carrera. Una de 500 materias, el máximo que se importa, entra de sobra. */
export const MAX_PARTES_QR = 1000;

/** Suma una parte leída. Si es de otra serie de códigos, se empieza de nuevo con ella. */
export function sumarChunk(partes: (string | undefined)[], chunk: ChunkQR): (string | undefined)[] {
  const actual = partes[chunk.i];
  const mismaSerie = partes.length === chunk.t && (actual === undefined || actual === chunk.d);
  if (mismaSerie && actual !== undefined) return partes;
  const out: (string | undefined)[] = mismaSerie ? [...partes] : Array.from({ length: chunk.t }, () => undefined);
  out[chunk.i] = chunk.d;
  return out;
}

export function esChunkQR(raw: string): boolean {
  try {
    const obj = JSON.parse(raw);
    return Number.isInteger(obj.i) && Number.isInteger(obj.t) && typeof obj.d === 'string'
      && obj.i >= 0 && obj.i < obj.t && obj.t <= MAX_PARTES_QR;
  } catch {
    return false;
  }
}

/** Contenido del QR de evaluaciones (tipo `cursus-evaluaciones`). Incluye los campos de 2.0.0. Es para dárselo a otra persona: va sin notas. */
export function codificarEvaluacionesQr(evaluaciones: Evaluacion[]): string {
  return JSON.stringify({
    type: 'cursus-evaluaciones',
    data: LZString.compressToBase64(JSON.stringify(evaluacionesSinNotas(evaluaciones))),
  });
}

/** Lee el `data` de un QR `cursus-evaluaciones`. Valida los campos de 2.0.0 (lo inválido se descarta). */
export function decodificarEvaluacionesQr(data: string): Evaluacion[] {
  const json = LZString.decompressFromBase64(data);
  const lista = JSON.parse(json ?? '[]');
  if (!Array.isArray(lista)) throw new Error('No es array');
  const validas = lista.filter(
    (e: any) => e && typeof e === 'object' && (e.tipo === 'simple' || (e.tipo === 'grupo' && Array.isArray(e.subEvaluaciones))),
  );
  return normalizarEvaluacionesImportadas(validas as Evaluacion[]);
}

/** Lo máximo que guarda un QR con la corrección mínima, en bytes. */
const MAX_BYTES_QR = 2953;

export const entraEnQr = (texto: string): boolean =>
  texto.replace(/[^\x00-\x7f]/g, 'xxx').length <= MAX_BYTES_QR;
