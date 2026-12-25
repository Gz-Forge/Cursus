import { Config, EstadoMateria, TemaGuardado, TemaPersonalizado, TipoBloque } from '../types';
import { esIsoValida } from './calendario';
import { normalizarTipo } from './minimosTipo';
import { quitarUmbralesInvalidos } from './numerosNotas';

/**
 * Validación de un objeto Config que viene de afuera (archivo de exportación completa).
 *
 * ESQUEMA es un Record sobre TODAS las claves de Config: si se agrega un campo nuevo
 * a Config y no se agrega acá, TypeScript no compila. Así la importación no puede
 * volver a quedar desactualizada respecto de la configuración real.
 */

const INVALIDO = Symbol('invalido');
type Validador = (v: unknown) => unknown;

const CLAVES_PROHIBIDAS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_ITEMS = 2000;
const MAX_TEXTO = 2000;

const ESTADOS: EstadoMateria[] = ['aprobado', 'exonerado', 'cursando', 'por_cursar', 'reprobado', 'recursar'];
const TIPOS_BLOQUE: TipoBloque[] = ['teorica', 'practica', 'parcial', 'otro'];

const RE_ISO = /^\d{4}-\d{2}-\d{2}$/;
const RE_DDMM = /^\d{2}-\d{2}$/;

const esObjeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const bool: Validador = v => (typeof v === 'boolean' ? v : INVALIDO);

const num = (min: number, max: number): Validador => v =>
  typeof v === 'number' && isFinite(v) && v >= min && v <= max ? v : INVALIDO;

const entero = (min: number, max: number): Validador => v =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : INVALIDO;

const texto = (max = MAX_TEXTO): Validador => v =>
  typeof v === 'string' && v.length <= max ? v : INVALIDO;

/** Texto que no puede quedar vacío. */
const conTexto = (max: number): Validador => v =>
  typeof v === 'string' && v.trim() && v.length <= max ? v : INVALIDO;

const uno = (...opciones: string[]): Validador => v =>
  typeof v === 'string' && opciones.includes(v) ? v : INVALIDO;

/** Array: descarta los ítems inválidos en vez de rechazar todo el campo. */
const arr = (item: Validador, max = MAX_ITEMS): Validador => v => {
  if (!Array.isArray(v)) return INVALIDO;
  return v.slice(0, max).map(item).filter(x => x !== INVALIDO);
};

/** Objeto clave → valor: descarta las entradas inválidas. `claves` restringe las claves aceptadas. */
const mapa = (valor: Validador, claves?: readonly string[]): Validador => v => {
  if (!esObjeto(v)) return INVALIDO;
  const out: Record<string, unknown> = {};
  let n = 0;
  for (const k of Object.keys(v)) {
    if (CLAVES_PROHIBIDAS.has(k)) continue;
    if (claves && !claves.includes(k)) continue;
    if (++n > MAX_ITEMS) break;
    const r = valor(v[k]);
    if (r !== INVALIDO) out[k] = r;
  }
  return out;
};

/** Objeto con forma fija. Si falta o es inválido un campo obligatorio, se rechaza entero. */
const forma = (
  obligatorios: Record<string, Validador>,
  opcionales: Record<string, Validador> = {},
): Validador => v => {
  if (!esObjeto(v)) return INVALIDO;
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(obligatorios)) {
    const r = obligatorios[k](v[k]);
    if (r === INVALIDO) return INVALIDO;
    out[k] = r;
  }
  for (const k of Object.keys(opcionales)) {
    if (v[k] === undefined || v[k] === null) continue;
    const r = opcionales[k](v[k]);
    if (r !== INVALIDO) out[k] = r;
  }
  return out;
};

/** Un color que la app sabe pintar: #RGB, #RRGGBB (con o sin transparencia), rgb(), hsl() o transparent. */
const RE_COLOR = /^(#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})|(rgb|hsl)a?\([\d\s.,%/]+\)|transparent)$/i;
const color: Validador = v => (typeof v === 'string' && v.length <= 64 && RE_COLOR.test(v.trim()) ? v : INVALIDO);
const colorBloque = forma({ fondo: color, texto: color });

/** Una imagen de fondo solo sirve en otro dispositivo si es una URL web o viene embebida. */
export function esImagenPortable(valor: unknown): boolean {
  return typeof valor === 'string' && /^(https?:\/\/|data:image\/)/i.test(valor);
}

const fondoPantalla: Validador = v => {
  const r = forma({ tipo: uno('color', 'imagen'), valor: texto(5_000_000) }, { movible: bool })(v);
  if (r === INVALIDO) return INVALIDO;
  const f = r as { tipo: string; valor: string };
  if (f.tipo === 'imagen' && !esImagenPortable(f.valor)) return INVALIDO;
  return r;
};

const coloresScreen = mapa(color, [
  'tarjeta', 'texto', 'textoSecundario', 'acento',
  'acentoTexto', 'acentoFondo', 'acentoLineas', 'acentoGraficos', 'borde',
]);

const temaPersonalizado = forma(
  { fondo: color, tarjeta: color, texto: color, textoSecundario: color, acento: color, borde: color },
  {
    acentoTexto: color, acentoFondo: color, acentoLineas: color, acentoGraficos: color,
    coloresCarrera: coloresScreen, coloresHorario: coloresScreen,
    coloresMetricas: coloresScreen, coloresConfig: coloresScreen,
    fondoCarrera: fondoPantalla, fondoHorario: fondoPantalla,
    fondoMetricas: fondoPantalla, fondoConfig: fondoPantalla,
    colorLabelsTab: color,
    superficie: color,
    opacidadSuperficie: num(0, 100),
    coloresSemestres: forma(
      { modo: uno('paleta', 'unico', 'por_semestre') },
      { colorUnico: color, porSemestre: mapa(color) },
    ),
  },
);

/** Tema guardado (2.0.1): base es el id del prearmado de origen o null. */
const temaGuardado: Validador = v => {
  const r = forma(
    { id: texto(64), nombre: texto(24), modo: uno('oscuro', 'claro', 'personalizado') },
    { colores: temaPersonalizado },
  )(v);
  if (r === INVALIDO) return INVALIDO;
  const o = v as Record<string, unknown>;
  const base = o.base === null || o.base === undefined ? null : texto(64)(o.base);
  if (base === INVALIDO) return INVALIDO;
  const t = r as { id: string; nombre: string };
  if (!t.id || !t.nombre.trim()) return INVALIDO;
  return { ...(r as object), base };
};

/** Dos temas con el mismo id se elegían y se renombraban juntos: el segundo recibe otro. */
function temasSinRepetir(temas: TemaGuardado[]): TemaGuardado[] {
  const usados = new Set(temas.map(t => t.id));
  if (usados.size === temas.length) return temas;
  const vistos = new Set<string>();
  return temas.map(t => {
    let id = t.id;
    for (let n = 2; vistos.has(id) || (id !== t.id && usados.has(id)); n++) id = `${t.id.slice(0, 60)}-${n}`;
    vistos.add(id);
    return id === t.id ? t : { ...t, id };
  });
}

const fechaIso: Validador = v =>
  typeof v === 'string' && esIsoValida(v) ? v : INVALIDO;

/** 'DD-MM' de un día que existe. El 29-02 vale: el período se repite todos los años. */
const esDdmmValida = (v: string) => RE_DDMM.test(v) && esIsoValida(`2024-${v.slice(3, 5)}-${v.slice(0, 2)}`);

const fechaLimite: Validador = v =>
  typeof v === 'string' && (esDdmmValida(v) || fechaIso(v) !== INVALIDO) ? v : INVALIDO;

/** Período de examen: inicio y fin con el mismo formato y en orden. Uno anual puede cruzar fin de año (20-12 a 10-01). */
const periodoExamen: Validador = v => {
  const r = forma({ inicio: fechaLimite, fin: fechaLimite })(v);
  if (r === INVALIDO) return INVALIDO;
  const { inicio, fin } = r as { inicio: string; fin: string };
  if (RE_DDMM.test(inicio) !== RE_DDMM.test(fin)) return INVALIDO;
  if (inicio <= fin && RE_ISO.test(inicio)) return r;
  if (!RE_DDMM.test(inicio)) return INVALIDO;
  // Al revés puede ser que cruza fin de año; si así ocuparía casi todo el año, está mal escrito.
  const dia = (f: string) => Date.UTC(2024, Number(f.slice(3, 5)) - 1, Number(f.slice(0, 2))) / 86400000;
  return dia(inicio) <= dia(fin) || dia(fin) + 366 - dia(inicio) <= 183 ? r : INVALIDO;
};

export const fechaExamenValida = (f: unknown, ciclo: boolean): boolean =>
  typeof f === 'string' && (ciclo ? esDdmmValida(f) : fechaIso(f) !== INVALIDO);

export const periodoExamenValido = (p: unknown, ciclo: boolean): boolean =>
  esObjeto(p) && fechaExamenValida(p.inicio, ciclo) && fechaExamenValida(p.fin, ciclo) && periodoExamen(p) !== INVALIDO;

const tiposSinRepetir: Validador = v => {
  const r = arr(conTexto(100), 50)(v);
  if (r === INVALIDO) return INVALIDO;
  const vistos = new Set<string>();
  return (r as string[]).map(t => t.trim()).filter(t => !vistos.has(normalizarTipo(t)) && vistos.add(normalizarTipo(t)));
};

/** Logro del perfil: tipo válido, número entero ≥ 1 y fecha ISO. Los ítems inválidos se descartan. */
const logro: Validador = forma({
  tipo: uno('semestre', 'anio', 'carrera'),
  numero: entero(1, 9999),
  fecha: fechaIso,
});

const ESQUEMA: { [K in keyof Required<Config>]: Validador } = {
  tema: uno('oscuro', 'claro', 'personalizado'),
  temaPersonalizado,
  temasGuardados: v => { const r = arr(temaGuardado, 50)(v); return r === INVALIDO ? r : temasSinRepetir(r as TemaGuardado[]); },
  temaGuardadoActivoId: texto(64),
  notaMaxima: num(1, 1000),
  umbralExoneracion: num(0, 100),
  umbralAprobacion: num(0, 100),
  umbralPorExamen: num(0, 100),
  mostrarNotaComo: uno('numero', 'porcentaje'),
  umbralExamenExoneracion: num(0, 100),
  usarEstadoAprobado: bool,
  aprobadoHabilitaPrevias: bool,
  oportunidadesExamenDefault: entero(1, 99),
  tiposFormacion: tiposSinRepetir,
  abrevTeorica: texto(3),
  abrevPractica: texto(3),
  abrevParcial: texto(3),
  abrevOtro: texto(3),
  labelTeorica: conTexto(60),
  labelPractica: conTexto(60),
  labelParcial: conTexto(60),
  labelOtro: conTexto(60),
  mostrarNombreCompletoEnBloque: bool,
  modoExamen: uno('manual', 'automatico'),
  fechasLimiteExamen: arr(fechaLimite, 100), // deprecado: se convierte a periodosExamen
  periodosExamen: arr(periodoExamen, 100),
  fechasEjecutadas: arr(fechaIso),
  examenRevisadoHasta: fechaIso,
  examenRepetirCiclo: bool,
  tarjetaCreditosBadge: uno('da', 'necesita', 'ambos'),
  tarjetaBadgeOrden: uno('da_primero', 'necesita_primero'),
  tarjetaMostrarNota: bool,
  tarjetaNota: uno('numero', 'porcentaje'),
  tarjetaPrevias: uno('todas', 'faltantes', 'ninguna'),
  tarjetaPreviasFormato: uno('numero_nombre', 'nombre'),
  tarjetaAvisoPrevias: bool,
  tarjetaAvisoCreditos: bool,
  tarjetaAvisoCreditosExtendida: bool,
  tarjetaTipoFormacion: bool,
  tarjetaCreditosExtendida: uno('da', 'necesita', 'ambos'),
  tarjetaMostrarToggleCursando: bool,
  coloresHorario: mapa(mapa(colorBloque, TIPOS_BLOQUE)),
  horarioMostrarEvaluaciones: bool,
  horarioPrimerDia: uno('lunes', 'domingo'),
  horarioFiltroOcultos: arr(uno(...TIPOS_BLOQUE)),
  horarioFiltroOcultarEvaluaciones: bool,
  horarioMostrarLineaHoraActual: bool,
  horarioFontSize: num(6, 20),
  horariosPorPagina: num(1, 500),
  metricasOcultas: arr(texto(100)),
  metricasOrden: arr(texto(100)),
  notasObtenidasRedondeo: uno('abajo', 'arriba'),
  notasObtenidasModo: uno('exacta', 'rangos'),
  notasObtenidasEje: uno('con_datos', 'completo'),
  metricasLineasUmbral: bool,
  metricasProgresoEstilo: uno('lista', 'anillo'),
  selectorFechaVista: uno('semana', 'mes'),
  cuelloBotellaUmbral: num(1, 999),
  cuelloBotellaSoloSiguiente: bool,
  coloresEvaluacionesGrupales: colorBloque,
  coloresGruposEvaluacion: mapa(colorBloque),
  coloresEvaluacionesSimples: mapa(colorBloque),
  semestreExpandidoMap: mapa(bool),
  vistaMapa: uno('semestre', 'completo', 'cadena', 'camino'),
  carreraFiltroEstadosOcultos: arr(uno(...ESTADOS)),
  evaluacionesColapsadas: mapa(bool),
  creditosModalIncluirAprobado: bool,
  disponiblesModalIncluirAprobado: bool,
  disponiblesModalIncluirRecursar: bool,
  disponiblesModalIncluirPorCursar: bool,
  barraProgresoEvaluaciones: bool,
  mostrarCuantoNecesitas: bool,
  cuantoNecesitasVista: uno('escalera', 'proxima'),
  encabezadoSemestreEstilo: uno('materias', 'barra', 'iconos', 'anillo'),
  encabezadoSemestreCreditos: bool,
  encabezadoSemestreCreditosCuenta: uno('exonerados', 'exonerados_aprobados'),
  carreraCifrasEstilo: uno('simple', 'meta', 'anillo'),
  creditosModalAgruparTipo: bool,
  tarjetaDiseno: uno('clasica', 'dos_lineas'),
  metricasCreditosContar: uno('exonerados', 'exonerados_aprobados', 'ambos'),
  cuelloBotellaSemestresAdelante: entero(1, 999),
  cuelloBotellaMostrarCursando: bool,
  vistaMesPuntos: uno('todas', 'evaluaciones'),
  plazoExamenAnios: entero(0, 99),
  plazoExamenAplica: uno('reprobadas', 'aprobadas', 'ambas'),
  estadoColoresPersonalizados: mapa(color, ESTADOS),
  estadoIconosPersonalizados: mapa(texto(16), ESTADOS),
  estadoNombresPersonalizados: mapa(texto(40), ESTADOS),
  mostrarFelicitaciones: bool,
  frasesUsadas: arr(num(0, 100000)),
  mostrarFelicitacionesAnio: bool,
  frasesAnioUsadas: arr(num(0, 100000)),
  horarioCuentaRegresiva: bool,
  idioma: uno('es'),
  mostrarNovedadesAlActualizar: bool,
  logros: arr(logro, 500),
};

const esTexto = (v: unknown): v is string => typeof v === 'string';
const positivo = (v: unknown) => typeof v === 'number' && isFinite(v) && v > 0;
const noNegativo = (v: unknown) => typeof v === 'number' && isFinite(v) && v >= 0;
const todoTexto = (v: unknown) => esObjeto(v) && Object.values(v).every(esTexto);

/** Un tema con sus colores base; lo demás se quita si tiene otra forma. Null si no se puede pintar. */
function repararColores(v: unknown): Record<string, unknown> | null {
  if (!esObjeto(v) || !['fondo', 'tarjeta', 'texto', 'textoSecundario', 'acento', 'borde'].every(k => esTexto(v[k]))) return null;
  const bien = (k: string, x: unknown): boolean => {
    if (x === undefined) return true;
    if (k.startsWith('fondo') && k !== 'fondo') return esObjeto(x) && esTexto(x.valor);
    if (k === 'coloresSemestres') return esObjeto(x) && esTexto(x.modo) && (x.porSemestre === undefined || todoTexto(x.porSemestre));
    if (k.startsWith('colores')) return todoTexto(x);
    return k === 'opacidadSuperficie' ? noNegativo(x) : esTexto(x);
  };
  const entradas = Object.entries(v);
  const buenas = entradas.filter(([k, x]) => bien(k, x));
  return buenas.length === entradas.length ? v : Object.fromEntries(buenas);
}

function repararTemaGuardado(v: unknown): unknown {
  if (!esObjeto(v) || !esTexto(v.id) || !v.id || !esTexto(v.nombre)) return INVALIDO;
  if (v.colores === undefined) return v;
  const colores = repararColores(v.colores);
  if (!colores) return INVALIDO;
  return colores === v.colores ? v : { ...v, colores };
}

const si = (vale: (v: any) => boolean): Validador => v => (vale(v) ? v : INVALIDO);
const cadaItem = (item: Validador): Validador => v => {
  if (!Array.isArray(v)) return INVALIDO;
  const r = v.map(item);
  return r.every((x, i) => x === v[i]) ? v : r.filter(x => x !== INVALIDO);
};
const cadaValor = (valor: Validador): Validador => v => {
  if (!esObjeto(v)) return INVALIDO;
  const r = Object.entries(v).map(([k, x]) => [k, valor(x)] as const);
  return r.every(([k, x]) => x === v[k]) ? v : Object.fromEntries(r.filter(([, x]) => x !== INVALIDO));
};
const textos = cadaItem(si(esTexto));
const numeros = cadaItem(si(noNegativo));
const banderas = cadaValor(si(v => typeof v === 'boolean'));
const colores = cadaValor(si(todoTexto));

/**
 * Los campos donde lo guardado puede ser válido aunque el importador lo rechace (una imagen de este dispositivo,
 * un número fuera del rango de hoy): se mira solo la forma. Los demás son interruptores y opciones: vale el ESQUEMA.
 */
const FORMA: Partial<Record<keyof Config, Validador>> = {
  notaMaxima: si(positivo), umbralExoneracion: si(noNegativo), umbralAprobacion: si(noNegativo),
  umbralPorExamen: si(noNegativo), umbralExamenExoneracion: si(noNegativo), oportunidadesExamenDefault: si(positivo),
  horarioFontSize: si(positivo), horariosPorPagina: si(positivo), cuelloBotellaUmbral: si(positivo),
  cuelloBotellaSemestresAdelante: si(positivo), plazoExamenAnios: si(noNegativo),
  abrevTeorica: si(esTexto), abrevPractica: si(esTexto), abrevParcial: si(esTexto), abrevOtro: si(esTexto),
  labelTeorica: si(esTexto), labelPractica: si(esTexto), labelParcial: si(esTexto), labelOtro: si(esTexto),
  temaGuardadoActivoId: si(esTexto),
  temaPersonalizado: v => repararColores(v) ?? INVALIDO,
  temasGuardados: v => { const r = cadaItem(repararTemaGuardado)(v); return r === INVALIDO ? r : temasSinRepetir(r as TemaGuardado[]); },
  tiposFormacion: textos, metricasOcultas: textos, metricasOrden: textos, fechasLimiteExamen: textos, fechasEjecutadas: textos,
  horarioFiltroOcultos: textos, carreraFiltroEstadosOcultos: textos,
  periodosExamen: cadaItem(si(p => esObjeto(p) && esTexto(p.inicio) && esTexto(p.fin))),
  frasesUsadas: numeros, frasesAnioUsadas: numeros,
  logros: cadaItem(si(l => esObjeto(l) && esTexto(l.tipo) && noNegativo(l.numero) && esTexto(l.fecha))),
  semestreExpandidoMap: banderas, evaluacionesColapsadas: banderas,
  coloresHorario: cadaValor(cadaValor(si(todoTexto))),
  coloresEvaluacionesGrupales: si(todoTexto), coloresGruposEvaluacion: colores, coloresEvaluacionesSimples: colores,
  estadoColoresPersonalizados: cadaValor(si(esTexto)), estadoIconosPersonalizados: cadaValor(si(esTexto)),
  estadoNombresPersonalizados: cadaValor(si(esTexto)),
};

/**
 * Configuración guardada en el dispositivo: quita lo que tiene otra forma (la app no abría) y queda el valor de fábrica.
 * Si está bien devuelve el mismo objeto.
 */
export function repararConfig(config: unknown): Config {
  if (!esObjeto(config)) return {} as Config;
  const out: Record<string, unknown> = {};
  let igual = true;
  for (const [k, v] of Object.entries(config)) {
    const validar = v === undefined ? undefined : FORMA[k as keyof Config] ?? (ESQUEMA as Record<string, Validador | undefined>)[k];
    const r = validar ? validar(v) : v;
    if (r !== v) igual = false;
    if (r !== INVALIDO) out[k] = r;
  }
  return (igual ? config : out) as unknown as Config;
}

/** Ajustes que el archivo de configuración lleva tal cual, si se cambiaron. */
export const CAMPOS_EXTRA_CONFIG = [
  'estadoNombresPersonalizados', 'estadoColoresPersonalizados', 'estadoIconosPersonalizados',
  'horarioFontSize', 'horariosPorPagina', 'vistaMesPuntos',
  'notasObtenidasModo', 'notasObtenidasRedondeo', 'metricasOcultas', 'metricasOrden',
  'cuelloBotellaUmbral', 'cuelloBotellaSoloSiguiente',
  'mostrarFelicitaciones', 'mostrarFelicitacionesAnio',
] as const satisfies readonly (keyof Config)[];

/** El valor ya limpio de un campo de Config; undefined si no sirve. */
export function valorConfigValido(campo: keyof Config, v: unknown): unknown {
  const r = ESQUEMA[campo](v);
  return r === INVALIDO ? undefined : r;
}

export interface ConfigImportada {
  /** Solo los campos válidos presentes en el archivo. */
  config: Partial<Config>;
  /** Campos presentes en el archivo que se descartaron (valor inválido o campo desconocido). */
  ignorados: string[];
  /** true si el tema traía imágenes de fondo que no se pueden usar en este dispositivo. */
  imagenesDescartadas: boolean;
}

const FONDOS = ['fondoCarrera', 'fondoHorario', 'fondoMetricas', 'fondoConfig'] as const;

/** Valida una configuración exportada. Nunca lanza: lo inválido se informa en `ignorados`. */
export function sanitizarConfigImportada(raw: unknown): ConfigImportada {
  const config: Record<string, unknown> = {};
  const ignorados: string[] = [];
  let imagenesDescartadas = false;
  if (!esObjeto(raw)) return { config: {}, ignorados, imagenesDescartadas };

  for (const k of Object.keys(raw)) {
    if (k === 'cursus_config' || CLAVES_PROHIBIDAS.has(k)) continue;
    const v = raw[k];
    if (v === undefined || v === null) continue;
    const validar = (ESQUEMA as Record<string, Validador | undefined>)[k];
    if (!validar) { ignorados.push(k); continue; }
    const r = validar(v);
    if (r === INVALIDO) { ignorados.push(k); continue; }
    config[k] = r;
  }

  ignorados.push(...quitarUmbralesInvalidos(config as Partial<Config>, {}).quitados);

  const tpRaw = raw.temaPersonalizado;
  if (esObjeto(tpRaw)) {
    imagenesDescartadas = FONDOS.some(f => {
      const fondo = tpRaw[f];
      return esObjeto(fondo) && fondo.tipo === 'imagen' && !esImagenPortable(fondo.valor);
    });
  }

  // El tema activo tiene que ser uno de los que trae el archivo.
  const temas = config.temasGuardados as TemaGuardado[] | undefined;
  if (temas && !temas.some(t => t.id === config.temaGuardadoActivoId)) {
    if (config.temaGuardadoActivoId !== undefined) ignorados.push('temaGuardadoActivoId');
    config.temaGuardadoActivoId = temas.find(t => (t.modo === 'personalizado'
      ? config.tema === 'personalizado' && JSON.stringify(t.colores) === JSON.stringify(config.temaPersonalizado)
      : t.modo === config.tema))?.id;
  }

  // Las fechas de examen deben coincidir con el modo "repetir cada año" que queda vigente.
  // Si el archivo no lo dice, se deduce: las fechas sin año solo pueden repetirse.
  const fechas = [
    ...((config.periodosExamen ?? []) as { inicio: string; fin: string }[]).flatMap(p => [p.inicio, p.fin]),
    ...((config.fechasLimiteExamen ?? []) as string[]),
  ];
  if (config.examenRepetirCiclo === undefined && fechas.length > 0 && fechas.every(f => RE_DDMM.test(f))) {
    config.examenRepetirCiclo = true;
  }
  const ciclo = config.examenRepetirCiclo === true;
  const formatoOk = (f: string) => (ciclo ? RE_DDMM.test(f) : RE_ISO.test(f));
  if (fechas.some(f => !formatoOk(f))) {
    ignorados.push('periodosExamen');
    // Si no sirve ninguna, quedan los períodos que ya había en vez de una lista vacía.
    if (!fechas.some(formatoOk)) {
      delete config.fechasLimiteExamen;
      delete config.periodosExamen;
      delete config.examenRepetirCiclo;
    }
  }
  if (Array.isArray(config.fechasLimiteExamen)) {
    config.fechasLimiteExamen = (config.fechasLimiteExamen as string[]).filter(formatoOk);
  }
  if (Array.isArray(config.periodosExamen)) {
    config.periodosExamen = (config.periodosExamen as { inicio: string; fin: string }[])
      .filter(p => formatoOk(p.inicio) && formatoOk(p.fin));
  } else if (Array.isArray(config.fechasLimiteExamen)) {
    // Archivo de una versión anterior: cada fecha suelta pasa a ser un período de un día.
    config.periodosExamen = (config.fechasLimiteExamen as string[]).map(f => ({ inicio: f, fin: f }));
  }

  return { config: config as Partial<Config>, ignorados, imagenesDescartadas };
}

/**
 * Deja la configuración lista para salir del dispositivo: quita las imágenes de fondo
 * que son archivos locales (no se pueden abrir en otro equipo).
 */
export function configParaExportar(config: Config): Config {
  const limpiar = (tp: TemaPersonalizado): TemaPersonalizado => {
    const limpio = { ...tp };
    for (const f of FONDOS) {
      const fondo = limpio[f];
      if (fondo && fondo.tipo === 'imagen' && !esImagenPortable(fondo.valor)) delete limpio[f];
    }
    return limpio;
  };
  const tp = config.temaPersonalizado;
  const guardados = config.temasGuardados;
  if (!tp && !guardados) return config;
  return {
    ...config,
    ...(tp ? { temaPersonalizado: limpiar(tp) } : {}),
    ...(guardados ? { temasGuardados: guardados.map(t => (t.colores ? { ...t, colores: limpiar(t.colores) } : t)) } : {}),
  };
}

/**
 * Evita dejar `tema: 'personalizado'` sin un tema personalizado que lo respalde.
 * `temaAnterior` es el tema que tenía el perfil de destino.
 */
export function asegurarTemaCoherente(config: Config, temaAnterior: Config['tema'] = 'oscuro'): Config {
  if (config.tema !== 'personalizado' || config.temaPersonalizado) return config;
  return { ...config, tema: temaAnterior === 'personalizado' ? 'oscuro' : temaAnterior };
}
