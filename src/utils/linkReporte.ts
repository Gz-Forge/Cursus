/**
 * Link al formulario "Reportar un problema o sugerencia" con el dispositivo y la versión
 * ya completados, para que el usuario no tenga que buscarlos.
 * Es el formulario de https://forms.gle/D9c88YZg6GUwkeGL6 (el link corto no pasa los datos, por eso va el largo).
 */
export const FORMULARIO_REPORTE_URL =
  'https://docs.google.com/forms/d/e/1FAIpQLScSyG41zLlwpJL-4F2qsIwaXNzxojnpUSn5hjFgBraWf2sR7Q/viewform';

/** Números internos de las preguntas del formulario (salen del link prellenado). */
const ENTRADA_DISPOSITIVO = 'entry.1183688924';
const ENTRADA_VERSION = 'entry.533912605';

/** Opciones exactas de "¿En qué dispositivo?" en el formulario. */
export type DispositivoReporte = 'Android' | 'Windows (Microsoft Store)';

export function urlReporte(dispositivo: DispositivoReporte | null, version: string): string {
  const params = [`usp=pp_url`];
  if (dispositivo) params.push(`${ENTRADA_DISPOSITIVO}=${encodeURIComponent(dispositivo)}`);
  if (version) params.push(`${ENTRADA_VERSION}=${encodeURIComponent(version)}`);
  return `${FORMULARIO_REPORTE_URL}?${params.join('&')}`;
}
