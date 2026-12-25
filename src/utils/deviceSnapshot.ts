// src/utils/deviceSnapshot.ts
import { repararConfig } from './configImport';
import { repararMaterias } from './repararMaterias';
import LZString from 'lz-string';
import { Config, Materia } from '../types';
import { cargarMeta, guardarMeta, cargarPerfilEstado, guardarPerfilEstado, nombreLibre, perfilesPropios } from './perfiles';
import { useStore } from '../store/useStore';
import { asegurarTemaCoherente } from './configImport';

export interface DeviceSyncPayload {
  version: 2;
  type: 'cursus-device-sync';
  creadoEn: string;
  meta: {
    activoId: string;
    perfiles: { id: string; nombre: string }[];
  };
  estados: {
    perfilId: string;
    materias: Materia[];           // Objeto completo: notas, evaluaciones, horarios, faltas
    config: Config;                // Toda la config excepto temaPersonalizado (siempre undefined aquí)
  }[];
}

export async function capturarSnapshot(): Promise<DeviceSyncPayload> {
  try {
    const meta = await cargarMeta();
    // Desde el tutorial se manda el perfil propio, nunca la carrera de ejemplo.
    const activo = meta.perfiles.find(p => p.id === meta.activoId);
    const perfilActivo = activo?.tutorial ? perfilesPropios(meta.perfiles)[0] : activo;
    if (!perfilActivo) throw new Error('No se encontró el perfil activo');

    const estado = await cargarPerfilEstado(perfilActivo.id);
    // Excluir temaPersonalizado: es apariencia local, no se sincroniza
    const configParaSync: Config = { ...estado.config, temaPersonalizado: undefined, temasGuardados: undefined, temaGuardadoActivoId: undefined };

    return {
      version: 2,
      type: 'cursus-device-sync',
      creadoEn: new Date().toISOString(),
      meta: { activoId: perfilActivo.id, perfiles: [{ id: perfilActivo.id, nombre: perfilActivo.nombre }] },
      estados: [{ perfilId: perfilActivo.id, materias: estado.materias, config: configParaSync }],
    };
  } catch (e) {
    if (__DEV__) console.error('[deviceSnapshot] capturarSnapshot falló:', e);
    throw e;
  }
}

export async function aplicarSnapshot(payload: DeviceSyncPayload): Promise<void> {
  try {
    for (const e of payload.estados) {
      // Preservar el temaPersonalizado local (no pisar la apariencia del receptor)
      const estadoActual = await cargarPerfilEstado(e.perfilId);
      const configFinal: Config = asegurarTemaCoherente({
        ...e.config,
        temaPersonalizado: estadoActual.config.temaPersonalizado,
        temasGuardados: estadoActual.config.temasGuardados,
        temaGuardadoActivoId: estadoActual.config.temaGuardadoActivoId,
      }, estadoActual.config.tema);
      await guardarPerfilEstado(e.perfilId, { materias: e.materias, config: configFinal });
    }
    // Actualizar meta (perfiles activos). El perfil oculto del tutorial se conserva.
    const local = await cargarMeta();
    const recibidos = new Set(payload.meta.perfiles.map(p => p.id));
    await guardarMeta({
      activoId: payload.meta.activoId,
      perfiles: [...payload.meta.perfiles, ...local.perfiles.filter(p => p.tutorial && !recibidos.has(p.id))],
    });
    // Recargar store en memoria
    await useStore.getState().cargar();
  } catch (e) {
    if (__DEV__) console.error('[deviceSnapshot] aplicarSnapshot falló:', e);
    throw e;
  }
}

export function comprimirPayload(payload: DeviceSyncPayload): string {
  return LZString.compressToBase64(JSON.stringify(payload));
}

/**
 * Aplica el perfil activo del payload al receptor.
 * target = 'nuevo'  → crea un perfil nuevo y lo activa
 * target = <id>     → reemplaza ese perfil existente (preserva temaPersonalizado local)
 */
export async function aplicarPerfilSync(
  payload: DeviceSyncPayload,
  target: 'nuevo' | string,
): Promise<void> {
  try {
    const estadoEmisor = payload.estados[0];
    const perfilEmisor = payload.meta.perfiles[0];
    if (!estadoEmisor || !perfilEmisor) throw new Error('Payload de sincronización inválido');

    const meta = await cargarMeta();

    if (target === 'nuevo') {
      const usados = new Set(meta.perfiles.map(p => p.id));
      const nuevoId = `p${Date.now()}`;
      if (usados.has(nuevoId)) throw new Error('Colisión de ID de perfil, reintentá');

      // El tema personalizado no viaja: sin él, "personalizado" quedaría sin colores.
      const configFinal: Config = asegurarTemaCoherente({ ...estadoEmisor.config, temaPersonalizado: undefined, temasGuardados: undefined, temaGuardadoActivoId: undefined });
      await guardarPerfilEstado(nuevoId, { materias: estadoEmisor.materias, config: configFinal });
      await guardarMeta({
        activoId: nuevoId,
        perfiles: [...meta.perfiles, { id: nuevoId, nombre: nombreLibre(perfilEmisor.nombre, meta.perfiles) }],
      });
    } else {
      const estadoActual = await cargarPerfilEstado(target);
      const configFinal: Config = asegurarTemaCoherente({
        ...estadoEmisor.config,
        temaPersonalizado: estadoActual.config.temaPersonalizado,
        temasGuardados: estadoActual.config.temasGuardados,
        temaGuardadoActivoId: estadoActual.config.temaGuardadoActivoId,
      }, estadoActual.config.tema);
      await guardarPerfilEstado(target, { materias: estadoEmisor.materias, config: configFinal });
      await guardarMeta({
        ...meta,
        perfiles: meta.perfiles.map(p =>
          p.id === target ? { ...p, nombre: nombreLibre(perfilEmisor.nombre, meta.perfiles, target) } : p
        ),
      });
    }

    await useStore.getState().cargar();
  } catch (e) {
    if (__DEV__) console.error('[deviceSnapshot] aplicarPerfilSync falló:', e);
    throw e;
  }
}

export function descomprimirPayload(compressed: string): DeviceSyncPayload {
  const json = LZString.decompressFromBase64(compressed);
  if (!json) throw new Error('Payload de sincronización inválido o corrupto');
  const payload = JSON.parse(json);
  if (
    !payload ||
    typeof payload !== 'object' ||
    payload.version !== 2 ||
    payload.type !== 'cursus-device-sync' ||
    !Array.isArray(payload.estados) ||
    !Array.isArray(payload.meta?.perfiles) ||
    !payload.meta.perfiles.every((p: any) => typeof p?.id === 'string' && typeof p?.nombre === 'string')
  ) {
    throw new Error('Formato de sincronización incompatible. Asegurate de que ambos dispositivos usen la misma versión de Cursus.');
  }
  // Se guarda encima de un perfil: tiene que poder leerse después.
  for (const e of payload.estados) {
    const materias = Array.isArray(e?.materias) ? repararMaterias(e.materias) : null;
    if (typeof e?.perfilId !== 'string' || !materias || !e.config) {
      throw new Error('Payload de sincronización contiene un perfil con estructura inválida.');
    }
    e.materias = materias;
    e.config = repararConfig(e.config);
  }
  return payload as DeviceSyncPayload;
}
