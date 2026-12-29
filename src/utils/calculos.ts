import { Config, EstadoMateria, Evaluacion, GrupoEvaluacion, Materia, SubEvaluacion, TipoNota, TopeOpcional } from '../types';
import { plazoAplica, plazoVencido, sinExamen, fechaIsoLocal } from './plazoExamen';
import { cambiarPrevias, cumpleALaVez, previasCumplidas } from './previas';
import { creditosPorTipo, minimosCumplidos, normalizarTipo } from './minimosTipo';
import { sinRuido } from './decimal';
import { CONFIG_DEFAULT } from './configInicial';
import { fechaLocal } from './zonaHoraria';

export type UmbralesTope = Pick<Config, 'umbralPorExamen' | 'umbralAprobacion' | 'umbralExoneracion' | 'usarEstadoAprobado'>;

const UMBRALES_DEFAULT: UmbralesTope = CONFIG_DEFAULT;

/** Nota en % sin el error de la coma flotante: 33% + 33% + 34% daba 59,99999999999999 en vez de 60. */
export function redondearNota(pct: number): number {
  return Math.round(pct * 1000) / 1000;
}

/** Un grupo sin pruebas y sin peso todavía no significa nada: no puede dejar pendiente la nota. */
const grupoSinUso = (ev: Evaluacion) => ev.tipo === 'grupo' && ev.subEvaluaciones.length === 0 && !(ev.pesoEnMateria > 0);

export function calcularPorcentajeEvaluacion(ev: Evaluacion): number | null {
  if (ev.tipo === 'simple') {
    if (ev.nota === null) return null;
    return (ev.nota / ev.notaMaxima) * ev.pesoEnMateria;
  }

  // grupo
  const subs = ev.subEvaluaciones;
  if (subs.length === 0) return null;
  const porcentajes = subs.map(s => s.nota !== null ? s.nota / s.notaMaxima : null);
  if (porcentajes.some(p => p === null)) return null;
  if (ev.reparto === 'individual') {
    return subs.reduce((acc, s, i) => acc + (porcentajes[i] as number) * (s.peso ?? 0), 0);
  }
  const promedio = (porcentajes as number[]).reduce((a, b) => a + b, 0) / subs.length;
  return promedio * ev.pesoEnMateria;
}

/**
 * Nota máxima (en %) a la que puede llevar una evaluación opcional.
 * Sin tope: estado aprobado (o exonerado si la carrera no usa el estado aprobado).
 */
export function topeEnPorcentaje(tope: TopeOpcional | undefined, config: UmbralesTope): number {
  const aprobado = config.usarEstadoAprobado ? config.umbralAprobacion : config.umbralExoneracion;
  if (!tope) return aprobado;
  if (tope.tipo === 'porcentaje') return Math.max(0, Math.min(100, tope.valor));
  switch (tope.estado) {
    case 'reprobado': return config.umbralPorExamen;
    case 'exonerado': return config.umbralExoneracion;
    default: return aprobado;
  }
}

/** Aplica las opcionales sobre una base: cada una sube la nota sin pasar de su tope (de menor a mayor tope). */
function aplicarOpcionales(base: number, opcionales: Evaluacion[], config: UmbralesTope): number {
  const lista = opcionales
    .map(ev => ({ aporte: contribucionParcialEvaluacion(ev), tope: topeEnPorcentaje(ev.topeOpcional, config) }))
    .filter((o): o is { aporte: number; tope: number } => o.aporte !== null)
    .sort((a, b) => a.tope - b.tope);
  let nota = base;
  for (const o of lista) nota = Math.max(nota, Math.min(nota + o.aporte, o.tope));
  return nota;
}

/**
 * Nota total en %. Sin evaluaciones opcionales es la suma de todas (null si alguna no tiene nota).
 * Con opcionales: base de obligatorias (null si alguna no tiene nota) + opcionales con su tope.
 */
export function calcularNotaTotal(
  todas: Evaluacion[],
  config?: UmbralesTope,
): number | null {
  const evaluaciones = todas.filter(ev => !grupoSinUso(ev));
  if (evaluaciones.length === 0) return null;
  const umbrales = config ?? UMBRALES_DEFAULT;

  if (!evaluaciones.some(ev => ev.opcional)) {
    let total = 0;
    for (const ev of evaluaciones) {
      const p = calcularPorcentajeEvaluacion(ev);
      if (p === null) return null;
      total += p;
    }
    return total > 100 ? 100 : total; // en %
  }

  let base = 0;
  for (const ev of evaluaciones) {
    if (ev.opcional) continue;
    const p = calcularPorcentajeEvaluacion(ev);
    if (p === null) return null;
    base += p;
  }
  const opcionales = evaluaciones.filter(ev => ev.opcional);
  // Solo hay opcionales y ninguna tiene nota: todavía no hay nota (no un 0).
  if (opcionales.length === evaluaciones.length && opcionales.every(ev => contribucionParcialEvaluacion(ev) === null)) return null;
  return Math.min(100, aplicarOpcionales(base, opcionales, umbrales));
}

/** Peso (% de la materia) de una prueba de un grupo: equitativo = peso / n; individual = el de la prueba. */
export function pesoSubEvaluacion(grupo: GrupoEvaluacion, sub?: SubEvaluacion): number {
  if (grupo.reparto === 'individual') return sub?.peso ?? 0;
  return grupo.subEvaluaciones.length === 0 ? 0 : grupo.pesoEnMateria / grupo.subEvaluaciones.length;
}

/**
 * Pesos al pasar un grupo a reparto individual: cada prueba conserva el suyo y las que no tienen se reparten
 * lo que queda. Si los guardados ya no entran en el grupo, se vuelve a repartir parejo.
 */
export function pesosIndividuales(grupo: GrupoEvaluacion): SubEvaluacion[] {
  const { subEvaluaciones: subs, pesoEnMateria: total } = grupo;
  const puesto = subs.reduce((a, s) => a + (s.peso ?? 0), 0);
  const deCero = puesto > total + 0.01;
  const sinPeso = deCero ? subs.length : subs.filter(s => s.peso === undefined).length;
  const parte = Math.floor(((deCero ? total : Math.max(0, total - puesto)) / Math.max(1, sinPeso)) * 10000 + 1e-6) / 10000;
  return subs.map(s => (deCero || s.peso === undefined ? { ...s, peso: parte } : s));
}

/** Reparto individual: cuánto del peso del grupo ya está asignado a pruebas. */
export function asignadoGrupo(grupo: GrupoEvaluacion): { asignado: number; total: number; excede: boolean } {
  const total = grupo.pesoEnMateria;
  if (grupo.reparto !== 'individual') return { asignado: total, total, excede: false };
  const asignado = grupo.subEvaluaciones.reduce((a, s) => a + (s.peso ?? 0), 0);
  return { asignado, total, excede: asignado > total + 0.01 };
}

/** Aviso sobre la suma de pesos de las evaluaciones obligatorias; null si suman 100 o no hay evaluaciones. */
export function avisoPeso(evaluaciones: Evaluacion[]): string | null {
  if (evaluaciones.length === 0) return null;
  const obligatorias = evaluaciones.filter(ev => !ev.opcional);
  if (obligatorias.length === 0) return 'Las opcionales no cuentan para el 100%: falta cargar las obligatorias';
  const suma = obligatorias.reduce((a, ev) => a + ev.pesoEnMateria, 0);
  const dif = 100 - suma;
  // Lo que se muestra va con un decimal: 3 × 33,33 no es "Faltan 0%".
  if (Math.abs(dif) < 0.05) return null;
  const n = String(Math.round(Math.abs(dif) * 10) / 10).replace('.', ',');
  return dif > 0 ? `Faltan ${n}% para llegar al 100%` : `Sobran ${n}%`;
}

export function contribucionSubEvaluacion(grupo: GrupoEvaluacion, sub: SubEvaluacion): number | null {
  if (sub.nota === null) return null;
  return (sub.nota / sub.notaMaxima) * pesoSubEvaluacion(grupo, sub);
}

export function contribucionParcialEvaluacion(ev: Evaluacion): number | null {
  if (ev.tipo === 'simple') return calcularPorcentajeEvaluacion(ev);
  const aportes = ev.subEvaluaciones
    .map(sub => contribucionSubEvaluacion(ev, sub))
    .filter((v): v is number => v !== null);
  if (aportes.length === 0) return null;
  return aportes.reduce((a, b) => a + b, 0);
}

export interface AporteOpcionales {
  /** Suma parcial de las obligatorias con nota. */
  base: number;
  /** Nota con las opcionales aplicadas (tope incluido), máx. 100. */
  conOpcionales: number;
  /** Mayor tope entre las opcionales (para marcarlo en la barra); null si no hay opcionales. */
  topeMax: number | null;
}

export function aporteOpcionales(evaluaciones: Evaluacion[], config?: UmbralesTope): AporteOpcionales {
  const umbrales = config ?? UMBRALES_DEFAULT;
  const base = evaluaciones
    .filter(ev => !ev.opcional)
    .reduce((acc, ev) => acc + (contribucionParcialEvaluacion(ev) ?? 0), 0);
  const opcionales = evaluaciones.filter(ev => ev.opcional);
  if (opcionales.length === 0) return { base, conOpcionales: base, topeMax: null };
  const topeMax = Math.max(...opcionales.map(ev => topeEnPorcentaje(ev.topeOpcional, umbrales)));
  return { base, conOpcionales: Math.min(100, aplicarOpcionales(base, opcionales, umbrales)), topeMax };
}

export function puntosObtenidos(evaluaciones: Evaluacion[], config?: UmbralesTope): number {
  if (!evaluaciones.some(ev => ev.opcional)) {
    return evaluaciones.reduce((acc, ev) => acc + (contribucionParcialEvaluacion(ev) ?? 0), 0);
  }
  return aporteOpcionales(evaluaciones, config).conOpcionales;
}

export interface TramoBarra {
  estado: EstadoMateria;
  desde: number;
  hasta: number;
}

export function calcularTramosBarra(
  materia: Pick<Materia, 'esNotaExamen' | 'oportunidadesExamen' | 'fechaInicioPlazo'>,
  config: Config,
): TramoBarra[] {
  const exo = materia.esNotaExamen ? config.umbralExamenExoneracion : config.umbralExoneracion;
  let tramos: TramoBarra[];
  if (materia.esNotaExamen) {
    tramos = [
      { estado: 'reprobado', desde: 0, hasta: exo },
      { estado: 'exonerado', desde: exo, hasta: 100 },
    ];
  } else if (config.usarEstadoAprobado) {
    tramos = [
      { estado: 'recursar', desde: 0, hasta: config.umbralPorExamen },
      { estado: 'reprobado', desde: config.umbralPorExamen, hasta: config.umbralAprobacion },
      { estado: 'aprobado', desde: config.umbralAprobacion, hasta: exo },
      { estado: 'exonerado', desde: exo, hasta: 100 },
    ];
  } else {
    tramos = [
      { estado: 'recursar', desde: 0, hasta: config.umbralPorExamen },
      { estado: 'reprobado', desde: config.umbralPorExamen, hasta: exo },
      { estado: 'exonerado', desde: exo, hasta: 100 },
    ];
  }
  // Los tramos en los que ya no puede dar examen son de recursar, todos seguidos.
  return tramos.filter(t => t.hasta > t.desde).reduce<TramoBarra[]>((r, t) => {
    const estado = sinExamen(t.estado, materia, config) ? 'recursar' : t.estado;
    const previo = r[r.length - 1];
    return previo?.estado === estado ? [...r.slice(0, -1), { ...previo, hasta: t.hasta }] : [...r, { ...t, estado }];
  }, []);
}

/** Quita solo la cola de la coma flotante. */
const sinCola = (n: number) => Math.round(n * 1e9) / 1e9;

export function convertirNotaDeTipo(
  nota: number | null,
  notaMaxima: number,
  nuevoTipo: TipoNota,
  maximoNumero = 10,
): { nota: number | null; notaMaxima: number } {
  if (nuevoTipo === 'porcentaje') {
    return { nota: nota !== null ? sinCola((nota / notaMaxima) * 100) : null, notaMaxima: 100 };
  }
  return { nota: nota !== null ? sinCola((nota / 100) * maximoNumero) : null, notaMaxima: maximoNumero };
}

export function derivarEstado(
  nota: number | null,
  config: Config,
  esExamen?: boolean,
): EstadoMateria | null {
  if (nota === null) return null;
  const notaPorcentaje = redondearNota(nota);
  if (esExamen) {
    if (notaPorcentaje >= config.umbralExamenExoneracion) return 'exonerado';
    return 'reprobado'; // calcularEstadoFinal aplica recursar si oportunidades === 0
  }
  if (notaPorcentaje >= config.umbralExoneracion) return 'exonerado';
  if (config.usarEstadoAprobado && notaPorcentaje >= config.umbralAprobacion) return 'aprobado';
  if (notaPorcentaje >= config.umbralPorExamen) return 'reprobado';
  return 'recursar';
}

export function obtenerNotaFinal(materia: Materia, config?: UmbralesTope): number | null {
  if (materia.usarNotaManual) return materia.notaManual;
  return calcularNotaTotal(materia.evaluaciones, config);
}

/** Estado de la materia sin considerar el plazo para dar examen (solo oportunidades). */
export function estadoSinPlazo(materia: Materia, config: Config): EstadoMateria {
  if (materia.cursando) return 'cursando';
  const nota = obtenerNotaFinal(materia, config);
  if (nota === null) return 'por_cursar';
  const estado = derivarEstado(nota, config, materia.esNotaExamen);
  if (estado === null) return 'por_cursar';
  if (materia.oportunidadesExamen === 0 && (estado === 'aprobado' || estado === 'reprobado')) {
    return 'recursar';
  }
  return estado;
}

/**
 * Estado final. Si se queda sin oportunidades de examen, o (2.1.0) vence el plazo para dar examen
 * y aplica a su estado, pasa a 'recursar'. Sin plazo configurado el resultado es el de siempre.
 * `hoy` es opcional (default: ahora).
 */
export function calcularEstadoFinal(materia: Materia, config: Config, hoy?: Date): EstadoMateria {
  const estado = estadoSinPlazo(materia, config);
  if (
    (estado === 'aprobado' || estado === 'reprobado') &&
    plazoAplica(estado, config) &&
    plazoVencido(materia, config, hoy)
  ) {
    return 'recursar';
  }
  return estado;
}

/**
 * 2.1.0: completa o borra Materia.fechaInicioPlazo según el estado (sin plazo) de la materia.
 * - Estado al que aplica el plazo y sin fecha: pone hoy (solo si el plazo está activo).
 * - Estado al que no aplica (o plazo no aplica a él): borra la fecha.
 * - Si ya tiene fecha y sigue aplicando, se respeta (puede haberla editado el usuario).
 * Devuelve la misma referencia si no hay cambios.
 */
export function ajustarFechaPlazo(materia: Materia, config: Config, hoy: Date = fechaLocal()): Materia {
  const estado = estadoSinPlazo(materia, config);
  if (plazoAplica(estado, config)) {
    if (materia.fechaInicioPlazo) return materia;
    return { ...materia, fechaInicioPlazo: fechaIsoLocal(hoy) };
  }
  if (materia.fechaInicioPlazo === undefined) return materia;
  // Mientras siga en aprobado/reprobado se conserva la fecha, aunque hoy el plazo no le aplique:
  // si no, cambiar el ajuste y volver reiniciaba el plazo.
  if (estado === 'aprobado' || estado === 'reprobado') return materia;
  const { fechaInicioPlazo: _f, ...resto } = materia;
  return resto as Materia;
}

/** ajustarFechaPlazo sobre toda la lista; conserva la referencia del array si nada cambió. */
export function ajustarFechasPlazo(materias: Materia[], config: Config, hoy: Date = fechaLocal()): Materia[] {
  let cambio = false;
  const nuevas = materias.map(m => {
    const n = ajustarFechaPlazo(m, config, hoy);
    if (n !== m) cambio = true;
    return n;
  });
  return cambio ? nuevas : materias;
}

/**
 * Si una materia cuenta en "Créditos obtenidos": las exoneradas y, si se activó en Carrera > Créditos, las aprobadas.
 * Es la única regla para mostrar el avance: Carrera, Métricas y la lista de perfiles dan el mismo número.
 */
export function cuentaComoObtenida(estado: EstadoMateria, config: Config): boolean {
  return estado === 'exonerado' || (estado === 'aprobado' && !!config.usarEstadoAprobado && !!config.creditosModalIncluirAprobado);
}

/** Créditos obtenidos de esas materias, para mostrar. */
export function creditosDeAvance(materias: Materia[], config: Config): number {
  return sinRuido(materias.reduce((acc, m) => (cuentaComoObtenida(calcularEstadoFinal(m, config), config) ? acc + m.creditosQueDA : acc), 0));
}

/** Créditos que sirven para cumplir requisitos: exoneradas y aprobadas, sin importar qué se eligió mostrar. */
export function creditosAcumulados(materias: Materia[], config: Config): number {
  return materias.reduce((acc, m) => {
    const estado = calcularEstadoFinal(m, config);
    if (estado === 'aprobado' || estado === 'exonerado') {
      return sinRuido(acc + m.creditosQueDA);
    }
    return acc;
  }, 0);
}

/** Números de las materias que ya cuentan como previa cumplida. */
export function numerosCumplidos(materias: Materia[], config: Config): Set<number> {
  return new Set(
    materias
      .filter(m => {
        const estado = calcularEstadoFinal(m, config);
        return estado === 'exonerado' ||
          (config.aprobadoHabilitaPrevias && estado === 'aprobado');
      })
      .map(m => m.numero)
  );
}

/** Números de las materias que alcanzan para una previa que se puede cursar a la vez. */
export function numerosCursados(materias: Materia[], config: Config): Set<number> {
  return new Set(materias.filter(m => cumpleALaVez(calcularEstadoFinal(m, config))).map(m => m.numero));
}

export function materiasDisponibles(materias: Materia[], config: Config): number[] {
  const creditos = creditosAcumulados(materias, config);
  const aprobadas = numerosCumplidos(materias, config);
  const cursadas = numerosCursados(materias, config);
  const porTipo = creditosPorTipo(materias, m => calcularEstadoFinal(m, config));

  return materias
    .filter(m => {
      const previasOk = previasCumplidas(m, p => aprobadas.has(p), p => cursadas.has(p));
      const creditosOk = creditos >= m.creditosNecesarios && minimosCumplidos(m.creditosPorTipo, porTipo);
      const estado = calcularEstadoFinal(m, config);
      const noTerminada = estado !== 'aprobado' && estado !== 'exonerado' && estado !== 'cursando';
      return previasOk && creditosOk && noTerminada;
    })
    .map(m => m.numero);
}

/** `colorBase` de una materia que pasa a tener `numero`; no hace falta guardarlo si es el mismo. */
const colorFijo = (m: Materia, numero: number, previa: Materia | undefined): Pick<Materia, 'colorBase'> => {
  const base = previa?.colorBase ?? m.colorBase ?? previa?.numero;
  return { colorBase: base === numero ? undefined : base };
};

export function renumerarMaterias(materias: Materia[], guardada: Materia): Materia[] {
  const actual = materias.find(m => m.id === guardada.id);
  const esNueva = !actual;
  // El número lo decide la lista: un formulario abierto puede traer uno viejo, que ya es de otra materia.
  const materiaGuardada = actual && actual.numero !== guardada.numero ? { ...guardada, numero: actual.numero } : guardada;

  const lista = esNueva
    ? [...materias, materiaGuardada]
    : materias.map(m => m.id === materiaGuardada.id ? materiaGuardada : m);

  const sorted = [...lista].sort((a, b) => {
    if (a.semestre !== b.semestre) return a.semestre - b.semestre;
    const numA = (a.id === materiaGuardada.id && esNueva) ? Infinity : a.numero;
    const numB = (b.id === materiaGuardada.id && esNueva) ? Infinity : b.numero;
    return numA - numB;
  });

  // Mapa: numero viejo → numero nuevo (solo materias existentes)
  const mapaNumeros = new Map<number, number>();
  sorted.forEach((m, i) => {
    if (!(m.id === materiaGuardada.id && esNueva)) {
      mapaNumeros.set(m.numero, i + 1);
    }
  });

  const remapped = sorted.map((m, i) => ({
    ...m,
    numero: i + 1,
    // El color por defecto salía del número: se queda con el que ya tenía.
    ...colorFijo(m, i + 1, m.id === materiaGuardada.id ? actual : m),
    // Un número que no es de nadie se quita: si no, la próxima materia que lo reciba pasaría a ser previa.
    ...cambiarPrevias(m, n => mapaNumeros.get(n)),
  }));

  return conEsPreviaDe(remapped);
}

/**
 * Pasa a un formulario abierto el número y las previas que quedaron después de guardar: al renumerar,
 * los que tenía pueden corresponder a otras materias. Misma referencia si no hay cambios.
 */
export function conNumerosDe(form: Materia, guardada: Materia): Materia {
  const campos = (m: Materia) => ({
    numero: m.numero,
    colorBase: m.colorBase,
    previasNecesarias: m.previasNecesarias,
    previasOpciones: m.previasOpciones,
    previasSimultaneas: m.previasSimultaneas,
    esPreviaDe: m.esPreviaDe,
  });
  const nuevos = campos(guardada);
  return JSON.stringify(campos(form)) === JSON.stringify(nuevos) ? form : { ...form, ...nuevos };
}

// ── 1.9.0: resúmenes por semestre, créditos y cuellos de botella ─────────────

export interface ResumenSemestre {
  conteo: Record<EstadoMateria, number>;
  total: number;
  completadas: number;   // exoneradas, + aprobadas si config.usarEstadoAprobado
  pct: number;           // 0-100 redondeado; 0 si no hay materias
  creditos: number;      // créditos obtenidos según config.encabezadoSemestreCreditosCuenta
  creditosTotal: number; // suma de creditosQueDA del semestre
}

/** Resumen de un semestre. `materias` son las del semestre ya filtradas. */
export function resumenSemestre(materias: Materia[], config: Config): ResumenSemestre {
  const conteo: Record<EstadoMateria, number> = {
    aprobado: 0, exonerado: 0, cursando: 0, por_cursar: 0, reprobado: 0, recursar: 0,
  };
  let creditosExo = 0;
  let creditosApr = 0;
  let creditosTotal = 0;
  for (const m of materias) {
    const e = calcularEstadoFinal(m, config);
    conteo[e]++;
    creditosTotal += m.creditosQueDA;
    if (e === 'exonerado') creditosExo += m.creditosQueDA;
    else if (e === 'aprobado') creditosApr += m.creditosQueDA;
  }
  const total = materias.length;
  const contarAprobado = !!config.usarEstadoAprobado;
  const completadas = conteo.exonerado + (contarAprobado ? conteo.aprobado : 0);
  const pct = porcentajeAvance(completadas, total);
  const cuenta = config.encabezadoSemestreCreditosCuenta ?? 'exonerados';
  const creditos = cuenta === 'exonerados_aprobados' && contarAprobado
    ? creditosExo + creditosApr
    : creditosExo;
  return { conteo, total, completadas, pct, creditos: sinRuido(creditos), creditosTotal: sinRuido(creditosTotal) };
}

/** % de avance para mostrar. Redondea, pero solo dice 100% si no falta nada. */
export function porcentajeAvance(parte: number, total: number): number {
  if (!(total > 0)) return 0;
  const pct = Math.round((parte / total) * 100);
  return pct >= 100 && sinRuido(parte) < sinRuido(total) ? 99 : pct;
}

export interface CreditosContados { exonerados: number; aprobados: number; total: number }

/** Créditos obtenidos de un conjunto de materias. aprobados = 0 si !config.usarEstadoAprobado. */
export function creditosObtenidos(materias: Materia[], config: Config): CreditosContados {
  let exonerados = 0;
  let aprobados = 0;
  let total = 0;
  for (const m of materias) {
    total += m.creditosQueDA;
    const e = calcularEstadoFinal(m, config);
    if (e === 'exonerado') exonerados += m.creditosQueDA;
    else if (e === 'aprobado' && config.usarEstadoAprobado) aprobados += m.creditosQueDA;
  }
  return { exonerados: sinRuido(exonerados), aprobados: sinRuido(aprobados), total: sinRuido(total) };
}

export interface GrupoTipo { tipo: string | null; materias: Materia[]; creditos: number }

/** Agrupa por tipoFormacion conservando el orden de entrada dentro de cada grupo. Grupos ordenados por créditos desc y luego nombre; el grupo sin tipo (null, '' o solo espacios) va al final. */
export function agruparPorTipo(materias: Materia[]): GrupoTipo[] {
  const mapa = new Map<string | null, GrupoTipo>();
  for (const m of materias) {
    const t = m.tipoFormacion?.trim();
    // "Matemática" y "matematica" son el mismo tipo; se muestra como está escrito la primera vez.
    const clave = t ? normalizarTipo(t) : null;
    let g = mapa.get(clave);
    if (!g) {
      g = { tipo: t || null, materias: [], creditos: 0 };
      mapa.set(clave, g);
    }
    g.materias.push(m);
    g.creditos = sinRuido(g.creditos + m.creditosQueDA);
  }
  const grupos = Array.from(mapa.values());
  const conTipo = grupos
    .filter(g => g.tipo !== null)
    .sort((a, b) => b.creditos - a.creditos || (a.tipo as string).localeCompare(b.tipo as string, 'es'));
  const sinTipo = grupos.filter(g => g.tipo === null);
  return [...conTipo, ...sinTipo];
}

/**
 * Semestre actual: el más alto con materias cursando; si no cursa ninguna, el menor semestre con
 * alguna materia no terminada (ni aprobada ni exonerada). null si todo está terminado.
 */
export function semestreActual(materias: Materia[], config: Config): number | null {
  let actual: number | null = null;
  let cursando: number | null = null;
  for (const m of materias) {
    const e = calcularEstadoFinal(m, config);
    if (e === 'cursando' && (cursando === null || m.semestre > cursando)) cursando = m.semestre;
    if (e !== 'aprobado' && e !== 'exonerado' && (actual === null || m.semestre < actual)) actual = m.semestre;
  }
  // Si está cursando materias, el actual es el semestre más alto que cursa
  // (una materia vieja pendiente no debe hacer que "el siguiente" quede atrás).
  return cursando ?? actual;
}

/** Cuántos semestres mira el cuello de botella: de 1 a 6, como el selector. */
export const semestresAMirar = (config: Config): number =>
  Math.min(6, Math.max(1, Math.floor(config.cuelloBotellaSemestresAdelante ?? 1)));

/**
 * Los N semestres siguientes al actual (N = config.cuelloBotellaSemestresAdelante, default 1):
 * semestres existentes (con materias) con número en (actual, actual + N]. El actual no se incluye.
 * Lista vacía si no hay siguiente.
 */
export function semestresPorDelante(materias: Materia[], config: Config): number[] {
  const n = semestresAMirar(config);
  const actual = semestreActual(materias, config);
  if (actual === null) return [];
  const existentes = new Set<number>();
  for (const m of materias) existentes.add(m.semestre);
  return Array.from(existentes).filter(s => s > actual && s <= actual + n).sort((a, b) => a - b);
}

/**
 * Números de las materias que esperan a cada una: como previa común o en un "una u otra" que todavía
 * no se cumplió con ninguna de sus opciones. Las que ya se salvaron no esperan nada.
 */
export function dependientes(materias: Materia[], config: Config): Map<number, number[]> {
  const cumplidas = numerosCumplidos(materias, config);
  const salvadas = new Set(materias.filter(m => ['aprobado', 'exonerado'].includes(calcularEstadoFinal(m, config))).map(m => m.numero));
  const mapa = new Map(materias.map(m => [m.numero, new Set(m.esPreviaDe.filter(n => !salvadas.has(n)))]));
  for (const m of materias) {
    if (salvadas.has(m.numero)) continue;
    for (const grupo of m.previasOpciones ?? []) {
      if (grupo.some(n => cumplidas.has(n))) continue;
      grupo.forEach(n => mapa.get(n)?.add(m.numero));
    }
  }
  return new Map([...mapa].map(([n, s]) => [n, [...s]]));
}

/** Materias no terminadas que traban a otras (cuellos de botella), de mayor a menor cantidad de dependientes. */
export function cuellosDeBotella(materias: Materia[], config: Config): Materia[] {
  const umbral = config.cuelloBotellaUmbral ?? 3;
  const soloSiguiente = config.cuelloBotellaSoloSiguiente ?? false;
  const mostrarCursando = config.cuelloBotellaMostrarCursando ?? true;
  const sems = semestresPorDelante(materias, config);
  const semSet = new Set(sems);
  const numerosAdelante = new Set(
    materias.filter(m => semSet.has(m.semestre)).map(m => m.numero)
  );
  const espera = dependientes(materias, config);
  const deps = (m: Materia) => espera.get(m.numero) ?? [];
  return materias
    .filter(m => {
      const e = calcularEstadoFinal(m, config);
      if (e === 'aprobado' || e === 'exonerado') return false;
      // Con soloSiguiente activo, las cursando con dependientes aparecen siempre (salvo mostrarCursando = false)
      if (soloSiguiente && mostrarCursando && e === 'cursando' && deps(m).length > 0) return true;
      if (deps(m).length < umbral) return false;
      if (soloSiguiente) {
        return deps(m).some(num => numerosAdelante.has(num));
      }
      return true;
    })
    .sort((a, b) => deps(b).length - deps(a).length);
}

/** Materias que dependen de `m` (ver `dependientes`), ordenadas por semestre y número. */
export function materiasQueTraba(m: Materia, materias: Materia[], config?: Config): Materia[] {
  const nums = new Set(config ? dependientes(materias, config).get(m.numero) : m.esPreviaDe);
  return materias
    .filter(x => nums.has(x.numero))
    .sort((a, b) => a.semestre - b.semestre || a.numero - b.numero);
}

/** Las mismas materias con `esPreviaDe` rehecho a partir de las previas que pide cada una. */
export function conEsPreviaDe(materias: Materia[]): Materia[] {
  const lista = materias.map(m => ({ ...m, esPreviaDe: [] as number[] }));
  lista.forEach(m => {
    m.previasNecesarias.forEach(numPrev => {
      const prev = lista.find(x => x.numero === numPrev);
      if (prev && !prev.esPreviaDe.includes(m.numero)) prev.esPreviaDe.push(m.numero);
    });
  });
  return lista;
}
