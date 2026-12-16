/** Acceso al servidor de "Pasar a otro dispositivo". Solo por funciones: la tabla no se puede leer ni listar. */
import { supabase } from '../services/supabase';

export async function crearSesionSync(datos: string): Promise<{ codigo: string; expira: number }> {
  const { data, error } = await supabase.rpc('sync_crear', { p_datos: datos });
  if (error) throw error;
  const fila = Array.isArray(data) ? data[0] : data;
  if (!fila?.codigo || !fila?.expira_en) throw new Error('Respuesta inesperada del servidor');
  return { codigo: fila.codigo, expira: new Date(fila.expira_en).getTime() };
}

/** null = el código no existe, ya se usó o venció: el servidor no distingue, para no dar pistas. */
export async function leerSesionSync(codigo: string): Promise<string | null> {
  const { data, error } = await supabase.rpc('sync_leer', { p_codigo: codigo });
  if (error) throw error;
  return typeof data === 'string' && data ? data : null;
}

export async function borrarSesionSync(codigo: string): Promise<void> {
  const { error } = await supabase.rpc('sync_borrar', { p_codigo: codigo });
  if (error) throw error;
}
