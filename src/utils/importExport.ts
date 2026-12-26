import { MAX_SEMESTRE } from './decimal';
import { aNumero, repararEvaluaciones } from './repararMaterias';
import { Materia, BloqueHorario, Evaluacion, TipoBloque, EvaluacionSimple, GrupoEvaluacion, Config, MinimoTipo, TopeOpcional, UsoOportunidad } from '../types';
import { generarPromptHorario, sumarBloques } from './horarioImportExport';
import { colorDeEvaluacion, colorDeMateria, textoDeEvaluacion } from './vistaMes';
import { esALaVez, materiasInalcanzables, ordenarPrevias, sinPreviasInexistentes, todasLasPrevias, traducirPrevias } from './previas';
import { avisoInalcanzables, claveNombre, emparejarPorNombre, lectorDePrevias, nombresRepetidos, numerarMaterias, plano, PreviasEnNumeros } from './previasJson';
import { leerBloque } from './bloques';
import { enUnRenglon, unirConY } from './texto';
import { esIsoValida, hoyIso } from './calendario';
import { CAMPOS_EXTRA_CONFIG, fechaExamenValida, periodoExamenValido, valorConfigValido } from './configImport';
import { pasarAAutomatico } from './periodosExamen';
import { ajustarNota, quitarUmbralesInvalidos } from './numerosNotas';
import { limpiarMinimos, normalizarTipo } from './minimosTipo';

export { normalizarTipo };

export type ModuloIA = 'carrera' | 'horarios' | 'evaluaciones' | 'config' | 'colores';

export function generarPromptCarrera(modo: 'crear' | 'revisar' = 'crear'): string {
  if (modo === 'revisar') {
    return `Voy a pedirte que revises y actualices un JSON con el plan de carrera de mi app universitaria.

Tu tarea:
1. Pedime que pegue mi JSON actual (array de materias con nombre, semestre, previas, créditos, etc.)
2. Pedime que describa qué cambios o correcciones necesito (materias nuevas, semestres incorrectos, previas desactualizadas, créditos mal, etc.)
3. Analizá el JSON y aplicá los cambios solicitados. Detectá también inconsistencias automáticamente:
   - Semestres incorrectos
   - Previas faltantes, sobrantes o con nombre mal escrito
   - Créditos desfasados
4. Listá todos los cambios que vas a aplicar y preguntame si los confirmo
5. Una vez que confirme, generá el archivo .json actualizado para descargar

Formato que reconoce la app:
[
  {
    "nombre": "Cálculo I",
    "semestre": 1,
    "creditos_da": 6,
    "previas": [],
    "tipo_formacion": "Básica"
  },
  ...
]
Si una materia trae "previas_una_de" (grupos donde alcanza con una, ej: [["Física 2", "Física 3"]]), "previas_a_la_vez" (previas que se pueden cursar al mismo tiempo, ej: ["Física 2"]) o "creditos_por_tipo" (créditos mínimos por tipo de formación, ej: [{ "creditos": 40, "tipos": ["Básica"] }]), conservalos.

⚠️ IMPORTANTE: Entregá el resultado final como un archivo .json para descargar — NO pegues el contenido en el chat.

Empezá pidiéndome el JSON actual.`;
  }

  return `Generá un archivo .json con el plan de estudios de mi carrera.

Formato: array de objetos. Campos obligatorios:
- nombre (string): nombre de la materia
- semestre (número): semestre en que se cursa

Campos opcionales (omitir si no aplican):
- creditos_da (número): créditos que otorga al aprobarla
- creditos_necesarios (número): créditos acumulados necesarios para cursarla
- creditos_por_tipo (array): solo si el plan pide créditos de ciertas áreas. Cada mínimo suma los créditos de las materias de esos tipo_formacion, ej: [{ "creditos": 40, "tipos": ["Básica", "Específica"] }]
- previas (array de strings): nombres exactos de las materias previas necesarias para poder cursar ESTA materia
- previas_una_de (array de grupos de nombres): solo si el plan da a elegir ("A o B"). Alcanza con una de cada grupo, ej: [["Física 2", "Física 3"]]. Esas materias no van en previas. "A y B juntas, o C" se escribe [["A", "C"], ["B", "C"]]
- previas_a_la_vez (array de strings): previas que se pueden cursar al mismo tiempo que ESTA materia (correquisitos). Van acá en lugar de en previas
- numero (número): solo si querés mantener un orden fijo
- tipo_formacion (string): categoría de la materia (ej: "Básica", "Específica", "Electiva")

Ejemplo:
[
  { "nombre": "Cálculo I", "semestre": 1, "creditos_da": 6, "tipo_formacion": "Básica" },
  { "nombre": "Cálculo II", "semestre": 2, "creditos_da": 6, "previas": ["Cálculo I"], "tipo_formacion": "Básica" },
  { "nombre": "Inglés I", "semestre": 1 }
]

Materias de mi carrera:
[describí tu carrera acá]

⚠️ IMPORTANTE: Entregá el resultado como un archivo .json para descargar — NO pegues el contenido en el chat.`;
}

export interface MateriaJson {
  nombre: string;
  semestre: number;
  creditos_da?: number;
  creditos_necesarios?: number;
  creditos_por_tipo?: MinimoTipo[]; // mínimos por tipo de formación (creditosPorTipo)
  previas?: string[];   // nombres de las materias previas necesarias para cursar esta materia (previasNecesarias)
  previas_una_de?: string[][]; // grupos "al menos una de estas" (previasOpciones)
  /** Las que se pueden cursar a la vez. Van acá y no en `previas`, para que una versión anterior no las exija salvadas. */
  previas_a_la_vez?: string[];
  /** Número de las previas cuyo nombre se repite en el archivo, en el orden en que aparecen en los tres campos de arriba. */
  previas_numeros?: number[];
  numero?: number;      // si ausente se auto-asigna por orden de semestre
  tipo_formacion?: string;
  bloques?: Array<{
    fecha: string;
    horaInicio: number;
    horaFin: number;
    tipo?: TipoBloque;
    salon?: string;
    descripcion?: string;
  }>;
  evaluaciones?: Evaluacion[];
  historialOportunidades?: UsoOportunidad[]; // 2.0.0: solo en exportación completa
}

const MAX_TIPOS_FORMACION = 50;

export function extraerTiposNuevos(datos: MateriaJson[], existentes: string[]): string[] {
  const normExistentes = new Set(existentes.map(normalizarTipo));
  const nuevos: string[] = [];
  const normNuevos = new Set<string>();

  datos.forEach(d => {
    if (!d.tipo_formacion) return;
    if (existentes.length + nuevos.length >= MAX_TIPOS_FORMACION) return;
    const norm = normalizarTipo(d.tipo_formacion);
    if (!normExistentes.has(norm) && !normNuevos.has(norm)) {
      nuevos.push(d.tipo_formacion);
      normNuevos.add(norm);
    }
  });

  return nuevos;
}

const MAX_LARGO_TIPO = 100;
const MAX_LARGO_NOMBRE_TIPO = 60;

/** Limpia una lista de tipos de formación: strings no vacíos, recortados, sin repetidos, con tope. */
export function sanitizarTipos(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const vistos = new Set<string>();
  for (const t of raw) {
    if (typeof t !== 'string') continue;
    const limpio = t.trim().slice(0, MAX_LARGO_TIPO).trim();
    if (!limpio) continue;
    const norm = normalizarTipo(limpio);
    if (vistos.has(norm)) continue;
    vistos.add(norm);
    out.push(limpio);
    if (out.length >= MAX_TIPOS_FORMACION) break;
  }
  return out;
}

/**
 * Une los tipos existentes con los del archivo y con los usados por las materias importadas.
 * No repite (por normalizarTipo) y respeta el tope.
 */
export function combinarTipos(
  existentes: string[],
  tiposArchivo: string[],
  materiasJson: Pick<MateriaJson, 'tipo_formacion' | 'creditos_por_tipo'>[],
): string[] {
  const out = [...existentes];
  const vistos = new Set(out.map(normalizarTipo));
  const agregar = (t: unknown) => {
    if (typeof t !== 'string' || out.length >= MAX_TIPOS_FORMACION) return;
    const limpio = t.trim();
    if (!limpio) return;
    const norm = normalizarTipo(limpio);
    if (vistos.has(norm)) return;
    vistos.add(norm);
    out.push(limpio);
  };
  tiposArchivo.forEach(agregar);
  materiasJson.forEach(m => agregar(m.tipo_formacion));
  materiasJson.forEach(m => limpiarMinimos(m.creditos_por_tipo)?.forEach(x => x.tipos.forEach(agregar)));
  return out;
}

/** Tipos de `combinado` que no estaban en `existentes` (para mostrar cuántos se suman). */
export function tiposAgregados(existentes: string[], combinado: string[]): string[] {
  return combinado.slice(existentes.length);
}

const ESTADOS_TOPE = ['reprobado', 'aprobado', 'exonerado'];

/** Valida un tope de evaluación opcional. Devuelve undefined si la forma es inválida. */
export function sanitizarTopeOpcional(t: unknown): TopeOpcional | undefined {
  if (!t || typeof t !== 'object' || Array.isArray(t)) return undefined;
  const o = t as Record<string, unknown>;
  if (o.tipo === 'estado' && typeof o.estado === 'string' && ESTADOS_TOPE.includes(o.estado)) {
    return { tipo: 'estado', estado: o.estado as 'reprobado' | 'aprobado' | 'exonerado' };
  }
  if (o.tipo === 'porcentaje' && typeof o.valor === 'number' && isFinite(o.valor) && o.valor >= 0 && o.valor <= 100) {
    return { tipo: 'porcentaje', valor: o.valor };
  }
  return undefined;
}

/**
 * Deja válidos los campos de 2.0.0 de una evaluación (opcional, topeOpcional, reparto, peso de pruebas).
 * Lo inválido se descarta campo por campo, sin descartar la evaluación.
 */
export function sanitizarCamposV2(ev: Evaluacion): Evaluacion {
  const { opcional, topeOpcional, ...resto } = ev as any;
  const out: any = { ...resto };
  if (opcional === true) {
    out.opcional = true;
    const tope = sanitizarTopeOpcional(topeOpcional);
    if (tope) out.topeOpcional = tope;
  }
  if (ev.tipo === 'grupo') {
    delete out.reparto;
    if (ev.reparto === 'equitativo' || ev.reparto === 'individual') out.reparto = ev.reparto;
    out.subEvaluaciones = (Array.isArray(ev.subEvaluaciones) ? ev.subEvaluaciones : []).map(s => {
      const { peso, ...sRest } = s as any;
      return typeof peso === 'number' && isFinite(peso) && peso >= 0 ? { ...sRest, peso: Math.min(100, peso) } : sRest;
    });
    // Como en la pantalla: las pruebas no suman más que su grupo. Si se pasan, se achican en proporción.
    const suma = out.subEvaluaciones.reduce((a: number, s: any) => a + (s.peso ?? 0), 0);
    if (out.reparto === 'individual' && ev.pesoEnMateria > 0 && suma > ev.pesoEnMateria + 0.01) {
      out.subEvaluaciones = out.subEvaluaciones.map((s: any) =>
        (s.peso === undefined ? s : { ...s, peso: Math.floor((s.peso * ev.pesoEnMateria * 100) / suma) / 100 }));
    }
  }
  return out as Evaluacion;
}

const ISO_FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Historial de oportunidades de examen: se descartan los items con forma inválida. */
export function sanitizarHistorialOportunidades(h: unknown): UsoOportunidad[] {
  if (!Array.isArray(h)) return [];
  return h
    .filter((x): x is Record<string, unknown> =>
      !!x && typeof x === 'object' &&
      typeof (x as any).fecha === 'string' && ISO_FECHA_RE.test((x as any).fecha) &&
      ((x as any).origen === 'periodo' || (x as any).origen === 'manual'))
    .map(x => ({ fecha: x.fecha as string, origen: x.origen as 'periodo' | 'manual' }));
}

/**
 * Deja válidos los campos de 2.1.0 de una materia (plazo para examen y asistencia por porcentaje).
 * Lo inválido se descarta campo por campo. Devuelve una copia.
 */
export function sanitizarCamposMateriaV21<T extends Partial<Materia>>(m: T): T {
  const out: any = { ...m };
  const fechaValida = (f: unknown): f is string => {
    if (typeof f !== 'string' || !ISO_FECHA_RE.test(f)) return false;
    const [a, me, d] = f.split('-').map(Number);
    const dt = new Date(a, me - 1, d);
    return dt.getFullYear() === a && dt.getMonth() === me - 1 && dt.getDate() === d;
  };
  if (!fechaValida(out.fechaInicioPlazo)) delete out.fechaInicioPlazo;
  if (!fechaValida(out.clasesDesde)) delete out.clasesDesde;
  for (const t of ['Teorica', 'Practica'] as const) {
    const kModo = `modoFaltas${t}`;
    const kPct = `asistenciaMin${t}`;
    const kMax = `faltasMax${t}`;
    if (out[kModo] !== 'numero' && out[kModo] !== 'porcentaje') delete out[kModo];
    const pct = out[kPct];
    if (typeof pct !== 'number' || !isFinite(pct) || pct < 0 || pct > 100) delete out[kPct];
    const max = out[kMax];
    if (max !== undefined && (typeof max !== 'number' || !isFinite(max) || max < 0)) delete out[kMax];
  }
  return out as T;
}

const MAX_NOTA_MAXIMA = 9999;

export function normalizarEvaluacionesImportadas(evaluaciones: Evaluacion[]): Evaluacion[] {
  // Los mismos límites que tiene la pantalla: nota entre 0 y el máximo, peso entre 0 y 100.
  const norm = <T extends { tipoNota?: string; notaMaxima: number; nota: number | null; fecha?: string }>(x: T): T => {
    const tipoNota = x.tipoNota === 'porcentaje' ? 'porcentaje' : 'numero';
    const leido = aNumero(x.notaMaxima);
    const maxValido = leido !== null && leido > 0 && leido <= MAX_NOTA_MAXIMA;
    const notaMaxima = tipoNota === 'porcentaje' ? 100 : maxValido ? leido : 10;
    let nota = aNumero(x.nota);
    // Sin un máximo válido no se sabe cuánto vale una nota que no entra en el de repuesto.
    if (tipoNota === 'numero' && !maxValido && nota !== null && nota > notaMaxima) nota = null;
    const out: any = { ...x, tipoNota, notaMaxima, nota: ajustarNota(nota, notaMaxima) };
    if (out.fecha !== undefined && !esIsoValida(out.fecha)) delete out.fecha;
    if (!(typeof out.maximoNumero === 'number' && out.maximoNumero > 0 && out.maximoNumero <= MAX_NOTA_MAXIMA)) delete out.maximoNumero;
    return out as T;
  };
  return repararEvaluaciones(evaluaciones).map(ev => {
    const pesoEnMateria = Math.max(0, Math.min(100, isFinite(ev.pesoEnMateria) ? ev.pesoEnMateria : 0));
    return sanitizarCamposV2(
      ev.tipo === 'grupo'
        ? { ...ev, pesoEnMateria, subEvaluaciones: ev.subEvaluaciones.map(norm) }
        : { ...norm(ev), pesoEnMateria },
    );
  });
}

/** Previas ya pasadas a números; los negativos son las que no se encontraron. */
function armarPrevias({ previas = [], unaDe, aLaVez = [] }: PreviasEnNumeros) {
  return unirPrevias(previas, unaDe, aLaVez, n => (n < 0 ? undefined : n));
}

/** Las previas comunes sin las que quedan claras por `aLaVez`. Si además están en un grupo hay que decir que son obligatorias. */
const comunesAEscribir = (m: Materia): number[] =>
  m.previasNecesarias.filter(n => !esALaVez(m, n) || (m.previasOpciones ?? []).some(g => g.includes(n)));

/** Las de `aLaVez` que no están en un grupo son previas comunes, marcadas. */
function unirPrevias<T>(previas: T[], unaDe: T[][] | undefined, aLaVez: T[], numeroDe: (x: T) => number | undefined) {
  const base = traducirPrevias(previas, unaDe, numeroDe);
  const marcadas = [...new Set(aLaVez.map(numeroDe))].filter((n): n is number => n !== undefined);
  const mencionadas = todasLasPrevias(base);
  return ordenarPrevias([...base.previasNecesarias, ...marcadas.filter(n => !mencionadas.includes(n))], base.previasOpciones, marcadas);
}

const textoOpcional = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);

export function jsonAMaterias(datos: MateriaJson[], oportunidadesDefault: number): Materia[] {
  return armarCarrera(datos, oportunidadesDefault).materias;
}

interface Importacion { materias: Materia[]; avisos: string[] }

/** Avisos de las previas leídas más el de las materias que quedaron trabadas entre sí. */
function conAvisos(materias: Materia[], avisos: string[]): Importacion {
  const trabadas = avisoInalcanzables(materiasInalcanzables(materias));
  return { materias, avisos: trabadas ? [...avisos, trabadas] : avisos };
}

function armarCarrera(datos: MateriaJson[], oportunidadesDefault: number): Importacion {
  const { orden, numeros } = numerarMaterias(datos);
  const lector = lectorDePrevias(datos, numeros);
  const materias = deriveRelaciones(conIdsPropios(orden.map((i, pos) =>
    crearMateria({ ...datos[i], numero: numeros[i] }, pos, lector.leer(i), oportunidadesDefault)), []));
  return conAvisos(materias, [...lector.avisos(), ...gruposRecortados(datos)]);
}

/** Tope de evaluaciones por materia, y de pruebas por grupo, al importar. */
export const MAX_EVALS_IMPORT = 50;

/** Un aviso por cada grupo que trae más pruebas de las que se importan. */
function gruposRecortados(datos: MateriaJson[]): string[] {
  return datos.flatMap(d => (Array.isArray(d.evaluaciones) ? (d.evaluaciones as any[]) : [])
    .filter(e => e?.tipo === 'grupo' && Array.isArray(e.subEvaluaciones) && e.subEvaluaciones.length > MAX_EVALS_IMPORT)
    .map(e => `En "${d.nombre}", el grupo "${e.nombre ?? ''}" trae ${e.subEvaluaciones.length} pruebas: entran las primeras ${MAX_EVALS_IMPORT}.`));
}

function crearMateria(d: MateriaJson & { numero: number }, pos: number, previas: PreviasEnNumeros, oportunidadesDefault: number): Materia {
  const bloques: BloqueHorario[] = (Array.isArray(d.bloques) ? d.bloques : [])
    .map((b, i) => leerBloque(b && { ...b, id: undefined }, `importada_${d.numero}_b${i}`))
    .filter((b): b is BloqueHorario => b !== null);

  const evaluaciones: Evaluacion[] = Array.isArray(d.evaluaciones)
    ? repararEvaluaciones(d.evaluaciones).map((ev, i) => {
        const e = ev as any;
        const base = {
          ...e,
          id: e.id ?? `importada_${d.numero}_ev${i}`,
        };
        if (e.tipo === 'grupo' && Array.isArray(e.subEvaluaciones)) {
          base.subEvaluaciones = e.subEvaluaciones.slice(0, MAX_EVALS_IMPORT).map((sub: any, si: number) => ({
            ...sub,
            id: sub.id ?? `importada_${d.numero}_ev${i}_s${si}`,
          }));
        }
        return base;
      }) as Evaluacion[]
    : [];

  const minimos = limpiarMinimos(d.creditos_por_tipo);

  return {
    id: `importada_${d.numero}_${pos}`,
    numero: d.numero,
    nombre: enUnRenglon(d.nombre),
    semestre: d.semestre,
    creditosQueDA: d.creditos_da ?? 0,
    creditosNecesarios: d.creditos_necesarios ?? 0,
    ...(minimos ? { creditosPorTipo: minimos } : {}),
    ...armarPrevias(previas),
    esPreviaDe: [],
    cursando: false,
    usarNotaManual: false,
    notaManual: null,
    tipoNotaManual: 'numero',
    evaluaciones: normalizarEvaluacionesImportadas(evaluaciones),
    oportunidadesExamen: oportunidadesDefault,
    tipoFormacion: textoOpcional(d.tipo_formacion),
    bloques,
    ...(Array.isArray(d.historialOportunidades) ? { historialOportunidades: sanitizarHistorialOportunidades(d.historialOportunidades) } : {}),
  };
}

export function generarPromptEvaluaciones(): string {
  return `Generá un JSON con las evaluaciones de una o más materias.
Devolvé solo el JSON (array de materias o de evaluaciones), sin explicaciones.

════════════════════════════
FORMATO PRINCIPAL: multi-materia
════════════════════════════

Usá este formato para incluir evaluaciones de varias materias en un solo JSON.
Cada elemento del array representa una materia con sus evaluaciones:

[
  {
    "materia": "Nombre de la materia",
    "evaluaciones": [
      { "id": "1", "tipo": "simple", "nombre": "Parcial 1", "pesoEnMateria": 40, "tipoNota": "numero", "nota": null, "notaMaxima": 12 },
      { "id": "2", "tipo": "simple", "nombre": "Final", "pesoEnMateria": 40, "tipoNota": "numero", "nota": null, "notaMaxima": 12 },
      { "id": "3", "tipo": "grupo", "nombre": "TPs", "pesoEnMateria": 20, "subEvaluaciones": [
        { "id": "3a", "nombre": "TP1", "tipoNota": "numero", "nota": null, "notaMaxima": 10 },
        { "id": "3b", "nombre": "TP2", "tipoNota": "numero", "nota": null, "notaMaxima": 10 }
      ]}
    ]
  },
  {
    "materia": "Otra Materia",
    "evaluaciones": [
      { "id": "1", "tipo": "simple", "nombre": "Parcial", "pesoEnMateria": 50, "tipoNota": "numero", "nota": null, "notaMaxima": 12 },
      { "id": "2", "tipo": "simple", "nombre": "Final", "pesoEnMateria": 50, "tipoNota": "numero", "nota": null, "notaMaxima": 12 }
    ]
  }
]

════════════════════════════
FORMATO ALTERNATIVO: materia única (array plano)
════════════════════════════

Si solo querés importar evaluaciones para UNA sola materia, también podés devolver
directamente un array plano de evaluaciones (sin el wrapper de "materia"):

[
  { "id": "1", "tipo": "simple", "nombre": "Parcial", "pesoEnMateria": 50, "tipoNota": "numero", "nota": null, "notaMaxima": 12 },
  { "id": "2", "tipo": "simple", "nombre": "Final", "pesoEnMateria": 50, "tipoNota": "numero", "nota": null, "notaMaxima": 12 }
]

════════════════════════════
TIPOS DE EVALUACIÓN
════════════════════════════

1. Evaluación simple:
{ "id": "1", "tipo": "simple", "nombre": "Parcial 1", "pesoEnMateria": 40, "tipoNota": "numero", "nota": null, "notaMaxima": 12 }

2. Grupo de evaluaciones (con subítems):
{
  "id": "2", "tipo": "grupo", "nombre": "Trabajos prácticos", "pesoEnMateria": 30,
  "subEvaluaciones": [
    { "id": "2a", "nombre": "TP1", "tipoNota": "numero", "nota": null, "notaMaxima": 10 },
    { "id": "2b", "nombre": "TP2", "tipoNota": "numero", "nota": null, "notaMaxima": 10 }
  ]
}

Reglas:
- La suma de pesoEnMateria de todos los ítems de una materia debe ser 100.
- tipoNota: "numero" o "porcentaje".
- notaMaxima: con tipoNota "numero", el puntaje máximo posible para esa evaluación (ej: 10, 12, 50). Con "porcentaje" debe ser 100 y "nota" va de 0 a 100.
- nota: null si no hay nota aún.
- En un grupo, por defecto el pesoEnMateria del grupo se reparte en partes iguales entre sus subEvaluaciones (un grupo de 30 con 2 pruebas pesa 15 por prueba). No pongas pesoEnMateria en las subEvaluaciones.
- Evaluaciones OPCIONALES: "opcional": true marca una evaluación (simple o grupo) que suma a la nota sin pasar de un tope y nunca la baja. Opcionalmente "topeOpcional" indica hasta dónde puede subir la nota, en uno de dos formatos: { "tipo": "estado", "estado": "reprobado" | "aprobado" | "exonerado" } o { "tipo": "porcentaje", "valor": 0-100 }. Sin tope, el tope es "aprobado".
- Reparto en grupos: "reparto": "equitativo" (por defecto, partes iguales) o "individual". Con "individual", cada subEvaluación lleva su "peso" (% de la materia que vale esa prueba) y la suma de los pesos no debe superar el pesoEnMateria del grupo.

Ejemplo corto con una opcional y un grupo con reparto individual:
[
  { "id": "1", "tipo": "simple", "nombre": "Parcial", "pesoEnMateria": 60, "tipoNota": "numero", "nota": null, "notaMaxima": 12 },
  { "id": "2", "tipo": "simple", "nombre": "Trabajo extra", "pesoEnMateria": 10, "opcional": true, "topeOpcional": { "tipo": "estado", "estado": "aprobado" }, "tipoNota": "numero", "nota": null, "notaMaxima": 10 },
  { "id": "3", "tipo": "grupo", "nombre": "Prácticos", "pesoEnMateria": 30, "reparto": "individual", "subEvaluaciones": [
    { "id": "3a", "nombre": "Práctico 1", "peso": 10, "tipoNota": "numero", "nota": null, "notaMaxima": 10 },
    { "id": "3b", "nombre": "Práctico 2", "peso": 20, "tipoNota": "numero", "nota": null, "notaMaxima": 10 }
  ]}
]

Mis materias y sus evaluaciones:
[describí acá: nombre de cada materia, exámenes, trabajos, pesos aproximados]

⚠️ IMPORTANTE: Entregá el resultado como un archivo .json para descargar — NO pegues el contenido en el chat.`;
}

export function generarPromptCompleto(): string {
  return `Sos un asistente de la app Cursus. Tu objetivo es generar UN SOLO archivo JSON con el plan de estudios completo Y la configuración de la app.

Para lograrlo:
1. Analizá cualquier archivo, documento o información que te proporcione el usuario (reglamentos, programas, calendarios académicos, etc.).
2. Por cada campo de configuración que no puedas determinar con certeza, preguntale al usuario de a uno por vez, explicándole brevemente para qué sirve ese campo antes de preguntar.
3. Solo incluí en "config" los campos que puedas confirmar. Omití los que queden sin confirmar.
4. Al final, devolvé únicamente el JSON completo, sin texto adicional.

FORMATO DEL JSON (estructura raíz):
{
  "cursus_todo_en_uno": 1,
  "config": { ...campos de configuración... },
  "materias": [ ...array de materias... ]
}

════════════════════════════
SECCIÓN "materias" (array)
════════════════════════════

Cada elemento del array representa una materia con esta estructura:
{
  "nombre": "Nombre de la materia",
  "semestre": 1,
  "creditos_da": 6,
  "creditos_necesarios": 0,
  "creditos_por_tipo": [{ "creditos": 40, "tipos": ["Básica", "Específica"] }],
  "previas": ["Nombre de materia prerequisito"],
  "previas_una_de": [["Opción A", "Opción B"]],
  "previas_a_la_vez": ["Materia que se puede cursar al mismo tiempo"],
  "tipo_formacion": "Básica",
  "bloques": [
    { "fecha": "2026-03-15", "horaInicio": 480, "horaFin": 600, "tipo": "teorica", "salon": "Aula 3", "descripcion": "Repaso del tema 3" }
  ],
  "evaluaciones": [
    { "id": "ev1", "tipo": "simple", "nombre": "Parcial 1", "pesoEnMateria": 50, "tipoNota": "numero", "nota": null, "notaMaxima": 12 }
  ]
}

Reglas para "bloques":
- "fecha": formato ISO YYYY-MM-DD
- "horaInicio" / "horaFin": minutos desde las 00:00 (480 = 8:00, 600 = 10:00)
- "tipo": "teorica", "practica" u "otro" (los exámenes van en evaluaciones, no en bloques)
- "salon" (opcional, string): aula o salón donde se dicta la clase
- "descripcion" (opcional, string, máx. 150 caracteres): nota libre sobre esa clase (ej: tema a ver, qué llevar). Omitila si no hay nada que aclarar.

Reglas para "evaluaciones":
- "tipo": "simple" para una evaluación, "grupo" para agrupar varias.
- "pesoEnMateria": % que pesa en la nota final. La suma de todos debe ser 100.
- "tipoNota": "numero" o "porcentaje". Con "porcentaje", "notaMaxima" debe ser 100 y "nota" va de 0 a 100. "nota": null si no hay nota aún.
- Para grupos: incluí "subEvaluaciones" (sin "tipo" ni "pesoEnMateria"); por defecto el peso del grupo se reparte en partes iguales entre sus pruebas.
- "opcional": true (simple o grupo): la evaluación suma a la nota sin pasar de un tope y nunca la baja. "topeOpcional" (opcional): { "tipo": "estado", "estado": "reprobado" | "aprobado" | "exonerado" } o { "tipo": "porcentaje", "valor": 0-100 }.
- En grupos, "reparto": "equitativo" (por defecto) o "individual". Con "individual", cada prueba lleva "peso" (% de la materia) y la suma no debe superar el pesoEnMateria del grupo.
- Ejemplo: { "id": "ev2", "tipo": "simple", "nombre": "Trabajo extra", "pesoEnMateria": 10, "opcional": true, "topeOpcional": { "tipo": "porcentaje", "valor": 70 }, "tipoNota": "numero", "nota": null, "notaMaxima": 10 }

Campos opcionales por materia: creditos_da, creditos_necesarios, creditos_por_tipo (créditos mínimos sumando las materias de esos tipo_formacion), previas, previas_una_de (grupos donde alcanza con una), previas_a_la_vez (las que se pueden cursar al mismo tiempo; no van en previas), tipo_formacion, bloques, evaluaciones.

════════════════════════════
SECCIÓN "config" (objeto)
════════════════════════════

Campos disponibles (preguntá de a uno por los que no puedas determinar):

NOTAS Y UMBRALES:
- notaMaxima (número): nota máxima. Ej: 12, 10, 100.
- umbralExoneracion (0–100): % mínimo para exonerar.
- umbralAprobacion (0–100): % mínimo para estado "Aprobado" (si existe).
- umbralPorExamen (0–100): % mínimo para tener derecho a examen.
- umbralExamenExoneracion (0–100): % mínimo EN EL EXAMEN para aprobar/salvar.
- usarEstadoAprobado (true/false): ¿existe el estado "Aprobado" separado de "Exonerado"?
- aprobadoHabilitaPrevias (true/false): ¿"Aprobado" desbloquea correlativas?
- oportunidadesExamenDefault (entero ≥ 1): oportunidades de examen por defecto.

PERÍODOS DE EXAMEN:
- modoExamen ("manual" o "automatico").
- periodosExamen (array de { "inicio", "fin" }): períodos de examen (solo si automatico). Formato 'DD-MM' si se repiten cada año (con examenRepetirCiclo: true) o 'YYYY-MM-DD' si son fechas puntuales. La oportunidad de examen se descuenta al terminar cada período.
- examenRepetirCiclo (true/false): ¿los períodos se repiten todos los años?

TIPOS DE FORMACIÓN:
- tiposFormacion (array de strings): Ej: ["Básica","Específica","Electiva"].

ETIQUETAS DE TIPOS DE BLOQUE (para el horario):
- labelTeorica (string) y abrevTeorica (string, máx 3 chars): nombre y abreviatura para clases teóricas.
- labelPractica (string) y abrevPractica (string, máx 3 chars): para clases prácticas.
- labelParcial (string) y abrevParcial (string, máx 3 chars): para parciales/exámenes.
- labelOtro (string) y abrevOtro (string, máx 3 chars): para otros tipos.

HORARIO:
- horarioPrimerDia ("lunes" o "domingo"): primer día de la semana.
- mostrarNombreCompletoEnBloque (true/false): mostrar nombre completo o abreviatura en bloques.
- horarioMostrarEvaluaciones (true/false): mostrar evaluaciones con fecha como bloques en el horario.
- horarioMostrarLineaHoraActual (true/false): mostrar una línea horizontal con la hora actual en el día de hoy del horario.

TARJETAS DE MATERIAS:
- tarjetaCreditosBadge ("da", "necesita" o "ambos"): badge de créditos en tarjeta.
- tarjetaBadgeOrden ("da_primero" o "necesita_primero"): orden de badges si son ambos.
- tarjetaMostrarNota (true/false): mostrar nota en tarjeta.
- tarjetaNota ("numero" o "porcentaje"): formato de la nota.
- tarjetaPrevias ("todas", "faltantes" o "ninguna"): qué previas mostrar.
- tarjetaPreviasFormato ("numero_nombre" o "nombre"): formato de previas.
- tarjetaAvisoPrevias (true/false): mostrar aviso de previas incumplidas.
- tarjetaTipoFormacion (true/false): mostrar tipo de formación.
- tarjetaCreditosExtendida ("da", "necesita" o "ambos"): créditos en vista expandida.
- tarjetaMostrarToggleCursando (true/false): botón para marcar como Cursando.

EVALUACIONES:
- barraProgresoEvaluaciones (true/false): mostrar, al editar una materia, una barra con el avance de la nota sobre los umbrales de aprobación y exoneración.
- mostrarCuantoNecesitas (true/false): mostrar, al editar una materia, una tarjeta "Cuánto necesitás" con lo que hay que sacar en las evaluaciones pendientes para llegar a cada estado.
- cuantoNecesitasVista ("escalera" o "proxima"): vista de esa tarjeta: "escalera" es la vista Panorama (todos los estados a la vez) y "proxima" la vista Próxima prueba (lo que hay que sacar en la próxima evaluación).

CARRERA Y MÉTRICAS (1.9.0):
- encabezadoSemestreEstilo ("materias", "barra", "iconos" o "anillo"): cómo resumir el avance en el encabezado de cada semestre.
- encabezadoSemestreCreditos (true/false): mostrar créditos obtenidos sobre el total en el encabezado del semestre.
- encabezadoSemestreCreditosCuenta ("exonerados" o "exonerados_aprobados"): qué materias suman créditos obtenidos en ese encabezado.
- carreraCifrasEstilo ("simple", "meta" o "anillo"): estilo de las cifras de la carrera.
- creditosModalAgruparTipo (true/false): agrupar por tipo de formación el detalle de créditos obtenidos.
- tarjetaDiseno ("clasica" o "dos_lineas"): diseño de la tarjeta de materia.
- metricasCreditosContar ("exonerados", "exonerados_aprobados" o "ambos"): qué créditos cuenta Métricas como obtenidos.
- cuelloBotellaSemestresAdelante (entero ≥ 1): cuántos semestres siguientes (después del actual) se miran en los cuellos de botella.
- cuelloBotellaMostrarCursando (true/false): con "solo siguiente", mostrar siempre las materias cursando que traban a otras.
- plazoExamenAnios (entero ≥ 0): años que se tiene para dar el examen desde que la materia quedó reprobada/aprobada (0 = sin plazo).
- plazoExamenAplica ("reprobadas", "aprobadas" o "ambas"): a qué estados aplica el plazo.

HORARIO, IDIOMA Y NOVEDADES (1.9.5):
- horarioCuentaRegresiva (true/false): mostrar en el horario cuánto falta para cada evaluación (hoy, mañana, en N días).
- idioma ("es"): idioma de la app. Por ahora solo español.
- mostrarNovedadesAlActualizar (true/false): abrir la ventana de novedades cuando la app se actualiza.

════════════════════════════
EJEMPLO COMPLETO
════════════════════════════

{
  "cursus_todo_en_uno": 1,
  "config": {
    "notaMaxima": 12,
    "umbralExoneracion": 85,
    "umbralAprobacion": 60,
    "umbralPorExamen": 45,
    "usarEstadoAprobado": true,
    "oportunidadesExamenDefault": 3,
    "tiposFormacion": ["Básica", "Específica"]
  },
  "materias": [
    {
      "nombre": "Cálculo I",
      "semestre": 1,
      "creditos_da": 6,
      "tipo_formacion": "Básica",
      "evaluaciones": [
        { "id": "1", "tipo": "simple", "nombre": "Parcial", "pesoEnMateria": 50, "tipoNota": "numero", "nota": null, "notaMaxima": 12 },
        { "id": "2", "tipo": "simple", "nombre": "Final", "pesoEnMateria": 50, "tipoNota": "numero", "nota": null, "notaMaxima": 12 }
      ]
    },
    { "nombre": "Cálculo II", "semestre": 2, "creditos_da": 6, "previas": ["Cálculo I"], "tipo_formacion": "Básica" }
  ]
}

Mi carrera:
[describí tu carrera acá: materias, semestres, previas, horarios, evaluaciones y reglamento de evaluación]

⚠️ IMPORTANTE: Entregá el resultado como un archivo .json para descargar — NO pegues el contenido en el chat.`;
}

export function esFormatoMultiMateriaEval(parsed: unknown[]): boolean {
  if (!Array.isArray(parsed) || parsed.length === 0) return false;
  const first = parsed[0];
  return (
    typeof first === 'object' &&
    first !== null &&
    'materia' in first &&
    'evaluaciones' in first &&
    Array.isArray((first as any).evaluaciones)
  );
}

export type ModoImport = 'solo_nuevas' | 'actualizar' | 'reemplazar';

/**
 * Given a list of Materias where esPreviaDe is populated,
 * recomputes previasNecesarias for the whole list by inverting esPreviaDe.
 */
function deriveRelaciones(materias: Materia[]): Materia[] {
  const result = materias.map(m => ({ ...m, esPreviaDe: [] as number[] }));
  result.forEach(m => {
    m.previasNecesarias.forEach(numPrev => {
      const prev = result.find(x => x.numero === numPrev);
      if (prev && !prev.esPreviaDe.includes(m.numero)) {
        prev.esPreviaDe.push(m.numero);
      }
    });
  });
  return result;
}

/**
 * Merges a parsed MateriaJson array into the existing Materia list.
 * - 'solo_nuevas':  only adds entries whose nombre doesn't already exist
 * - 'actualizar':   updates semestre/créditos/previas/tipoFormación for matches;
 *                   preserves evaluaciones, bloques, faltas, cursando, notas,
 *                   and adds the bloques/evaluaciones the materia doesn't have yet
 * - 'reemplazar':   discards existing, returns fresh list from jsonData
 */
/** El mismo largo que acepta el formulario. */
const MAX_LARGO_NOMBRE = 100;

export function validarItemsMateriaJson(datos: MateriaJson[]): void {
  datos.forEach((d, i) => {
    if (!d || typeof d !== 'object' || typeof d.nombre !== 'string' || !d.nombre.trim()) {
      throw new Error(`Materia ${i + 1}: el campo "nombre" es obligatorio y debe ser texto.`);
    }
    if (enUnRenglon(d.nombre).length > MAX_LARGO_NOMBRE) {
      throw new Error(`Materia ${i + 1} ("${enUnRenglon(d.nombre).slice(0, 40)}…"): el nombre puede tener hasta ${MAX_LARGO_NOMBRE} letras.`);
    }
    if (!Number.isInteger(d.semestre) || d.semestre < 1 || d.semestre > MAX_SEMESTRE) {
      throw new Error(`Materia "${d.nombre}": "semestre" debe ser un número entero de 1 a ${MAX_SEMESTRE}.`);
    }
    if (d.creditos_da !== undefined && (typeof d.creditos_da !== 'number' || !isFinite(d.creditos_da) || d.creditos_da < 0)) {
      throw new Error(`Materia "${d.nombre}": "creditos_da" debe ser un número >= 0.`);
    }
    if (d.creditos_necesarios !== undefined && (typeof d.creditos_necesarios !== 'number' || !isFinite(d.creditos_necesarios) || d.creditos_necesarios < 0)) {
      throw new Error(`Materia "${d.nombre}": "creditos_necesarios" debe ser un número >= 0.`);
    }
    if (d.creditos_por_tipo !== undefined && (!Array.isArray(d.creditos_por_tipo)
      || !d.creditos_por_tipo.every(x => x && typeof x.creditos === 'number' && isFinite(x.creditos) && x.creditos >= 0
        && Array.isArray(x.tipos) && x.tipos.every(t => typeof t === 'string')))) {
      throw new Error(`Materia "${d.nombre}": "creditos_por_tipo" debe ser un array de { "creditos": número, "tipos": [nombres] }.`);
    }
    if (d.previas !== undefined && (!Array.isArray(d.previas) || !d.previas.every(p => typeof p === 'string'))) {
      throw new Error(`Materia "${d.nombre}": "previas" debe ser un array de nombres.`);
    }
    if (d.previas_a_la_vez !== undefined && (!Array.isArray(d.previas_a_la_vez) || !d.previas_a_la_vez.every(p => typeof p === 'string'))) {
      throw new Error(`Materia "${d.nombre}": "previas_a_la_vez" debe ser un array de nombres.`);
    }
    if (d.previas_una_de !== undefined && (!Array.isArray(d.previas_una_de)
      || !d.previas_una_de.every(g => Array.isArray(g) && g.every(p => typeof p === 'string')))) {
      throw new Error(`Materia "${d.nombre}": "previas_una_de" debe ser un array de grupos de nombres.`);
    }
  });
}

/**
 * Cambia los ids de `nuevas` que ya estén usados. Los que arma la importación salen del número y la posición,
 * así que se repiten entre archivos, y guardar con un id repetido pisa la materia que lo tenía.
 */
function idsPropios(existentes: Materia[]): <T extends { id: string }>(x: T) => T {
  const usados = new Set<string>();
  for (const m of existentes) {
    usados.add(m.id);
    (m.bloques ?? []).forEach(b => usados.add(b.id));
    m.evaluaciones.forEach(e => {
      usados.add(e.id);
      if (e.tipo === 'grupo') e.subEvaluaciones.forEach(s => usados.add(s.id));
    });
  }
  return x => {
    let id = x.id;
    while (usados.has(id)) id = generarIdUnico();
    usados.add(id);
    return id === x.id ? x : { ...x, id };
  };
}

function evaluacionPropia(e: Evaluacion, propio: ReturnType<typeof idsPropios>): Evaluacion {
  const ev = propio(e);
  return ev.tipo === 'grupo' ? { ...ev, subEvaluaciones: ev.subEvaluaciones.map(propio) } : ev;
}

function conIdsPropios(nuevas: Materia[], existentes: Materia[]): Materia[] {
  const propio = idsPropios(existentes);
  return nuevas.map(m => ({
    ...propio(m),
    bloques: (m.bloques ?? []).map(propio),
    evaluaciones: m.evaluaciones.map(e => evaluacionPropia(e, propio)),
  }));
}

/**
 * Reparte las evaluaciones de un archivo [{ materia, evaluaciones }] entre las materias (por nombre o número).
 * Una materia puede aparecer varias veces: se juntan todas. `porMateria` va de id a evaluaciones a agregar.
 * Las que la materia ya tiene no se agregan de nuevo: `repetidas` dice cuántas fueron.
 * Un nombre que tienen varias materias no dice de cuál son: no se agregan, y va en `ambiguas`.
 */
export function repartirEvaluaciones(
  materias: Materia[],
  entradas: { materia: unknown; evaluaciones: Evaluacion[] }[],
): { porMateria: Map<string, Evaluacion[]>; procesadas: number; repetidas: number; ambiguas: string[] } {
  const propio = idsPropios(materias);
  const porMateria = new Map<string, Evaluacion[]>();
  let procesadas = 0;
  let repetidas = 0;
  const ambiguas = new Set<string>();
  // Sin la nota: pudo cambiar después de importarla. Se cuentan, porque puede haber dos "Parcial" iguales.
  const clave = (e: Evaluacion) => [e.tipo, e.nombre.trim().toLowerCase(), e.pesoEnMateria].join('|');
  const fechaDe = (e: Evaluacion) => (e.tipo === 'simple' ? e.fecha ?? '' : '');
  const yaEstan = new Map<string, Evaluacion[]>();
  for (const { materia, evaluaciones } of entradas) {
    const buscada = String(materia).trim().toLowerCase();
    const porNumero = materias.filter(x => String(x.numero) === buscada);
    const exactas = materias.filter(x => x.nombre.trim().toLowerCase() === buscada);
    const porNombre = exactas.length > 0 ? exactas : materias.filter(x => plano(x.nombre) === plano(String(materia)));
    // Escrito como número es el N°; como texto manda el nombre, por si una materia se llama "12".
    const [primero, segundo] = typeof materia === 'number' ? [porNumero, porNombre] : [porNombre, porNumero];
    const posibles = primero.length > 0 ? primero : segundo;
    if (posibles.length > 1) ambiguas.add(String(materia).trim());
    if (posibles.length !== 1) continue;
    const m = posibles[0];
    if (!yaEstan.has(m.id)) yaEstan.set(m.id, [...m.evaluaciones]);
    const quedan = yaEstan.get(m.id)!;
    const sacar = (e: Evaluacion, vale: (x: Evaluacion) => boolean): boolean => {
      const i = quedan.findIndex(x => clave(x) === clave(e) && vale(x));
      if (i < 0) return true;
      quedan.splice(i, 1);
      repetidas++;
      return false;
    };
    const nuevas = normalizarEvaluacionesImportadas(evaluaciones)
      .filter(e => sacar(e, x => fechaDe(x) === fechaDe(e)))
      // La fecha se le pudo poner después de importarla: sin fecha en el archivo, es la misma.
      .filter(e => fechaDe(e) !== '' || sacar(e, () => true))
      .map(e => evaluacionPropia(e, propio));
    if (nuevas.length > 0) porMateria.set(m.id, [...(porMateria.get(m.id) ?? []), ...nuevas]);
    procesadas++;
  }
  return { porMateria, procesadas, repetidas, ambiguas: [...ambiguas] };
}

/** Texto para después de importar evaluaciones de varias materias. */
/** Evaluaciones del archivo que no se entendieron y no entran; '' si se leyeron todas. */
export const textoIlegibles = (n: number): string =>
  (n <= 0 ? '' : n === 1 ? '1 evaluación no se entendió y no entra.' : `${n} evaluaciones no se entendieron y no entran.`);

export function resumenEvaluaciones(r: { procesadas: number; repetidas: number; ambiguas?: string[] }, total: number, recortadas: string[], ilegibles = 0): string {
  const partes = [`${r.procesadas} de ${total} materias procesadas.`];
  if (r.repetidas > 0) partes.push(r.repetidas === 1 ? '1 evaluación ya estaba y no se repitió.' : `${r.repetidas} evaluaciones ya estaban y no se repitieron.`);
  if (r.ambiguas?.length) partes.push(`Hay más de una materia llamada ${unirConY(r.ambiguas.map(a => `"${a}"`))}: en el archivo, poné el número en lugar del nombre.`);
  if (recortadas.length > 0) partes.push(`Entran hasta ${MAX_EVALS_IMPORT} por materia: faltaron de ${recortadas.join(', ')}.`);
  if (ilegibles > 0) partes.push(textoIlegibles(ilegibles));
  return partes.join(' ');
}

export function mergeImportar(
  existentes: Materia[],
  jsonData: MateriaJson[],
  modo: ModoImport,
  oportunidades: number,
): Materia[] {
  return importarCarreraJson(existentes, jsonData, modo, oportunidades).materias;
}

/** Suma a una materia que ya está las clases y evaluaciones del archivo que le faltan. Lo que tiene no se toca. */
function sumarLoQueFalta(m: Materia, d: MateriaJson, propio: ReturnType<typeof idsPropios>): Materia {
  if (!d.bloques?.length && !d.evaluaciones?.length) return m;
  const leida = crearMateria({ ...d, numero: m.numero }, 0, {}, m.oportunidadesExamen);
  const nuevas = repartirEvaluaciones([m], [{ materia: m.numero, evaluaciones: leida.evaluaciones }]).porMateria.get(m.id) ?? [];
  const conClases = sumarBloques(m, leida.bloques ?? []);
  return nuevas.length === 0 ? conClases
    : { ...conClases, evaluaciones: [...m.evaluaciones, ...nuevas.map(e => evaluacionPropia(e, propio))] };
}

/** Lo mismo que `mergeImportar`, con los avisos para mostrar antes de confirmar. */
export function importarCarreraJson(
  existentes: Materia[],
  jsonData: MateriaJson[],
  modo: ModoImport,
  oportunidades: number,
): Importacion {
  validarItemsMateriaJson(jsonData);
  if (modo === 'reemplazar') return armarCarrera(jsonData, oportunidades);
  // Una previa a un número que no existe pasaría a señalar a la primera materia nueva que lo reciba.
  existentes = sinPreviasInexistentes(existentes);

  // Las que ya están conservan su número; las nuevas siguen después del más alto.
  const pares = emparejarPorNombre(existentes, jsonData);
  const maxNum = existentes.reduce((acc, m) => Math.max(acc, m.numero), 0);
  let agregadas = 0;
  const numeros = pares.map(m => m?.numero ?? maxNum + ++agregadas);
  const propio = idsPropios(existentes);
  const sinSumar = modo !== 'solo_nuevas' ? []
    : pares.flatMap((m, i) => (m && sumarLoQueFalta(m, jsonData[i], propio) !== m ? [m.nombre] : []));
  const avisoSinSumar = sinSumar.length === 0 ? [] : [
    `${unirConY([...sinSumar.slice(0, 3).map(n => `"${n}"`), ...(sinSumar.length > 3 ? [`${sinSumar.length - 3} más`] : [])])} ya ${sinSumar.length === 1 ? 'está' : 'están'} en tu carrera: las clases y evaluaciones que trae el archivo no se agregan. Para sumarlas, elegí "Actualizar" en Ajustes → Datos → Cargar datos.`,
  ];
  if (modo === 'solo_nuevas' && agregadas === 0) return { materias: existentes, avisos: avisoSinSumar };

  const lector = lectorDePrevias(jsonData, numeros, existentes);
  const creadas: Materia[] = [];
  const actualizadas = new Map<string, Materia>();
  jsonData.forEach((d, i) => {
    const existing = pares[i];
    if (!existing) {
      creadas.push(crearMateria({ ...d, numero: numeros[i] }, creadas.length, lector.leer(i), oportunidades));
      return;
    }
    if (modo === 'solo_nuevas') return;
    const { previas, unaDe, aLaVez } = lector.leer(i);
    actualizadas.set(existing.id, {
      ...sumarLoQueFalta(existing, d, propio),
      semestre: d.semestre,
      creditosQueDA: d.creditos_da ?? existing.creditosQueDA,
      creditosNecesarios: d.creditos_necesarios ?? existing.creditosNecesarios,
      creditosPorTipo: d.creditos_por_tipo !== undefined ? limpiarMinimos(d.creditos_por_tipo) : existing.creditosPorTipo,
      tipoFormacion: d.tipo_formacion === '' ? undefined : textoOpcional(d.tipo_formacion) ?? existing.tipoFormacion,
      // Sin el campo en el JSON se conservan las actuales (igual que con los créditos).
      ...armarPrevias({
        previas: previas ?? comunesAEscribir(existing),
        unaDe: unaDe ?? existing.previasOpciones,
        aLaVez: aLaVez ?? existing.previasSimultaneas,
      }),
    });
  });

  const resultado = [
    ...existentes.map(m => actualizadas.get(m.id) ?? m),
    ...conIdsPropios(creadas, existentes),
  ];
  resultado.sort((a, b) => a.semestre !== b.semestre ? a.semestre - b.semestre : a.numero - b.numero);
  return conAvisos(deriveRelaciones(resultado), [...lector.avisos(), ...gruposRecortados(jsonData.filter((_, i) => !pares[i])), ...avisoSinSumar]);
}

export interface PreviaImportacion {
  /** Materias que se crean. */
  nuevas: string[];
  /** Materias existentes que se modifican (en 'reemplazar': las que están en ambos lados). */
  cambian: string[];
  /** Materias actuales que desaparecen. */
  borran: string[];
  /** Existentes que quedan igual. */
  sinCambios: number;
  /** Cosas del archivo para revisar antes de confirmar (previas que no se encontraron, etc.). */
  avisos: string[];
}

/** Calcula qué haría `mergeImportar` sin aplicar nada. Propaga los errores de validación. */
export function previsualizarImportacion(
  actuales: Materia[],
  nuevas: MateriaJson[],
  modo: ModoImport,
  oportunidades: number,
): PreviaImportacion {
  const { materias: resultado, avisos } = importarCarreraJson(actuales, nuevas, modo, oportunidades);

  // Al reemplazar todas son nuevas: se comparan por nombre. En los otros modos, las que ya estaban conservan su id.
  const porId = new Map(actuales.map(m => [m.id, m]));
  const pares = modo === 'reemplazar' ? emparejarPorNombre(actuales, resultado) : resultado.map(m => porId.get(m.id));

  const nombresPrevias = (m: Materia, lista: Materia[]): string => {
    const existen = new Set(lista.map(x => x.numero));
    const nombres = (l: number[]) => l.filter(n => existen.has(n)).sort((a, b) => a - b).join('|');
    return [nombres(m.previasNecesarias), nombres(m.previasSimultaneas ?? []), ...(m.previasOpciones ?? []).map(nombres).sort()].join('||');
  };

  const claveMinimos = (m: Materia) => (m.creditosPorTipo ?? [])
    .map(x => [x.creditos, ...x.tipos.map(normalizarTipo).sort()].join('|')).sort().join('||');

  const cambio = (a: Materia, r: Materia): boolean =>
    a.semestre !== r.semestre ||
    a.creditosQueDA !== r.creditosQueDA ||
    a.creditosNecesarios !== r.creditosNecesarios ||
    a.bloques !== r.bloques ||
    a.evaluaciones !== r.evaluaciones ||
    claveMinimos(a) !== claveMinimos(r) ||
    (a.tipoFormacion ?? '') !== (r.tipoFormacion ?? '') ||
    nombresPrevias(a, actuales) !== nombresPrevias(r, resultado);

  const out: PreviaImportacion = { nuevas: [], cambian: [], borran: [], sinCambios: 0, avisos };
  resultado.forEach((r, i) => {
    const a = pares[i];
    if (!a) out.nuevas.push(r.nombre);
    else if (modo === 'reemplazar' || cambio(a, r)) out.cambian.push(r.nombre);
    else out.sinCambios++;
  });
  const quedan = new Set(pares);
  actuales.forEach(a => { if (!quedan.has(a)) out.borran.push(a.nombre); });

  const ordenar = (xs: string[]) => xs.sort((x, y) => x.localeCompare(y, 'es'));
  ordenar(out.nuevas); ordenar(out.cambian); ordenar(out.borran);
  return out;
}

/** Archivo de carrera: materias más la lista de tipos de formación de Ajustes (con su orden). */
export function carreraAJson(materias: Materia[], tiposFormacion: string[]): {
  cursus_carrera: 1; tipos_formacion: string[]; materias: MateriaJson[];
} {
  return { cursus_carrera: 1, tipos_formacion: sanitizarTipos(tiposFormacion), materias: materiasAJson(materias) };
}

/** True si el dato tiene la forma del archivo de carrera nuevo. */
export function esCarreraObjeto(datos: unknown): datos is { cursus_carrera: number; materias: unknown[] } {
  return typeof datos === 'object' && datos !== null && !Array.isArray(datos)
    && (datos as any).cursus_carrera === 1 && Array.isArray((datos as any).materias);
}

/** Lee un archivo de carrera: acepta el objeto nuevo y el array viejo (tipos = []). */
export function leerCarreraJson(datos: unknown): { materias: MateriaJson[]; tipos: string[] } | null {
  if (Array.isArray(datos)) return { materias: datos as MateriaJson[], tipos: [] };
  if (esCarreraObjeto(datos)) {
    return { materias: datos.materias as MateriaJson[], tipos: sanitizarTipos((datos as any).tipos_formacion) };
  }
  return null;
}

export function materiasAJson(materias: Materia[]): MateriaJson[] {
  const numeroANombre = new Map<number, string>();
  materias.forEach(m => numeroANombre.set(m.numero, m.nombre));
  const repetidos = nombresRepetidos(materias.map(m => m.nombre));

  return materias.map(m => {
    const comunes = comunesAEscribir(m);
    const nombres = (l: number[]) => l.map(num => numeroANombre.get(num)).filter((n): n is string => n !== undefined);
    const previas = nombres(comunes);
    const aLaVez = nombres(m.previasSimultaneas ?? []);
    const unaDe = (m.previasOpciones ?? []).map(nombres).filter(g => g.length > 0);

    // Lo vacío también va: al actualizar otra carrera, un campo ausente se deja como estaba.
    const entry: MateriaJson = {
      nombre: m.nombre,
      semestre: m.semestre,
      numero: m.numero,
      creditos_da: m.creditosQueDA,
      creditos_necesarios: m.creditosNecesarios,
      creditos_por_tipo: (m.creditosPorTipo ?? []).map(({ creditos, tipos }) => ({ creditos, tipos })),
      previas,
      previas_una_de: unaDe,
      previas_a_la_vez: aLaVez,
      tipo_formacion: m.tipoFormacion ?? '',
    };
    const conRepetido = [...comunes, ...(m.previasOpciones ?? []).flat(), ...(m.previasSimultaneas ?? [])]
      .filter(n => repetidos.has((numeroANombre.get(n) ?? '').trim()));
    if (conRepetido.length > 0) entry.previas_numeros = conRepetido;
    return entry;
  });
}

export interface ConfigJsonResult {
  aplicados: string[];
  ignorados: { campo: string; motivo: string }[];
}

/** Campos de un archivo de configuración que no lee `aplicarConfigJson`: la marca del formato y los colores. */
const CAMPOS_APARTE = [
  'cursus_config', 'coloresHorario', 'coloresEvaluacionesGrupales', 'coloresGruposEvaluacion', 'coloresEvaluacionesSimples',
];

export function aplicarConfigJson(
  datos: unknown,
  actualizarConfig: (partial: Partial<import('../types').Config>) => void,
  /** Configuración actual: los umbrales del archivo se miran junto con los que no trae. */
  actual: Partial<Config> = {},
): ConfigJsonResult {
  const aplicados: string[] = [];
  const ignorados: { campo: string; motivo: string }[] = [];

  if (
    typeof datos !== 'object' || datos === null ||
    (datos as any).cursus_config !== 1
  ) {
    throw new Error('Formato no reconocido. El JSON debe tener "cursus_config": 1.');
  }

  const crudo = datos as Record<string, unknown>;
  // Los campos que se leen acá abajo quedan anotados: los demás son los que la app no reconoce.
  const conocidos = new Set<string>(CAMPOS_APARTE);
  const d = new Proxy(crudo, { get: (o, k: string) => { conocidos.add(k); return o[k]; } });
  const update: Partial<import('../types').Config> = {};

  const num = (key: string, min: number, max: number) => {
    const v = d[key];
    if (v === undefined) return;
    if (typeof v !== 'number' || !isFinite(v) || v < min || v > max) {
      ignorados.push({ campo: key, motivo: `debe ser número entre ${min} y ${max}` });
      return;
    }
    (update as any)[key] = v;
    aplicados.push(key);
  };

  const entero = (key: string, min: number, max: number) => {
    const v = d[key];
    if (v === undefined) return;
    if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) {
      ignorados.push({ campo: key, motivo: `debe ser número entero entre ${min} y ${max}` });
      return;
    }
    (update as any)[key] = v;
    aplicados.push(key);
  };

  const bool = (key: string) => {
    const v = d[key];
    if (v === undefined) return;
    if (typeof v !== 'boolean') {
      ignorados.push({ campo: key, motivo: 'debe ser true o false' });
      return;
    }
    (update as any)[key] = v;
    aplicados.push(key);
  };

  const oneOf = (key: string, options: string[]) => {
    const v = d[key];
    if (v === undefined) return;
    if (typeof v !== 'string' || !options.includes(v)) {
      ignorados.push({ campo: key, motivo: `debe ser uno de: ${options.join(', ')}` });
      return;
    }
    (update as any)[key] = v;
    aplicados.push(key);
  };

  const str = (key: string, maxLen = MAX_LARGO_NOMBRE_TIPO) => {
    const v = d[key];
    if (v === undefined) return;
    if (typeof v !== 'string' || !v.trim() || v.length > maxLen) {
      ignorados.push({ campo: key, motivo: `debe ser texto de 1 a ${maxLen} caracteres` });
      return;
    }
    (update as any)[key] = v.trim();
    aplicados.push(key);
  };

  const tiposDeFormacion = (key: 'tiposFormacion') => {
    const v = d[key];
    if (v === undefined) return;
    if (!Array.isArray(v) || !v.every((x: unknown) => typeof x === 'string')) {
      ignorados.push({ campo: key, motivo: 'debe ser array de textos' });
      return;
    }
    update[key] = sanitizarTipos(v);
    aplicados.push(key);
  };

  // Fechas de examen: 'YYYY-MM-DD', o 'DD-MM' cuando el período se repite cada año.
  const fechasExamen = (key: string, ciclo: boolean) => {
    const v = d[key];
    if (v === undefined) return;
    const valida = (x: unknown) => fechaExamenValida(x, ciclo);
    if (!Array.isArray(v) || !v.every(valida)) {
      ignorados.push({ campo: key, motivo: ciclo ? 'debe ser array de fechas DD-MM' : 'debe ser array de fechas YYYY-MM-DD' });
      return;
    }
    (update as any)[key] = v;
    aplicados.push(key);
    // Las fechas y el modo "repetir cada año" tienen que quedar siempre en el mismo formato.
    update.examenRepetirCiclo = ciclo;
  };

  // Períodos de examen (2.0.0): lista de { inicio, fin }, mismo formato de fechas que `fechasExamen`.
  const periodosExamenJson = (ciclo: boolean) => {
    const v = d.periodosExamen;
    if (v === undefined) return;
    if (!Array.isArray(v) || v.length > 100 || !v.every(p => periodoExamenValido(p, ciclo))) {
      ignorados.push({
        campo: 'periodosExamen',
        motivo: ciclo
          ? 'debe ser array de { inicio, fin } con fechas DD-MM que existan (puede cruzar fin de año)'
          : 'debe ser array de { inicio, fin } con fechas YYYY-MM-DD que existan (inicio <= fin)',
      });
      return;
    }
    update.periodosExamen = (v as { inicio: string; fin: string }[]).map(p => ({ inicio: p.inicio, fin: p.fin }));
    aplicados.push('periodosExamen');
    update.examenRepetirCiclo = ciclo;
  };

  num('notaMaxima', 1, 1000);
  num('umbralExoneracion', 0, 100);
  num('umbralAprobacion', 0, 100);
  num('umbralPorExamen', 0, 100);
  num('umbralExamenExoneracion', 0, 100);
  bool('usarEstadoAprobado');
  bool('aprobadoHabilitaPrevias');
  entero('oportunidadesExamenDefault', 1, 99);
  tiposDeFormacion('tiposFormacion');
  oneOf('modoExamen', ['manual', 'automatico']);
  // Si el archivo no dice si se repiten, se deduce: las fechas sin año solo pueden repetirse.
  const fechas = [d.fechasLimiteExamen, d.periodosExamen].flatMap(l => (Array.isArray(l) ? l : []))
    .flatMap(x => (x && typeof x === 'object' ? [x.inicio, x.fin] : [x]));
  const ciclo = d.examenRepetirCiclo === true
    || (d.examenRepetirCiclo === undefined && fechas.length > 0 && fechas.every(f => fechaExamenValida(f, true)));
  fechasExamen('fechasLimiteExamen', ciclo);
  periodosExamenJson(ciclo);
  // Archivo de una versión anterior (solo fechas sueltas): cada fecha pasa a ser un período de un día.
  if (d.periodosExamen === undefined && Array.isArray(update.fechasLimiteExamen)) {
    update.periodosExamen = update.fechasLimiteExamen.map(f => ({ inicio: f, fin: f }));
    aplicados.push('periodosExamen');
  }
  oneOf('mostrarNotaComo', ['numero', 'porcentaje']);
  str('labelTeorica');
  str('abrevTeorica', 3);
  str('labelPractica');
  str('abrevPractica', 3);
  str('labelParcial');
  str('abrevParcial', 3);
  str('labelOtro');
  str('abrevOtro', 3);
  bool('mostrarNombreCompletoEnBloque');
  bool('horarioMostrarEvaluaciones');
  bool('horarioMostrarLineaHoraActual');
  bool('barraProgresoEvaluaciones');
  bool('mostrarCuantoNecesitas');
  oneOf('cuantoNecesitasVista', ['escalera', 'proxima']);
  bool('horarioCuentaRegresiva');
  oneOf('idioma', ['es']);
  bool('mostrarNovedadesAlActualizar');
  oneOf('metricasProgresoEstilo', ['lista', 'anillo']);
  oneOf('notasObtenidasEje', ['con_datos', 'completo']);
  bool('metricasLineasUmbral');
  oneOf('horarioPrimerDia', ['lunes', 'domingo']);
  oneOf('tarjetaCreditosBadge', ['da', 'necesita', 'ambos']);
  oneOf('tarjetaBadgeOrden', ['da_primero', 'necesita_primero']);
  bool('tarjetaMostrarNota');
  oneOf('tarjetaNota', ['numero', 'porcentaje']);
  oneOf('tarjetaPrevias', ['todas', 'faltantes', 'ninguna']);
  oneOf('tarjetaPreviasFormato', ['numero_nombre', 'nombre']);
  bool('tarjetaAvisoPrevias');
  bool('tarjetaAvisoCreditos');
  bool('tarjetaAvisoCreditosExtendida');
  bool('tarjetaTipoFormacion');
  oneOf('tarjetaCreditosExtendida', ['da', 'necesita', 'ambos']);
  bool('tarjetaMostrarToggleCursando');
  oneOf('encabezadoSemestreEstilo', ['materias', 'barra', 'iconos', 'anillo']);
  bool('encabezadoSemestreCreditos');
  oneOf('encabezadoSemestreCreditosCuenta', ['exonerados', 'exonerados_aprobados']);
  oneOf('carreraCifrasEstilo', ['simple', 'meta', 'anillo']);
  bool('creditosModalAgruparTipo');
  oneOf('tarjetaDiseno', ['clasica', 'dos_lineas']);
  oneOf('metricasCreditosContar', ['exonerados', 'exonerados_aprobados', 'ambos']);
  entero('cuelloBotellaSemestresAdelante', 1, 999);
  bool('cuelloBotellaMostrarCursando');
  entero('plazoExamenAnios', 0, 99);
  oneOf('plazoExamenAplica', ['reprobadas', 'aprobadas', 'ambas']);

  for (const key of CAMPOS_EXTRA_CONFIG) {
    if (d[key] === undefined) continue;
    const valor = valorConfigValido(key, d[key]);
    if (valor === undefined) { ignorados.push({ campo: key, motivo: 'tiene un valor que la app no reconoce' }); continue; }
    (update as any)[key] = valor;
    aplicados.push(key);
  }

  Object.keys(crudo).filter(k => !conocidos.has(k))
    .forEach(campo => ignorados.push({ campo, motivo: 'no es un campo que se pueda importar' }));

  const { quitados, motivo } = quitarUmbralesInvalidos(update, actual);
  quitados.forEach(campo => {
    aplicados.splice(aplicados.indexOf(campo), 1);
    ignorados.push({ campo, motivo });
  });

  if (update.modoExamen === 'automatico' && actual.modoExamen === 'manual') {
    Object.assign(update, pasarAAutomatico({ ...actual, ...update } as Config, hoyIso()));
  }

  if (aplicados.length > 0) {
    actualizarConfig(update);
  }

  return { aplicados, ignorados };
}

/**
 * Serializa los campos configurables del Config actual al formato cursus_config v1,
 * listo para exportar y volver a importar con aplicarConfigJson.
 * No incluye campos internos como tema, temaPersonalizado, coloresHorario, fechasEjecutadas.
 */
export function configAJson(config: import('../types').Config): Record<string, unknown> {
  // Config sin migrar (solo fechas sueltas): se exporta como períodos de un día.
  const periodos = config.periodosExamen ?? (config.fechasLimiteExamen ?? []).map(f => ({ inicio: f, fin: f }));
  return {
    cursus_config: 1,
    notaMaxima: config.notaMaxima,
    umbralExoneracion: config.umbralExoneracion,
    umbralAprobacion: config.umbralAprobacion,
    umbralPorExamen: config.umbralPorExamen,
    umbralExamenExoneracion: config.umbralExamenExoneracion,
    usarEstadoAprobado: config.usarEstadoAprobado,
    aprobadoHabilitaPrevias: config.aprobadoHabilitaPrevias,
    oportunidadesExamenDefault: config.oportunidadesExamenDefault,
    tiposFormacion: config.tiposFormacion,
    modoExamen: config.modoExamen,
    periodosExamen: periodos,
    fechasLimiteExamen: periodos.map(p => p.fin), // compatibilidad con versiones anteriores
    examenRepetirCiclo: config.examenRepetirCiclo === true,
    mostrarNotaComo: config.mostrarNotaComo,
    labelTeorica: config.labelTeorica,
    abrevTeorica: config.abrevTeorica,
    labelPractica: config.labelPractica,
    abrevPractica: config.abrevPractica,
    labelParcial: config.labelParcial,
    abrevParcial: config.abrevParcial,
    labelOtro: config.labelOtro,
    abrevOtro: config.abrevOtro,
    mostrarNombreCompletoEnBloque: config.mostrarNombreCompletoEnBloque,
    horarioMostrarEvaluaciones: config.horarioMostrarEvaluaciones,
    horarioPrimerDia: config.horarioPrimerDia,
    horarioMostrarLineaHoraActual: config.horarioMostrarLineaHoraActual,
    barraProgresoEvaluaciones: config.barraProgresoEvaluaciones,
    mostrarCuantoNecesitas: config.mostrarCuantoNecesitas ?? true,
    cuantoNecesitasVista: config.cuantoNecesitasVista ?? 'escalera',
    horarioCuentaRegresiva: config.horarioCuentaRegresiva ?? true,
    idioma: config.idioma ?? 'es',
    mostrarNovedadesAlActualizar: config.mostrarNovedadesAlActualizar ?? true,
    tarjetaCreditosBadge: config.tarjetaCreditosBadge,
    tarjetaBadgeOrden: config.tarjetaBadgeOrden,
    tarjetaMostrarNota: config.tarjetaMostrarNota,
    tarjetaNota: config.tarjetaNota,
    tarjetaPrevias: config.tarjetaPrevias,
    tarjetaPreviasFormato: config.tarjetaPreviasFormato,
    tarjetaAvisoPrevias: config.tarjetaAvisoPrevias,
    tarjetaAvisoCreditos: config.tarjetaAvisoCreditos,
    tarjetaAvisoCreditosExtendida: config.tarjetaAvisoCreditosExtendida,
    tarjetaTipoFormacion: config.tarjetaTipoFormacion,
    tarjetaCreditosExtendida: config.tarjetaCreditosExtendida,
    tarjetaMostrarToggleCursando: config.tarjetaMostrarToggleCursando,
    metricasProgresoEstilo: config.metricasProgresoEstilo ?? 'lista',
    notasObtenidasEje: config.notasObtenidasEje ?? 'con_datos',
    metricasLineasUmbral: config.metricasLineasUmbral ?? true,
    encabezadoSemestreEstilo: config.encabezadoSemestreEstilo ?? 'materias',
    encabezadoSemestreCreditos: config.encabezadoSemestreCreditos ?? false,
    encabezadoSemestreCreditosCuenta: config.encabezadoSemestreCreditosCuenta ?? 'exonerados',
    carreraCifrasEstilo: config.carreraCifrasEstilo ?? 'simple',
    creditosModalAgruparTipo: config.creditosModalAgruparTipo ?? false,
    tarjetaDiseno: config.tarjetaDiseno ?? 'clasica',
    metricasCreditosContar: config.metricasCreditosContar ?? 'exonerados_aprobados',
    cuelloBotellaSemestresAdelante: config.cuelloBotellaSemestresAdelante ?? 1,
    cuelloBotellaMostrarCursando: config.cuelloBotellaMostrarCursando ?? true,
    plazoExamenAnios: config.plazoExamenAnios ?? 0,
    plazoExamenAplica: config.plazoExamenAplica ?? 'ambas',
    ...Object.fromEntries(CAMPOS_EXTRA_CONFIG.filter(k => config[k] !== undefined).map(k => [k, config[k]])),
  };
}

export function generarPromptConfig(): string {
  return `Sos un asistente de configuración de la app Cursus, una app de seguimiento académico universitario.

Tu objetivo es generar un JSON de configuración. Para lograrlo:
1. Analizá cualquier archivo, documento o información que te proporcione el usuario (reglamentos, programas, calendarios académicos, etc.).
2. Por cada campo de configuración que no puedas determinar con certeza a partir de la información provista, preguntale al usuario de a uno por vez, explicándole brevemente para qué sirve ese campo antes de preguntar.
3. Solo incluí en el JSON los campos que puedas confirmar con certeza. Omití los que queden sin confirmar.
4. Al final, devolvé únicamente el JSON, sin texto adicional.

---

CAMPOS DE CONFIGURACIÓN:

1. notaMaxima (número)
   Nota máxima de la carrera. Ejemplos: 12, 10, 100.

2. umbralExoneracion (número, 0–100)
   Porcentaje mínimo sobre la nota máxima para EXONERAR una materia (aprobar sin rendir examen final).

3. umbralAprobacion (número, 0–100)
   Porcentaje mínimo para estar en estado "Aprobado". Solo aplica si la carrera distingue "Aprobado" como estado separado de "Exonerado".

4. umbralPorExamen (número, 0–100)
   Porcentaje mínimo para tener derecho a rendir examen. Por debajo de este valor, la materia se recursa directamente sin poder rendir.

5. umbralExamenExoneracion (número, 0–100)
   Porcentaje mínimo que se debe obtener EN EL EXAMEN para salvar/aprobar la materia.

6. usarEstadoAprobado (true/false)
   ¿La carrera distingue el estado "Aprobado" como categoría separada de "Exonerado"? Algunas carreras van directo de cursado a exonerado o recursar.

7. aprobadoHabilitaPrevias (true/false)
   Solo si usarEstadoAprobado es true. ¿El estado "Aprobado" desbloquea materias correlativas (previas)?

8. oportunidadesExamenDefault (entero ≥ 1)
   Cantidad de oportunidades de examen que tiene una materia por defecto.

9. modoExamen ("automatico" o "manual")
   - "automatico": la app detecta automáticamente cuándo hay período de examen según fechas configuradas.
   - "manual": el usuario activa y desactiva el modo examen manualmente.
   Si elegís "automatico", también necesito el campo periodosExamen.

10. periodosExamen (array de { "inicio", "fin" })
    Solo si modoExamen es "automatico". Cada período de examen del año académico, con su fecha de inicio y de fin.
    Si los períodos se repiten todos los años, usá el formato "DD-MM" (ej: { "inicio": "15-07", "fin": "31-07" }) y agregá "examenRepetirCiclo": true. Si son fechas puntuales, usá "YYYY-MM-DD".
    La oportunidad de examen se descuenta al terminar el período.
    Si el usuario te proporciona un calendario o reglamento con estas fechas, extraélas directamente sin preguntar.

11. tiposFormacion (array de strings)
    Categorías de materias. Ejemplos: ["Básica", "Específica", "Electiva"]. Usá [] si la carrera no tiene categorías.

12. labelTeorica (string) y abrevTeorica (string, máx 3 chars)
    Nombre completo y abreviatura para bloques de clase teórica en el horario. Por defecto: "Teórica" / "T".

13. labelPractica (string) y abrevPractica (string, máx 3 chars)
    Nombre y abreviatura para clases prácticas. Por defecto: "Práctica" / "P".

14. labelParcial (string) y abrevParcial (string, máx 3 chars)
    Nombre y abreviatura para parciales. Por defecto: "Parcial" / "★".

15. labelOtro (string) y abrevOtro (string, máx 3 chars)
    Nombre y abreviatura para otros tipos de bloque. Por defecto: "Otro" / "O".

16. mostrarNombreCompletoEnBloque (true/false)
    En el horario semanal, ¿mostrar el nombre completo ("Teórica") o solo la abreviatura ("T") en cada bloque?

17. horarioMostrarEvaluaciones (true/false)
    ¿Mostrar las evaluaciones con fecha como bloques especiales (📝) en la vista del horario semanal?

18. horarioPrimerDia ("lunes" o "domingo")
    ¿La semana del horario empieza en lunes (Lun→Dom) o en domingo (Dom→Sáb)?

19. tarjetaCreditosBadge ("da", "necesita" o "ambos")
    En la tarjeta de cada materia, ¿qué badge de créditos mostrar?
    "da" = créditos que otorga al aprobarla, "necesita" = créditos acumulados necesarios para cursarla, "ambos" = ambos badges.

20. tarjetaBadgeOrden ("da_primero" o "necesita_primero")
    Si se muestran ambos badges, ¿cuál aparece primero?

21. tarjetaMostrarNota (true/false)
    ¿Mostrar la nota de la materia en su tarjeta?

22. tarjetaNota ("numero" o "porcentaje")
    ¿Cómo mostrar la nota: como número absoluto o como porcentaje?

23. tarjetaPrevias ("todas", "faltantes" o "ninguna")
    ¿Qué previas mostrar en la tarjeta? "todas" = todas las correlativas necesarias, "faltantes" = solo las que el usuario aún no cumplió, "ninguna" = no mostrar previas.

24. tarjetaPreviasFormato ("numero_nombre" o "nombre")
    Formato de las previas en la tarjeta: "numero_nombre" muestra "1. Cálculo I", "nombre" muestra solo "Cálculo I".

25. tarjetaAvisoPrevias (true/false)
    ¿Mostrar un aviso en la tarjeta cuando no se cumplen las previas para cursar la materia?

26. tarjetaTipoFormacion (true/false)
    ¿Mostrar el tipo de formación (Básica, Específica, etc.) en la tarjeta?

27. tarjetaCreditosExtendida ("da", "necesita" o "ambos")
    En la vista expandida de la tarjeta, ¿qué créditos mostrar?

28. tarjetaMostrarToggleCursando (true/false)
    ¿Mostrar un botón en la tarjeta para marcar directamente una materia como "Cursando"?

29. horarioMostrarLineaHoraActual (true/false)
    En el horario semanal, ¿mostrar una línea horizontal que marque la hora actual en el día de hoy?

30. barraProgresoEvaluaciones (true/false)
    En la pantalla de edición de una materia, ¿mostrar una barra de progreso con el avance de la nota sobre los umbrales de aprobación y exoneración?

30a. mostrarCuantoNecesitas (true/false)
    En la pantalla de edición de una materia, ¿mostrar la tarjeta "Cuánto necesitás" con lo que hay que sacar en las evaluaciones que faltan para llegar a cada estado?

30b. cuantoNecesitasVista ("escalera" o "proxima")
    Vista por defecto de esa tarjeta: "escalera" es la vista Panorama (todos los estados a la vez); "proxima" es la vista Próxima prueba (lo que hay que sacar en la próxima evaluación).

31. metricasProgresoEstilo ("lista" o "anillo")
    En Métricas, ¿cómo ver el progreso general? "lista": filas con cifras. "anillo": un anillo con el % de créditos y cuatro cifras.

32. notasObtenidasEje ("con_datos" o "completo")
    En el gráfico "Notas obtenidas" de Métricas: "con_datos" muestra solo las notas que tienen materias; "completo" muestra todas las notas de 0 a la máxima.

33. metricasLineasUmbral (true/false)
    En "Notas obtenidas", ¿marcar las notas de aprobación y exoneración? (Con eje completo, líneas punteadas; con datos, barras pintadas según la zona.)

34. encabezadoSemestreEstilo ("materias", "barra", "iconos" o "anillo")
    En el encabezado de cada semestre de la pantalla Carrera, ¿cómo resumir el avance? "materias": solo la cantidad de materias. "barra": barra de progreso. "iconos": cantidad por estado con su ícono. "anillo": un anillo con el porcentaje.

35. encabezadoSemestreCreditos (true/false)
    En el encabezado del semestre, ¿mostrar también los créditos obtenidos sobre el total del semestre?

36. encabezadoSemestreCreditosCuenta ("exonerados" o "exonerados_aprobados")
    ¿Qué materias suman créditos obtenidos en el encabezado del semestre? "exonerados": solo las exoneradas. "exonerados_aprobados": exoneradas y aprobadas (si el estado Aprobado está habilitado).

37. carreraCifrasEstilo ("simple", "meta" o "anillo")
    En las cifras de la carrera, ¿qué estilo usar? "simple": números sueltos. "meta": créditos obtenidos respecto de la meta. "anillo": un anillo con el porcentaje.

38. creditosModalAgruparTipo (true/false)
    En el detalle de créditos obtenidos, ¿agrupar las materias por tipo de formación?

39. tarjetaDiseno ("clasica" o "dos_lineas")
    ¿Qué diseño usar para la tarjeta de cada materia? "clasica": como siempre. "dos_lineas": más compacta, en dos líneas.

40. metricasCreditosContar ("exonerados", "exonerados_aprobados" o "ambos")
    En Métricas, ¿qué créditos contar como obtenidos? "exonerados": solo exoneradas. "exonerados_aprobados": exoneradas y aprobadas. "ambos": mostrar los dos totales por separado.

41. cuelloBotellaSemestresAdelante (número entero, 1 o más)
    Con "solo siguiente" activado en los cuellos de botella, ¿cuántos semestres incompletos hacia adelante se miran? 1 es solo el siguiente.

42. horarioCuentaRegresiva (true/false)
    En el horario, ¿mostrar cuánto falta para cada evaluación (hoy, mañana, en N días)?

43. idioma ("es")
    Idioma de la app. Por ahora solo existe español ("es").

44. mostrarNovedadesAlActualizar (true/false)
    Cuando la app se actualiza, ¿abrir automáticamente la ventana con las novedades?

---

FORMATO DEL JSON A GENERAR (incluí solo los campos confirmados):

{
  "cursus_config": 1,
  "notaMaxima": 12,
  "umbralExoneracion": 85,
  "umbralAprobacion": 60,
  "umbralPorExamen": 45,
  "umbralExamenExoneracion": 55,
  "usarEstadoAprobado": true,
  "aprobadoHabilitaPrevias": false,
  "oportunidadesExamenDefault": 3,
  "tiposFormacion": ["Básica", "Específica"],
  "modoExamen": "automatico",
  "periodosExamen": [{ "inicio": "2025-07-15", "fin": "2025-07-31" }, { "inicio": "2025-12-10", "fin": "2025-12-22" }],
  "labelTeorica": "Teórica",
  "abrevTeorica": "T",
  "labelPractica": "Práctica",
  "abrevPractica": "P",
  "labelParcial": "Parcial",
  "abrevParcial": "★",
  "labelOtro": "Otro",
  "abrevOtro": "O",
  "mostrarNombreCompletoEnBloque": false,
  "horarioMostrarEvaluaciones": true,
  "horarioPrimerDia": "lunes",
  "horarioMostrarLineaHoraActual": true,
  "tarjetaCreditosBadge": "ambos",
  "tarjetaBadgeOrden": "da_primero",
  "tarjetaMostrarNota": true,
  "tarjetaNota": "numero",
  "tarjetaPrevias": "faltantes",
  "tarjetaPreviasFormato": "nombre",
  "tarjetaAvisoPrevias": true,
  "tarjetaTipoFormacion": false,
  "tarjetaCreditosExtendida": "ambos",
  "tarjetaMostrarToggleCursando": true,
  "barraProgresoEvaluaciones": true,
  "mostrarCuantoNecesitas": true,
  "cuantoNecesitasVista": "escalera",
  "metricasProgresoEstilo": "anillo",
  "notasObtenidasEje": "completo",
  "metricasLineasUmbral": true,
  "encabezadoSemestreEstilo": "barra",
  "encabezadoSemestreCreditos": false,
  "encabezadoSemestreCreditosCuenta": "exonerados",
  "carreraCifrasEstilo": "simple",
  "creditosModalAgruparTipo": false,
  "tarjetaDiseno": "clasica",
  "metricasCreditosContar": "exonerados_aprobados",
  "cuelloBotellaSemestresAdelante": 1,
  "horarioCuentaRegresiva": true,
  "idioma": "es",
  "mostrarNovedadesAlActualizar": true
}

⚠️ IMPORTANTE: Entregá el resultado como un archivo .json para descargar — NO pegues el contenido en el chat.`;
}

function buildSeccionColores(config: Config, materias: Materia[]): string {
  const materiasConHorario = materias.filter(m => {
    const bloques = m.bloques ?? [];
    const tieneEvalsConFecha = config.horarioMostrarEvaluaciones &&
      m.evaluaciones.some(ev => ev.tipo === 'simple' && !!(ev as EvaluacionSimple).fecha);
    return bloques.length > 0 || tieneEvalsConFecha;
  });

  if (materiasConHorario.length === 0) return '';

  const labelTipo = (tipo: string, cfg: Config) => {
    switch (tipo) {
      case 'teorica':  return cfg.labelTeorica  || 'Teórica';
      case 'practica': return cfg.labelPractica || 'Práctica';
      case 'parcial':  return 'Evaluación';
      case 'otro':     return cfg.labelOtro     || 'Otro';
      default:         return tipo;
    }
  };

  const materiasExport = materiasConHorario.map(m => {
    const tiposBloque = [...new Set((m.bloques ?? []).map((b: BloqueHorario) => b.tipo))] as TipoBloque[];
    const tieneEvalsConFecha = config.horarioMostrarEvaluaciones &&
      m.evaluaciones.some(ev => ev.tipo === 'simple' && !!(ev as EvaluacionSimple).fecha);
    if (tieneEvalsConFecha && !tiposBloque.includes('parcial')) tiposBloque.push('parcial');

    // Los mismos que muestra Horarios. "parcial" sin clases de ese tipo es el color de las evaluaciones.
    const colorEval = (ids: { evaluacionId: string; grupoId?: string }) => ({
      fondo: colorDeEvaluacion({ materiaId: m.id, ...ids }, config),
      texto: textoDeEvaluacion({ materiaId: m.id, ...ids }, config),
    });
    const coloresActuales: Record<string, { fondo: string; texto: string }> = {};
    tiposBloque.forEach(t => {
      coloresActuales[t] = t === 'parcial' && !(m.bloques ?? []).some(b => b.tipo === t)
        ? colorEval({ evaluacionId: '' }) : colorDeMateria(m, config, t);
    });

    const grupos = m.evaluaciones.filter(ev => ev.tipo === 'grupo') as GrupoEvaluacion[];
    const gruposEvaluacion = grupos.length > 0
      ? grupos.map(g => ({
          id: g.id,
          nombre: g.nombre,
          colorActual: colorEval({ evaluacionId: '', grupoId: g.id }),
        }))
      : undefined;

    const simplesConFecha = config.horarioMostrarEvaluaciones
      ? (m.evaluaciones.filter(ev => ev.tipo === 'simple' && !!(ev as EvaluacionSimple).fecha) as EvaluacionSimple[])
      : [];
    const evaluacionesConFecha = simplesConFecha.length > 0
      ? simplesConFecha.map(ev => ({
          id: ev.id,
          nombre: ev.nombre,
          colorActual: colorEval({ evaluacionId: ev.id }),
        }))
      : undefined;

    return {
      id: m.id,
      nombre: m.nombre,
      bloques: tiposBloque.map(t => ({ tipo: t, nombre: labelTipo(t, config) })),
      coloresActuales,
      ...(gruposEvaluacion ? { gruposEvaluacion } : {}),
      ...(evaluacionesConFecha ? { evaluacionesConFecha } : {}),
    };
  });

  return `
════════════════════════════
SECCIÓN "config" — COLORES DEL HORARIO
════════════════════════════

Estado actual de colores de mis materias:
${JSON.stringify(materiasExport, null, 2)}

Para cada materia, preguntame qué colores quiero usar para fondo y texto de cada tipo de bloque.
Si la materia tiene "gruposEvaluacion", preguntame también el color de cada grupo.
Si la materia tiene "evaluacionesConFecha", preguntame también el color de cada evaluación individual.

Incluí los colores elegidos dentro de la sección "config" del JSON final con este formato:
- "coloresHorario": { "[id_materia]": { "[tipo_bloque]": { "fondo": "#RRGGBB", "texto": "#RRGGBB" } } }
- "coloresGruposEvaluacion": { "[id_grupo]": { "fondo": "#RRGGBB", "texto": "#RRGGBB" } }
- "coloresEvaluacionesSimples": { "[id_evaluacion]": { "fondo": "#RRGGBB", "texto": "#RRGGBB" } }
(Omitir los que no apliquen o no se modifiquen)`;
}


/** Vacío si lo único elegido son los colores y no hay nada en el horario para colorear. */
export function generarPromptCombinado(
  elegidos: Set<ModuloIA>,
  config: Config,
  materias: Materia[],
  modoCarrera: 'crear' | 'revisar' = 'crear',
): string {
  const seccionColores = elegidos.has('colores') ? buildSeccionColores(config, materias) : '';
  const modulos = new Set([...elegidos].filter(m => m !== 'colores' || seccionColores));
  if (modulos.size === 0) return '';

  // Caso de módulo único: delegar al prompt individual sin cambios
  if (modulos.size === 1) {
    const [unico] = modulos;
    if (unico === 'carrera')      return generarPromptCarrera(modoCarrera);
    if (unico === 'horarios')     return generarPromptHorario(config);
    if (unico === 'evaluaciones') return generarPromptEvaluaciones();
    if (unico === 'config')       return generarPromptConfig();
    if (unico === 'colores') {
      return `Sos un asistente de diseño de colores para una app académica de horarios.\n${seccionColores}\n\nEl JSON final tiene esta forma:\n{\n  "cursus_todo_en_uno": 1,\n  "config": { ...los colores elegidos... }\n}\n\nCuando termines de preguntar, entregá el resultado como un archivo .json para descargar — NO pegues el contenido en el chat.`;
    }
  }

  const tieneMaterias = modulos.has('carrera') || modulos.has('horarios') || modulos.has('evaluaciones');
  const tieneConfig   = modulos.has('config')  || modulos.has('colores');

  const LABELS: Record<ModuloIA, string> = {
    carrera:      'el plan de carrera (materias, semestres, previas)',
    horarios:     'los horarios de las materias',
    evaluaciones: 'las evaluaciones de las materias',
    config:       'la configuración de la app',
    colores:      'los colores del horario',
  };
  const descripcion = [...modulos].map(m => LABELS[m]).join(', ');

  const partes: string[] = [];
  partes.push(`  "cursus_todo_en_uno": 1`);
  if (tieneConfig)   partes.push(`  "config": { ...campos de configuración... }`);
  if (tieneMaterias) partes.push(`  "materias": [ ...array de materias... ]`);
  const estructuraRaiz = `{\n${partes.join(',\n')}\n}`;

  let seccionMaterias = '';
  if (tieneMaterias) {
    const camposMateriaPartes: string[] = [
      `  "nombre": "Nombre de la materia",`,
      `  "semestre": 1,`,
    ];
    if (modulos.has('carrera')) {
      camposMateriaPartes.push(
        `  "creditos_da": 6,          // opcional`,
        `  "creditos_necesarios": 0,  // opcional`,
        `  "creditos_por_tipo": [{ "creditos": 40, "tipos": ["Básica", "Específica"] }],  // opcional: mínimo sumando las materias de esos tipo_formacion`,
        `  "previas": ["Nombre de prerequisito"],  // opcional`,
        `  "previas_una_de": [["Opción A", "Opción B"]],  // opcional: alcanza con una de cada grupo`,
        `  "previas_a_la_vez": ["Materia que se puede cursar al mismo tiempo"],  // opcional: no va en previas`,
        `  "tipo_formacion": "Básica",             // opcional`,
      );
    }
    if (modulos.has('horarios')) {
      camposMateriaPartes.push(
        `  "bloques": [`,
        `    { "fecha": "YYYY-MM-DD", "horaInicio": 480, "horaFin": 600, "tipo": "teorica", "salon": "Aula 3", "descripcion": "Repaso del tema 3" }`,
        `  ],`,
      );
    }
    if (modulos.has('evaluaciones')) {
      camposMateriaPartes.push(
        `  "evaluaciones": [`,
        `    { "id": "ev1", "tipo": "simple", "nombre": "Parcial 1", "pesoEnMateria": 50, "tipoNota": "numero", "nota": null, "notaMaxima": 12 }`,
        `  ],`,
      );
    }

    const reglasPartes: string[] = [];
    if (modulos.has('horarios')) {
      reglasPartes.push(
        `Reglas para "bloques":`,
        `- "fecha": formato ISO YYYY-MM-DD (ej: "2026-03-15")`,
        `- "horaInicio" / "horaFin": minutos desde las 00:00 (480 = 8:00, 600 = 10:00)`,
        `- "tipo": "teorica", "practica" u "otro" (los exámenes van en evaluaciones, no en bloques)`,
        `- "salon" (opcional): nombre del aula`,
        `- "descripcion" (opcional, máx. 150 caracteres): nota libre sobre esa clase (ej: tema a ver, qué llevar)`,
      );
    }
    if (modulos.has('evaluaciones')) {
      reglasPartes.push(
        `Reglas para "evaluaciones":`,
        `- "tipo": "simple" para una evaluación, "grupo" para agrupar varias.`,
        `- "pesoEnMateria": % que pesa en la nota final. La suma de todos los ítems de una materia debe ser 100.`,
        `- "tipoNota": "numero" o "porcentaje". Con "porcentaje", "notaMaxima" debe ser 100 y "nota" va de 0 a 100. "nota": null si no hay nota aún.`,
        `- Para grupos: incluí "subEvaluaciones" (sin "tipo" ni "pesoEnMateria"); por defecto el peso del grupo se reparte en partes iguales entre sus pruebas.`,
        `- "opcional": true (simple o grupo): la evaluación suma a la nota sin pasar de un tope y nunca la baja. "topeOpcional" (opcional): { "tipo": "estado", "estado": "reprobado" | "aprobado" | "exonerado" } o { "tipo": "porcentaje", "valor": 0-100 }.`,
        `- En grupos, "reparto": "equitativo" (por defecto) o "individual". Con "individual", cada prueba lleva "peso" (% de la materia) y la suma no debe superar el pesoEnMateria del grupo.`,
        `- Ejemplo de opcional: { "id": "ev2", "tipo": "simple", "nombre": "Trabajo extra", "pesoEnMateria": 10, "opcional": true, "topeOpcional": { "tipo": "porcentaje", "valor": 70 }, "tipoNota": "numero", "nota": null, "notaMaxima": 10 }`,
        `- "notaMaxima": puntaje máximo de esa evaluación (100 si el tipoNota es "porcentaje").`,
      );
    }

    seccionMaterias = `
════════════════════════════
SECCIÓN "materias" (array)
════════════════════════════

Cada elemento del array representa una materia:
{
${camposMateriaPartes.join('\n')}
}

${reglasPartes.join('\n')}

Campos opcionales por materia: creditos_da, creditos_necesarios, creditos_por_tipo, previas, previas_una_de, previas_a_la_vez, tipo_formacion${modulos.has('horarios') ? ', bloques' : ''}${modulos.has('evaluaciones') ? ', evaluaciones' : ''}.`;
  }

  let seccionConfig = '';
  if (modulos.has('config')) {
    seccionConfig = `
════════════════════════════
SECCIÓN "config" — CONFIGURACIÓN DE LA APP
════════════════════════════

Por cada campo que no puedas determinar con la información provista, preguntale al usuario de a uno por vez antes de generar el JSON.
Solo incluí los campos que puedas confirmar. Omití los que queden sin confirmar.

Campos disponibles (los más comunes):
- notaMaxima (número): nota máxima de la carrera. Ej: 12, 10, 100.
- umbralExoneracion (0–100): % mínimo para exonerar una materia.
- umbralAprobacion (0–100): % mínimo para estado "Aprobado" (si aplica).
- umbralPorExamen (0–100): % mínimo para tener derecho a rendir examen.
- umbralExamenExoneracion (0–100): % mínimo EN el examen para aprobar.
- usarEstadoAprobado (true/false): ¿existe el estado "Aprobado" separado de "Exonerado"?
- aprobadoHabilitaPrevias (true/false): ¿"Aprobado" desbloquea correlativas?
- oportunidadesExamenDefault (entero ≥ 1): oportunidades de examen por defecto.
- modoExamen ("automatico" o "manual"): cómo se activa el modo examen.
- periodosExamen (array de { "inicio", "fin" }): períodos de examen (si automatico). Formato 'DD-MM' si se repiten cada año (con examenRepetirCiclo: true) o 'YYYY-MM-DD'. La oportunidad se descuenta al terminar el período.
- tiposFormacion (array de strings): categorías de materias. Ej: ["Básica", "Específica"].
- horarioPrimerDia ("lunes" o "domingo"): primer día de la semana en el horario.
- horarioMostrarEvaluaciones (true/false): mostrar evaluaciones con fecha en el horario.
- horarioMostrarLineaHoraActual (true/false): mostrar una línea con la hora actual en el día de hoy del horario.
- labelTeorica / abrevTeorica, labelPractica / abrevPractica, labelParcial / abrevParcial, labelOtro / abrevOtro: etiquetas y abreviaturas de tipos de bloque (máx 3 chars).
- tarjetaMostrarNota (true/false), tarjetaNota ("numero" o "porcentaje"): nota en tarjeta.
- tarjetaPrevias ("todas", "faltantes" o "ninguna"): previas visibles en tarjeta.
- tarjetaCreditosBadge ("da", "necesita" o "ambos"): badge de créditos en tarjeta.
- barraProgresoEvaluaciones (true/false): barra de progreso de notas al editar una materia.
- mostrarCuantoNecesitas (true/false): tarjeta "Cuánto necesitás" al editar una materia.
- cuantoNecesitasVista ("escalera" o "proxima"): vista de esa tarjeta.
- horarioCuentaRegresiva (true/false): cuenta regresiva en las evaluaciones del horario.
- idioma ("es"): idioma de la app.
- mostrarNovedadesAlActualizar (true/false): abrir las novedades al actualizar la app.`;
  }

  const revisar = modulos.has('carrera') && modoCarrera === 'revisar'
    ? `Ya tengo un JSON con mi plan de carrera. Antes de empezar, pedime que lo pegue y que te diga qué cambios necesito. Partí de ese JSON: conservá las materias y los campos que no te pida cambiar, buscá semestres, previas o créditos que no cierren, y mostrame la lista de cambios para que la confirme antes de generar el archivo.

` : '';

  return `Sos un asistente de la app Cursus. Tu objetivo es generar UN SOLO archivo .json con ${descripcion}.

${revisar}Para lograrlo:
1. Analizá toda la información que te proporcione el usuario (documentos, programas, calendarios académicos, etc.).
2. Por cada dato que no puedas determinar con certeza, preguntale al usuario de a uno por vez, explicándole brevemente para qué sirve.
3. Solo incluí en el JSON los datos que puedas confirmar. Omití los que queden sin confirmar.
4. Al final, entregá el archivo .json para descargar — NO pegues el contenido en el chat.

FORMATO DEL JSON:
${estructuraRaiz}
${seccionMaterias}
${seccionConfig}
${seccionColores}`;
}

// ── Duplicate ID detection & ID generation ─────────────────────────────────

export function detectarDuplicados(materias: Materia[]): Map<string, Materia[]> {
  const grupos = new Map<string, Materia[]>();
  for (const m of materias) {
    const grupo = grupos.get(m.id) ?? [];
    grupos.set(m.id, [...grupo, m]);
  }
  return new Map([...grupos].filter(([, v]) => v.length > 1));
}

export function generarIdUnico(): string {
  return `mat_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
