import { Config, Materia } from '../types';
import { useStore } from '../store/useStore';
import { cargarPerfilEstado, guardarPerfilEstado } from './perfiles';
import { combinarConfig } from './importCompleto';
import { combinarTipos } from './importExport';

export interface ImportacionPerfil {
  materias: Materia[];
  /** Ausente = se mantiene la configuración del perfil (solo se suman los tipos de formación que falten). */
  config?: Partial<Config>;
  /** Tipos de formación para sumar a los del perfil, aunque ninguna materia los use. */
  tipos?: string[];
}

function configFinal(base: Config, datos: ImportacionPerfil): Config {
  const config = combinarConfig(base, datos);
  return datos.tipos ? { ...config, tiposFormacion: combinarTipos(config.tiposFormacion ?? [], datos.tipos, []) } : config;
}

/**
 * Reemplaza las materias (y la configuración, si viene) del perfil elegido, o crea uno nuevo con `nombre`.
 * Escribe todo junto y siempre sobre ese perfil. `renombrar`: ponerle `nombre` al perfil reemplazado.
 * Devuelve el nombre con el que quedó.
 */
export async function aplicarEnPerfil(
  destino: string | 'nuevo',
  datos: ImportacionPerfil,
  { nombre, renombrar }: { nombre: string; renombrar: boolean },
): Promise<string> {
  const st = useStore.getState();
  // Si ya había uno con ese nombre, queda con otro.
  const nombreDe = (id: string) => useStore.getState().perfiles.find(p => p.id === id)?.nombre ?? nombre;
  if (destino === 'nuevo') {
    await st.crearPerfil(nombre);
    const nuevo = useStore.getState();
    if (nuevo.perfilActivoId === st.perfilActivoId) throw new Error('No se pudo crear el perfil');
    try {
      await nuevo.reemplazarEstado(datos.materias, configFinal(nuevo.config, datos));
    } catch (e) {
      // Sin esto quedaba un perfil vacío y en uso, ocupando un lugar.
      try {
        await nuevo.cambiarPerfil(st.perfilActivoId);
        await nuevo.eliminarPerfil(nuevo.perfilActivoId);
      } catch { /* el error que importa es el primero */ }
      throw e;
    }
    return nombreDe(nuevo.perfilActivoId);
  }
  if (destino === st.perfilActivoId) {
    await st.reemplazarEstado(datos.materias, configFinal(st.config, datos));
  } else {
    const actual = await cargarPerfilEstado(destino);
    await guardarPerfilEstado(destino, { materias: datos.materias, config: configFinal(actual.config, datos) });
  }
  if (renombrar) {
    await st.renombrarPerfil(destino, nombre);
  }
  return nombreDe(destino);
}
