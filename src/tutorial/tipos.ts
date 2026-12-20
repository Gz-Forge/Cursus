import contenido from './pasos.json';

export interface PasoTutorial {
  id: string;
  t: string;
  /** Texto para computadora, si cambia. */
  com?: string;
  d?: string;
  dcom?: string;
  ruta: string;
  ancla: string;
  guia?: string[];
  fin: string;
  /** Botón para seguir sin hacer la acción ("Ya está bien"). */
  seguir?: string;
}

export interface LeccionTutorial {
  id: string;
  titulo: string;
  opcional: boolean;
  pasos: PasoTutorial[];
}

export const LECCIONES = contenido.lecciones as LeccionTutorial[];
export const TEXTOS = contenido.ventanas;

/** Pantallas que muestran la barra de pestañas. */
export const PESTANAS = ['Carrera', 'Horarios', 'Métricas', 'Ajustes', 'Apoyar'];

/**
 * Todo lo que el tutorial puede señalar o esperar. `ventana`: está dentro de una ventana de la app.
 * `fija`: no se desplaza con el contenido.
 */
export const ANCLAS: Record<string, { ruta: string; ventana?: boolean; fija?: boolean }> = {
  ...Object.fromEntries(PESTANAS.map(p => [`tab-${p}`, { ruta: 'Tabs', fija: true }])),
  // Ajustes: las que tienen el nombre de un ajuste las registra <Ancla> de ConfigScreen
  'panel-notas': { ruta: 'Ajustes' }, 'panel-horario': { ruta: 'Ajustes' }, 'panel-app': { ruta: 'Ajustes' }, 'panel-datos': { ruta: 'Ajustes' },
  'buscador-ajustes': { ruta: 'Ajustes' }, 'nota-maxima': { ruta: 'Ajustes' }, 'umbrales-estado': { ruta: 'Ajustes' },
  'periodos-examen': { ruta: 'Ajustes' }, tema: { ruta: 'Ajustes' }, 'tarjetas-materia': { ruta: 'Ajustes' },
  'colores-horario': { ruta: 'Ajustes' }, 'copia-de-seguridad': { ruta: 'Ajustes' }, 'pasar-otro-dispositivo': { ruta: 'Ajustes' },
  'armar-carrera-ia': { ruta: 'Ajustes' },
  // Carrera
  fab: { ruta: 'Carrera', fija: true }, 'fab-agregar': { ruta: 'Carrera', fija: true }, perfil: { ruta: 'Carrera', fija: true },
  'vista-carrera': { ruta: 'Carrera', fija: true }, 'vista-mapa': { ruta: 'Carrera', fija: true }, 'vista-busqueda': { ruta: 'Carrera', fija: true },
  'mapa-completo': { ruta: 'Carrera', fija: true }, 'mapa-camino': { ruta: 'Carrera', fija: true }, 'ver-cadena': { ruta: 'Carrera', fija: true },
  mapa: { ruta: 'Carrera' }, cadena: { ruta: 'Carrera' }, camino: { ruta: 'Carrera' },
  'tarjeta-nueva': { ruta: 'Carrera' }, cursando: { ruta: 'Carrera' }, 'busqueda-lista': { ruta: 'Carrera' }, 'ver-mapa': { ruta: 'Carrera' },
  'agregar-mano': { ruta: 'Carrera', ventana: true }, 'lista-perfiles': { ruta: 'Carrera', ventana: true },
  // Crear y editar materia
  'crear-datos': { ruta: 'CrearMateria' }, 'crear-guardar': { ruta: 'CrearMateria' },
  'edit-general': { ruta: 'EditMateria' }, 'edit-asistencia': { ruta: 'EditMateria' }, 'mas-evaluacion': { ruta: 'EditMateria' }, 'evaluacion-nueva': { ruta: 'EditMateria' },
  'mas-grupo': { ruta: 'EditMateria' }, barra: { ruta: 'EditMateria' }, cuanto: { ruta: 'EditMateria' }, simular: { ruta: 'EditMateria' },
  completar: { ruta: 'EditMateria', ventana: true }, 'borrar-evaluacion': { ruta: 'EditMateria' }, deshacer: { ruta: 'EditMateria', fija: true },
  previas: { ruta: 'EditMateria' }, 'mas-previa': { ruta: 'EditMateria' }, 'mas-falta': { ruta: 'EditMateria' },
  'buscar-previa': { ruta: 'EditMateria' }, 'form-falta': { ruta: 'EditMateria' },
  // Horarios
  grilla: { ruta: 'Horarios', fija: true }, bloque: { ruta: 'Horarios' }, 'ver-semana': { ruta: 'Horarios', fija: true }, 'ver-mes': { ruta: 'Horarios', fija: true },
  mes: { ruta: 'Horarios' }, 'datos-horario': { ruta: 'Horarios', fija: true },
  'crear-bloque': { ruta: 'Horarios', ventana: true }, 'edicion-rapida': { ruta: 'Horarios', ventana: true }, 'compartir-horario': { ruta: 'Horarios', ventana: true },
  // Métricas
  progreso: { ruta: 'Métricas' }, graficos: { ruta: 'Métricas' }, 'ver-general': { ruta: 'Métricas', fija: true },
  'ver-graficos': { ruta: 'Métricas', fija: true }, engranaje: { ruta: 'Métricas', fija: true }, 'compartir-avance': { ruta: 'Métricas', fija: true },
  personalizar: { ruta: 'Métricas', ventana: true }, 'imagen-avance': { ruta: 'Métricas', ventana: true },
  // Otras pantallas
  frecuencia: { ruta: 'Copias' }, 'guardar-copia': { ruta: 'Copias' }, 'lista-copias': { ruta: 'Copias' },
  'vista-tarjeta': { ruta: 'TarjetaConfig' },
};

/** ¿Esa ancla puede estar a la vista en la pantalla actual? */
export function anclaEnRuta(id: string, rutaActual: string): boolean {
  const a = ANCLAS[id];
  return !!a && (a.ruta === rutaActual || (a.ruta === 'Tabs' && PESTANAS.includes(rutaActual)));
}
