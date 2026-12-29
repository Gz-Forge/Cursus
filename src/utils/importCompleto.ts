import { BloqueHorario, Config, Materia } from '../types';
import { generarIdUnico, jsonAMaterias, normalizarTipo, normalizarEvaluacionesImportadas, sanitizarHistorialOportunidades, sanitizarCamposMateriaV21 } from './importExport';
import type { MateriaJson } from './importExport';
import { sinPreviasInexistentes } from './previas';
import { limpiarMinimos } from './minimosTipo';
import { aNumero, listaDeNumeros, repararMaterias } from './repararMaterias';
import { leerBloque } from './bloques';
import { enUnRenglon } from './texto';
import { MAX_SEMESTRE } from './decimal';
import { quitarUmbralesInvalidos } from './numerosNotas';
import { sanitizarConfigImportada, asegurarTemaCoherente } from './configImport';
import { contar } from './cantidad';
import { esObjeto } from './validar';

/** Un perfil leído de un archivo de exportación completa, listo para elegir dónde importarlo. */
export interface PerfilImportable {
  nombre: string;
  materias: Materia[];
  /** Campos de configuración válidos que trae el archivo para este perfil. Ausente = el archivo no trae configuración. */
  config?: Partial<Config>;
  /** Campos de configuración del archivo que se descartaron. */
  configIgnorados: string[];
  /** El tema traía imágenes de fondo que son archivos del otro dispositivo. */
  imagenesDescartadas: boolean;
  /** Al importar se eligió no traer las imágenes que se cargan de internet. */
  imagenesWebDescartadas?: boolean;
}

/** Última versión del formato de exportación completa que esta app sabe leer. */
export const VERSION_EXPORTACION_ACTUAL = 2;

/**
 * Número de versión de un archivo de exportación completa (tiene `version` numérico y lista de perfiles),
 * o null si el archivo no tiene esa forma.
 */
export function versionExportacion(datos: unknown): number | null {
  if (!esObjeto(datos) || !Array.isArray(datos.perfiles)) return null;
  const v = datos.version;
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 ? v : null;
}

/** Exportación completa en una versión que esta app entiende (1 o 2). */
export function esExportacionCompleta(datos: unknown): boolean {
  const v = versionExportacion(datos);
  return v !== null && v <= VERSION_EXPORTACION_ACTUAL;
}

function limpiarBloques(bloques: unknown): Materia['bloques'] {
  if (!Array.isArray(bloques)) return [];
  return bloques.map(b => leerBloque(b, generarIdUnico())).filter((b): b is BloqueHorario => b !== null);
}

const entre = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

/** Los números de una materia importada, dentro de los límites que tiene la pantalla. */
function limitarNumeros(m: Materia): Materia {
  return {
    ...m,
    semestre: entre(Math.round(m.semestre), 1, MAX_SEMESTRE),
    creditosQueDA: Math.max(0, m.creditosQueDA),
    creditosNecesarios: Math.max(0, m.creditosNecesarios),
    oportunidadesExamen: entre(Math.round(m.oportunidadesExamen), 0, 99),
    notaManual: m.notaManual === null ? null : entre(m.notaManual, 0, 100),
  };
}

/** Dos materias con el mismo número comparten previas: la primera lo conserva y las demás reciben uno libre. */
function sinNumerosRepetidos(materias: Materia[]): Materia[] {
  let libre = materias.reduce((max, m) => Math.max(max, m.numero), 0);
  const usados = new Set<number>();
  return materias.map(m => {
    const numero = Number.isInteger(m.numero) && m.numero > 0 && !usados.has(m.numero) ? m.numero : Math.floor(++libre);
    usados.add(numero);
    return numero === m.numero ? m : { ...m, numero };
  });
}

/** Previas de un archivo. Un grupo "una u otra" con una sola opción es una previa común. */
function limpiarPrevias(comunes: unknown, opciones: unknown): Pick<Materia, 'previasNecesarias' | 'previasOpciones'> {
  const grupos = Array.isArray(opciones) ? opciones.map(listaDeNumeros) : [];
  const deAUna = grupos.filter(g => g.length === 1).flat();
  const varias = grupos.filter(g => g.length > 1);
  return {
    previasNecesarias: [...new Set([...listaDeNumeros(comunes), ...deAUna])],
    ...(opciones !== undefined ? { previasOpciones: varias.length > 0 ? varias : undefined } : {}),
  };
}

const claveViejo = (m: { numero?: unknown; nombre: string }) => `${aNumero(m.numero)}|${m.nombre}`;

export function reconstruirMaterias(perfil: unknown, oportunidades: number): Materia[] {
  if (!esObjeto(perfil) || !Array.isArray(perfil.materias) || perfil.materias.length === 0) return [];
  const lista = perfil.materias.filter(
    (m: unknown) => esObjeto(m) && typeof m.nombre === 'string' && enUnRenglon(m.nombre) !== '',
  );
  if (lista.length === 0) return [];

  // Formato actual: Materia[] completa. El viejo no trae "cursando" en ninguna; mirar solo la primera, o pedirle
  // evaluaciones, hacía leer como viejo un archivo al que le falta un dato y se perdían las notas.
  if (lista.some((m: Record<string, any>) => 'cursando' in m && 'id' in m)) {
    return sinPreviasInexistentes(sinNumerosRepetidos((repararMaterias(lista, oportunidades) ?? []).map(limitarNumeros).map(m => sanitizarCamposMateriaV21({
      ...m,
      nombre: enUnRenglon(m.nombre),
      ...limpiarPrevias(m.previasNecesarias, m.previasOpciones),
      ...(m.previasSimultaneas !== undefined ? {
        previasSimultaneas: Array.isArray(m.previasSimultaneas) ? listaDeNumeros(m.previasSimultaneas) : undefined,
      } : {}),
      ...(m.creditosPorTipo !== undefined ? { creditosPorTipo: limpiarMinimos(m.creditosPorTipo) } : {}),
      esPreviaDe: listaDeNumeros(m.esPreviaDe),
      evaluaciones: Array.isArray(m.evaluaciones) ? normalizarEvaluacionesImportadas(m.evaluaciones) : [],
      bloques: limpiarBloques(m.bloques),
      ...(m.historialOportunidades !== undefined
        ? { historialOportunidades: sanitizarHistorialOportunidades(m.historialOportunidades) }
        : {}),
    }))));
  }

  // Formato viejo: materias en formato carrera (MateriaJson)
  // Mapa número y nombre → Materia completa desde horarios (solo las cursando que tenían bloques)
  const mapaDesdeHorarios = new Map<string, Materia>();
  for (const bloque of Array.isArray(perfil.horarios) ? perfil.horarios : []) {
    const m = bloque?.materia;
    if (!m?.nombre || mapaDesdeHorarios.has(claveViejo(m))) continue;
    const leida = repararMaterias([m], oportunidades)?.[0];
    if (!leida) continue;
    const reparada = { ...limitarNumeros(leida), evaluaciones: normalizarEvaluacionesImportadas(leida.evaluaciones) };
    mapaDesdeHorarios.set(claveViejo(m), sanitizarCamposMateriaV21({ ...reparada, bloques: limpiarBloques(m.bloques) }));
  }
  const todas = jsonAMaterias(lista as MateriaJson[], oportunidades);
  const notasRecord = perfil.notas as Record<string, number | null> | undefined;
  const evalsRecord = perfil.evaluaciones as Record<string, any[]> | undefined;
  return todas.map(m => {
    // Dos materias pueden llamarse igual ("Electiva"): el nombre solo alcanza si no se repite.
    const desdeHorarios = mapaDesdeHorarios.get(claveViejo(m))
      ?? (todas.filter(x => x.nombre === m.nombre).length === 1 ? [...mapaDesdeHorarios.values()].find(x => x.nombre === m.nombre) : undefined);
    if (desdeHorarios) return desdeHorarios;
    const cruda = notasRecord?.[m.id];
    const leida = aNumero(cruda);
    const nota = cruda === undefined ? undefined : leida === null ? null : entre(leida, 0, 100);
    const evals = evalsRecord?.[m.id];
    if (nota !== undefined || evals) {
      return {
        ...m,
        ...(nota !== undefined ? { usarNotaManual: true, notaManual: nota } : {}),
        ...(evals ? { evaluaciones: normalizarEvaluacionesImportadas(evals as any) } : {}),
      };
    }
    return m;
  });
}

/**
 * Lee un archivo de exportación completa y devuelve TODOS los perfiles que trae
 * (solo los que tienen materias o configuración). No aplica nada: el llamador decide qué importar y dónde.
 */
export function leerExportacionCompleta(datos: unknown, oportunidadesPorDefecto: number): PerfilImportable[] {
  if (!esExportacionCompleta(datos)) return [];
  const d = datos as Record<string, any>;
  const configGlobal = esObjeto(d.config) ? d.config : undefined;

  const resultado: PerfilImportable[] = [];
  (d.perfiles as unknown[]).forEach((p, i) => {
    if (!esObjeto(p)) return;
    // Cada perfil trae su configuración; los archivos viejos traen una sola, global,
    // que era la del perfil activo: se asume para el primer perfil.
    const rawConfig = esObjeto(p.config) ? p.config : (i === 0 ? configGlobal : undefined);
    const leida = rawConfig ? sanitizarConfigImportada(rawConfig) : undefined;
    const oportunidades = leida?.config.oportunidadesExamenDefault ?? oportunidadesPorDefecto;
    const materias = reconstruirMaterias(p, oportunidades);
    // Un perfil recién armado puede traer solo su configuración.
    if (materias.length === 0 && Object.keys(leida?.config ?? {}).length === 0) return;
    resultado.push({
      nombre: (typeof p.nombre === 'string' && enUnRenglon(p.nombre)) || 'Perfil importado',
      materias,
      // Una configuración vacía es como no traer ninguna.
      ...(leida && (Object.keys(leida.config).length > 0 || leida.ignorados.length > 0) ? { config: leida.config } : {}),
      configIgnorados: leida?.ignorados ?? [],
      imagenesDescartadas: leida?.imagenesDescartadas ?? false,
    });
  });
  return resultado;
}

/**
 * Configuración final del perfil de destino: la del destino (`base`) con los campos
 * importados encima. Además:
 * - agrega a tiposFormacion los tipos que usan las materias importadas;
 * - mantiene coherentes las fechas de examen con el modo "repetir cada año";
 * - no deja el tema en "personalizado" si no llegó un tema personalizado.
 */
export function combinarConfig(base: Config, perfil: Pick<PerfilImportable, 'config' | 'materias'>): Config {
  const importada: Partial<Config> = { ...(perfil.config ?? {}) };
  if (importada.fechasLimiteExamen !== undefined && importada.examenRepetirCiclo === undefined) {
    importada.examenRepetirCiclo = false;
  }
  if (importada.periodosExamen !== undefined && importada.examenRepetirCiclo === undefined) {
    importada.examenRepetirCiclo = false;
  }
  // Archivo de una versión anterior: fechas sueltas => períodos de un día.
  if (importada.periodosExamen === undefined && importada.fechasLimiteExamen !== undefined) {
    importada.periodosExamen = importada.fechasLimiteExamen.map(f => ({ inicio: f, fin: f }));
  }
  quitarUmbralesInvalidos(importada, base);
  let config: Config = { ...base, ...importada };

  const tipos = [...(config.tiposFormacion ?? [])];
  const vistos = new Set(tipos.map(normalizarTipo));
  const usados = [
    ...perfil.materias.map(m => m.tipoFormacion),
    ...perfil.materias.flatMap(m => (m.creditosPorTipo ?? []).flatMap(x => x.tipos)),
  ];
  for (const tipo of usados) {
    if (typeof tipo !== 'string' || !tipo.trim()) continue;
    const norm = normalizarTipo(tipo);
    if (vistos.has(norm) || tipos.length >= 50) continue;
    vistos.add(norm);
    tipos.push(tipo);
  }
  if (tipos.length !== (config.tiposFormacion ?? []).length) config = { ...config, tiposFormacion: tipos };

  return asegurarTemaCoherente(config, base.tema);
}

/** Texto para el aviso final: qué pasó con la configuración del archivo. */
export function resumenConfig(perfil: PerfilImportable): string {
  if (!perfil.config) return 'El archivo no incluye configuración: se mantiene la del perfil.';
  const aplicados = Object.keys(perfil.config).length;
  const lineas = [`⚙️ ${contar(aplicados, 'ajuste de configuración aplicado', 'ajustes de configuración aplicados')}.`];
  if (perfil.configIgnorados.length > 0) {
    lineas.push(`⚠️ ${contar(perfil.configIgnorados.length, 'ajuste no se pudo', 'ajustes no se pudieron')} aplicar: ${perfil.configIgnorados.join(', ')}.`);
  }
  if (perfil.imagenesDescartadas) {
    lineas.push('🖼️ Las imágenes de fondo no se importan: son archivos del otro dispositivo.');
  }
  if (perfil.imagenesWebDescartadas) lineas.push('Las imágenes de internet no se importaron, como elegiste.');
  return lineas.join('\n');
}
