import appJson from '../../app.json';
import { storage } from './storage';

/** Versión instalada, tomada de app.json (la misma que se sube en cada bump). */
export const APP_VERSION: string = appJson.expo.version;

/** Categorías, en el orden en que se muestran. */
export const CATEGORIAS_NOVEDAD = {
  nuevo: 'Nuevas funciones',
  mejora: 'Mejoras',
  optimizacion: 'Optimización',
  seguridad: 'Seguridad y privacidad',
  arreglo: 'Arreglo de errores',
} as const;

export type TipoNovedad = keyof typeof CATEGORIAS_NOVEDAD;

/** Las versiones viejas tienen textos sueltos, sin categoría. */
export type Novedad = string | { tipo: TipoNovedad; texto: string };

export interface NovedadesVersion {
  version: string;
  items: Novedad[];
  /** Enlace de YouTube que muestra la versión. Si está, aparece "Video en YouTube" abajo. */
  video?: string;
}

const de = (tipo: TipoNovedad) => (...textos: string[]): Novedad[] => textos.map(texto => ({ tipo, texto }));
const nuevo = de('nuevo');
const mejora = de('mejora');
const optimizacion = de('optimizacion');
const seguridad = de('seguridad');
const arreglo = de('arreglo');

/** Agrupa por categoría, en orden y sin las vacías. Los textos sueltos van primero, sin título. */
export function agruparNovedades(items: Novedad[]): { titulo: string | null; textos: string[] }[] {
  const sueltos = items.filter((i): i is string => typeof i === 'string');
  const grupos = (Object.keys(CATEGORIAS_NOVEDAD) as TipoNovedad[]).map(tipo => ({
    titulo: CATEGORIAS_NOVEDAD[tipo] as string | null,
    textos: items.flatMap(i => (typeof i !== 'string' && i.tipo === tipo ? [i.texto] : [])),
  }));
  return [{ titulo: null, textos: sueltos }, ...grupos].filter(g => g.textos.length > 0);
}

/** Video de la versión más nueva que tenga uno. `lista` va de la más nueva a la más vieja. */
export function videoNovedades(lista: NovedadesVersion[]): { version: string; url: string } | null {
  const v = lista.find(n => n.video);
  return v ? { version: v.version, url: v.video! } : null;
}

/**
 * Novedades de cada versión, de la más nueva a la más vieja.
 * Viajan dentro de la app: no hace falta internet para mostrarlas.
 * Al publicar una versión nueva, agregar su entrada arriba de todo, con cada cambio en su categoría:
 *   { version: '2.2.0', video: 'https://youtu.be/…', items: [...nuevo('…', '…'), ...arreglo('…')] }
 */
export const NOVEDADES: NovedadesVersion[] = [
  {
    version: '2.2.2',
    items: [
      ...mejora(
        'Los filtros de Carrera y Horarios, y la lista de materias al importar, le dicen al lector de pantalla qué está marcado.',
      ),
      ...seguridad(
        'Al importar un archivo cuyo tema usa imágenes de internet, la app explica qué pasa si las usás y te deja descartarlas sin perder lo demás.',
        'La política de privacidad es más clara y completa, y Cursus ahora tiene términos de uso. Los dos se abren al final de Ajustes.',
      ),
      ...arreglo(
        'Tocar dos veces una clase o una prueba en Horarios, o tocar su borde, ya no le cambia la hora.',
        'Pasar una clase o una prueba a otro día conserva su hora exacta.',
        'Si cambiás de zona horaria con la app abierta, "hoy" y la hora actual se actualizan.',
        'La barra de notas ya no muestra que podés dar examen con el plazo vencido.',
        'En los filtros por fecha, "01/01/27" se toma como 2027.',
      ),
    ],
  },
  {
    version: '2.2.1',
    items: [
      ...mejora(
        'Al importar una carrera, la app avisa antes de confirmar qué previas no encontró y qué materias se piden entre sí.',
        'Los calendarios .ics respetan los días de clase, la fecha de fin y las clases cada dos semanas.',
        'Importar horarios es más simple: pegás texto o elegís un archivo (.ics, .csv o .json) y la app reconoce cuál es. Siempre ves las clases antes de confirmar.',
        'Al exportar horarios aparecen solo las materias que tienen horario, y podés incluir las evaluaciones con fecha también en el archivo de Cursus (.json), sin tus notas.',
        'Al bajar el máximo de una evaluación, la nota baja con él.',
        'En la barra de notas, lo que suman las evaluaciones opcionales se ve en un tono más claro, sin rayas, y debajo dice cuánto es.',
        '"Cuánto necesitás" ahora está debajo de los botones para agregar evaluaciones y se puede desplegar o contraer.',
        'Carrera, Métricas y la lista de perfiles muestran los mismos créditos obtenidos. Para sumar también las aprobadas, tocá Créditos en Carrera y activá "Incluir Aprobadas".',
      ),
      ...seguridad(
        'Los archivos y códigos QR con datos dañados ya no traban la app: se corrige lo que se puede y se avisa qué ajustes no se aplicaron.',
      ),
      ...arreglo(
        'Editar o importar materias ya no cambia las previas de otras ni borra las que tenían nota.',
        'Llegar justo al mínimo para aprobar o exonerar ahora cuenta siempre.',
        'Los períodos de examen que cruzan fin de año descuentan las oportunidades en la fecha correcta.',
        'Los créditos con decimales, como 7,5, se guardan bien.',
        'Marcar y desmarcar "Cursando" ya no suma oportunidades de examen.',
        'Las clases importadas de un calendario quedan en tu hora local, y las planillas ya no pierden la primera fila.',
        'Editar una clase del año que viene ya no la manda a este año.',
        'Los horarios importados van a la materia con el mismo nombre, y se avisa cuáles no están en tu carrera.',
        'Exportar sin notas ya no incluye los exámenes rendidos ni las notas anteriores.',
        '"Cuánto necesitás" redondea siempre hacia arriba: lo que te pide alcanza.',
        'El último día de un período de examen ya no te descuenta la oportunidad.',
        'Las evaluaciones de materias que ya no cursás también aparecen en la semana del Horario.',
        'Mover una materia de semestre ya no le cambia el color en el Horario.',
      ),
    ],
  },
  {
    version: '2.2.0',
    items: [
      ...nuevo(
        'Tutorial guiado para aprender a usar la app paso a paso: elegís los temas que te interesan y practicás en un perfil de ejemplo que no toca tus datos.',
        'Previas "una u otra": si tu plan acepta Física 2 o Física 3, cargá las dos y alcanza con una.',
        'También podés pedir dos materias juntas, o bien otra sola: el botón entre las dos primeras cambia entre "y" y "o".',
        'Previas que se cursan a la vez: tocá una previa al editar la materia y marcala. Alcanza con estar cursándola.',
        'Créditos mínimos por tipo de formación: si una materia pide, por ejemplo, 40 créditos de Básicas, la app te dice cuántos te faltan.',
      ),
      ...mejora(
        'Al salir de Crear materia con los datos completos, la app pregunta si querés guardarla.',
        'El mapa marca con línea punteada las previas donde alcanza con una, y el camino elige la que te pide menos materias.',
      ),
      ...arreglo(
        'En la computadora, el menú lateral vuelve a cada sección en lugar de abrir copias.',
      ),
    ],
  },
  {
    version: '2.1.8',
    video: 'https://www.youtube.com/shorts/ayTbXdReMaU',
    items: [
      ...nuevo(
        'Mapa de previas en Carrera: mirá todas las materias juntas, la cadena de una materia o el camino que te falta para llegar a ella. La vista por semestre sigue ahí.',
        'Deshacer: si borrás una materia, evaluación, horario, falta o período de examen sin querer, tocá "Deshacer" y vuelve a su lugar.',
        'Compartí tu horario semanal o el avance de tu carrera como imagen.',
      ),
      ...mejora(
        'Desde Búsqueda podés abrir una materia directo en el mapa, y desde su tarjeta, ver su cadena de previas.',
        'Búsqueda encuentra tus materias aunque escribas sin tildes: con "fisica" aparece "Física".',
        'Los avisos simples aparecen abajo y se van solos, sin frenarte.',
      ),
    ],
  },
  {
    version: '2.1.7',
    video: 'https://www.youtube.com/shorts/QMu44K2WWLU',
    items: [
      ...nuevo(
        'Copias de seguridad automáticas: en Ajustes > Datos elegí cada cuánto hacerlas y cuántas conservar. También podés guardar una en el dispositivo o en Drive cuando quieras.',
        'Restaurá una copia entera o un solo perfil. Antes de importar, sincronizar o borrar, Cursus guarda una copia por si querés volver atrás.',
        'Al leer una carrera por QR o cargar un archivo, elegí qué perfil reemplazar o creá uno nuevo.',
      ),
      ...mejora(
        'Los QR de la carrera son más grandes y pasan solos. Al leerlos, la cámara acerca y aleja sola, y podés prender la linterna.',
        '"Cuánto necesitás" tiene nombres más claros: Panorama y Próxima prueba.',
        'Las novedades ahora están separadas por categoría.',
      ),
      ...optimizacion(
        'Cifrar tus datos para pasarlos a otro celular es mucho más rápido.',
      ),
      ...seguridad(
        'Pasar datos a otro dispositivo es más seguro: la contraseña lleva al menos 8 caracteres, con una letra y un número. Los dos dispositivos tienen que tener esta versión.',
        'Cursus pide menos permisos: solo cámara e internet.',
      ),
      ...arreglo(
        'Si los datos guardados se dañan, la app avisa y te deja recuperarlos, en lugar de empezar vacía.',
        'La imagen de fondo ya no se pierde cuando el celular libera espacio.',
        '"Personalizado" se lee completo en Apariencia, también con letra grande.',
        'El teclado ya no tapa la contraseña al pasar datos a otro dispositivo.',
      ),
    ],
  },
  {
    version: '2.1.6',
    items: [
      ...nuevo(
        'Nuevo "Cuánto necesitás" en Editar materia: te dice qué tenés que sacar en las evaluaciones que faltan para llegar a cada estado, en la escala de cada evaluación.',
        'Elegí entre ver todos los estados juntos (Escalera) o la nota a la que tenés que apuntar en tu próxima evaluación (Próxima), con aviso de la nota mínima.',
        'Con "Simular notas" probás qué pasa si sacás tal nota: fijá las que ya imaginás y tocá "Completar lo justo" para ver el mínimo en el resto.',
        'Nuevo formulario para reportar un problema o sugerir una mejora desde Apoyar, con tu dispositivo y versión ya completados.',
      ),
      ...mejora(
        'Tema personalizado: nuevo color "Barras y ventanas" para la franja de arriba de Carrera, Horarios y Métricas. La pantalla Apoyar ahora usa los colores de tu tema.',
        'En Ajustes, "Aprobado" solo aparece en Estados de materia si lo usás, y la aclaración de Reprobado se lee completa debajo de la tabla de umbrales.',
      ),
    ],
  },
  {
    version: '2.1.5',
    items: [
      ...mejora(
        'Filtros más claros en Carrera > Búsqueda: "Estado" y "Tipo" ahora son dos desplegables con casillas y la cantidad de materias de cada opción.',
        'Al exportar o compartir tu carrera por QR viajan también tus tipos de formación, con su orden y aunque no tengan materias.',
        'En Ajustes > Tipos de formación, mantené presionado "+ Agregar" 3 segundos (o clic derecho en la computadora) para sumar los tipos que usan tus materias y faltan en la lista.',
        'Al pasar tus datos a otro dispositivo, tocá el código para copiarlo.',
        'La vista Mes de Horarios se filtra con el botón Filtrar, igual que la semana, y ahora también oculta las evaluaciones si las desmarcás.',
      ),
    ],
  },
  {
    version: '2.1.0',
    items: [
      ...nuevo(
        'Plazo para dar examen: en Ajustes > Notas elegí cuántos años tenés y si aplica a reprobadas, aprobadas o ambas. Si vence antes de usar tus oportunidades, la materia pasa a recursar.',
        'Asistencia por porcentaje: cargá el % mínimo de teórico o práctico y la app calcula cuántas veces podés faltar según tus clases. Cuando no te quedan faltas, te avisa.',
      ),
      ...mejora(
        'Para agregar una materia a un semestre, mantené presionado su encabezado 3 segundos (o clic derecho en la computadora).',
        'La vista Mes de Horarios muestra también tus clases con el color de cada materia, y podés elegir ver solo las evaluaciones.',
        'Las notas usan coma decimal, podés borrar cualquier uso del historial de oportunidades y el cuello de botella marca bien el semestre siguiente.',
      ),
    ],
  },
  {
    version: '2.0.5',
    items: [
      'Vista Mes en Horarios: elegí "Semana | Mes" y mirá todas tus evaluaciones del mes, con un punto del color de cada materia.',
      'Tocá un día para ver sus evaluaciones y abrir la materia; con doble toque saltás a esa semana.',
      'En la vista Mes podés marcar los días de tus períodos de examen.',
      'Exportá tus clases y evaluaciones a Google Calendar, Outlook o Apple Calendar con un archivo .ics, desde Horarios o desde cada materia.',
    ],
  },
  {
    version: '2.0.1',
    items: [
      'Tus temas: cada tema se puede editar, cambiarle el nombre y volver al original. Las miniaturas muestran tus colores.',
      'Búsqueda más cómoda: elegí entre Todas, Cursando, Cursar y Examen, y filtrá por estado y tipo con chips, sin abrir ventanas.',
      'Marcá una materia en Búsqueda sin escribir (clic derecho en la computadora) y alterná entre "Previa de" y "Sus previas".',
      'En Materias disponibles elegís qué estados contar, incluido Por cursar.',
      'Nota máxima y oportunidades con − y +, y la nota mínima para salvar examen se puede escribir en % o en nota.',
      'Las listas desplegables se abren encima, sin mover lo que está abajo, y la flecha para volver se ve en todos los temas.',
    ],
  },
  {
    version: '2.0.0',
    items: [
      'Evaluaciones opcionales: marcá una evaluación como opcional y elegí hasta qué nota puede llevarte. Suma, pero nunca te baja la nota.',
      'En los grupos de evaluaciones podés repartir el porcentaje en partes iguales o darle a cada prueba su propio porcentaje.',
      'Si los porcentajes de las evaluaciones no suman 100%, te avisamos cuánto falta o sobra.',
      'Los períodos de examen ahora son rangos de fechas, que elegís en un calendario y ves en una línea del año. Tus fechas de antes se pasaron solas.',
      'Las oportunidades de examen muestran cuántas te quedan, cuándo es el próximo período y el historial de las que usaste.',
    ],
  },
  {
    version: '1.9.5',
    items: [
      'Las felicitaciones ahora son una animación corta que se cierra sola, y quedan guardadas en Ajustes → Datos → Registro de logros.',
      'En el horario, cada evaluación muestra cuántos días faltan ("en 5 días", "mañana", "hoy"). Se puede apagar en general o en cada evaluación.',
      'Temas listos para usar: Oscuro, Claro, Alto contraste, Océano, Bosque y Atardecer, con una vista previa de cómo queda la app.',
      'Arriba de Ajustes hay un buscador: escribí lo que buscás y te lleva directo a ese ajuste.',
      'Podés elegir no ver esta ventana de novedades cuando se actualiza la app (Ajustes → App).',
      'Los botones que solo tienen un ícono ahora tienen una descripción para lectores de pantalla.',
    ],
  },
  {
    version: '1.9.0',
    items: [
      '🎓 En Ajustes → App elegí cómo se ve el encabezado de cada semestre (barra, íconos o anillo, con sus créditos) y el estilo de las cifras de arriba de Carrera, con vista previa.',
      '🃏 En Configurar tarjetas hay un diseño nuevo "Dos líneas" y una vista previa que muestra cada cambio al instante.',
      '🗂 En "Créditos obtenidos" podés agrupar las materias por tipo de formación, con el subtotal de cada uno.',
      '📊 En Métricas elegís qué créditos contar por semestre: exonerados, aprobados o los dos por separado.',
      '🚧 El cuello de botella explica qué significa, muestra cuántas materias traba cada una y, al tocarla, cuáles son. También podés mirar varios semestres por delante.',
    ],
  },
  {
    version: '1.8.5',
    items: [
      '📦 Ajustes → Datos ahora tiene tarjetas: copia de seguridad, cargar datos, pasar a otro dispositivo y armar tu carrera con IA.',
      '👀 Antes de importar materias ves cuántas se crean, cuántas cambian y cuántas se borran, según el modo que elijas.',
      '📂 En la web y en la app de escritorio ya podés importar archivos, y también arrastrarlos y soltarlos.',
      '📷 En las evaluaciones de una materia podés escanear un QR y elegir si agregarlas o reemplazar las que tenías.',
      '🗑 Nuevo "Borrar todo y empezar de cero" en Ajustes → Datos, solo para el perfil activo.',
    ],
  },
  {
    version: '1.8.0',
    items: [
      '🔗 Las previas se ven como chips con su estado ("1 de 2 cumplidas") y se agregan con un buscador por nombre o número.',
      '🙋 La asistencia muestra cuántas faltas te quedan, con una barra de color, y el máximo se cambia con − / + ahí mismo.',
      '⚠️ Si una materia no cumple los requisitos, ves qué previas faltan (con "Ver ›") y podés marcarla como cursando igual.',
      '🏫 Al escribir un salón, te sugiere los que ya usaste.',
      '✅ En los horarios de una materia podés seleccionar varios bloques y cambiarles el salón, el tipo o el horario de una vez.',
      '👀 Antes de importar bloques de un archivo o calendario, ves cuántos se van a crear y cuáles.',
      '📝 Si salís con el nombre o el semestre vacíos, elegís entre completarlos (se marcan en rojo) o descartar.',
    ],
  },
  {
    version: '1.7.5',
    items: [
      '📅 Las fechas se eligen con un calendario (mes o semana: tocá el título para cambiar) que marca los días con clase.',
      '🕘 La hora se elige en una línea de tiempo: arrastrá el bloque o sus bordes, o usá − / + de a 15 minutos.',
      '💡 Te sugiere los horarios que ya usa la materia y avisa si se superpone con otra clase o evaluación.',
      '⏱️ Las evaluaciones pueden ir "Sin hora de fin", y en el horario se puede cambiar la hora desde la edición rápida.',
      '🗂️ La lista de horarios de la materia se agrupa por semana y los filtros son desplegables (por defecto, los futuros).',
      '🎨 Los colores se eligen de una paleta de 16 o con un selector visual, y podés aplicar un color a todas las evaluaciones individuales.',
      '🔎 En Horarios, doble clic (o doble toque) sobre la fecha te lleva a cualquier semana.',
    ],
  },
  {
    version: '1.7.0',
    items: [
      '➕ Semestre, créditos y oportunidades se cargan con − / + (y tocando el número lo escribís).',
      '🎚️ Los umbrales de estado se ven en una barra de colores, y podés cargarlos en % o directamente en nota.',
      '📝 La nota manual también tiene − / + (de a 0,5, o de a 1 en porcentaje).',
      '📚 Al final de cada semestre hay una tarjeta "＋ Agregar materia" que ya trae el semestre y los créditos necesarios.',
      '🔁 Una evaluación nueva trae el mismo "Máx" que la última que cargaste.',
      '🛑 Si escribís una nota mayor que el máximo, se ajusta sola.',
    ],
  },
  {
    version: '1.6.5',
    items: [
      '🍩 Nuevo estilo para el Progreso general: un anillo con el % de créditos y cuatro cifras (elegilo en ⚙️ de Métricas).',
      '📋 En "Materias por estado", tocá un color o una fila para ver la lista de esas materias.',
      '📈 En "Promedio por semestre", tocá un punto o el botón del semestre para ver su valor.',
      '🎯 "Notas obtenidas" marca desde qué nota aprobás y exonerás, y muestra tu promedio. Podés ver solo las notas con materias o la escala completa.',
      '🙈 Los gráficos que todavía no tienen datos no aparecen.',
      '👆 La ventana de "Personalizar métricas" se desplaza sin trabarse en el celular.',
    ],
  },
  {
    version: '1.6.0',
    items: [
      '📚 En el horario, cada bloque muestra primero la materia y debajo el tipo y el salón.',
      '↕️ Al estirar o mover un bloque, la hora se ajusta de a 15 minutos.',
      '🕒 La línea de "ahora" muestra la hora exacta.',
      '⌨️ En la computadora: ← → cambia de semana y Espacio vuelve a hoy (la ayuda está arriba).',
      '↩️ En la edición rápida, Enter guarda y Esc cancela.',
    ],
  },
  {
    version: '1.5.5',
    items: [
      '👤 Tus perfiles muestran los créditos y cuándo los modificaste; renombrar y eliminar están en el menú ⋯.',
      '🔄 Sincronizar es más claro: "Enviar mis datos" o "Recibir datos", y ves en qué paso vas.',
      '🧩 Si hay materias repetidas, tocás la que querés conservar (o las conservás todas).',
      '➕ "Agregar materias" ofrece cuatro caminos: a mano, escaneando un QR, armándola con IA o desde un archivo.',
      '📷 Antes de pedir la cámara te contamos para qué la usamos.',
      '❤️ En Apoyar aparece primero lo que no cuesta nada: dejar una reseña y compartir la app.',
    ],
  },
  {
    version: '1.5.0',
    items: [
      '🏷️ El tipo de formación se elige con un toque entre botones, y con "＋ Nuevo" creás uno sin salir de la materia.',
      '🔢 En Ajustes ves cuántas materias usan cada tipo de formación, y si borrás uno te avisa cuántas quedan sin tipo.',
      '🟠 Arriba de cada materia ves su estado actual, que se actualiza mientras cargás las notas.',
      '📅 Las evaluaciones sin fecha tienen un botón "＋ Agregar al horario".',
      '✅ Las faltas justificadas se ven con una etiqueta verde y el motivo debajo.',
      '✏️ El contador del nombre se pone naranja cuando te acercás al límite.',
    ],
  },
  {
    version: '1.4.5',
    items: [
      '🗑️ Si borrás una evaluación que ya tiene nota, primero te preguntamos.',
      '↩️ "Restaurar todos" los estados ahora pide confirmación.',
      '🧾 Al exportar ves qué va en el archivo y cuánto pesa, antes de tocar el botón.',
      '⏱️ El código para sincronizar dispositivos muestra cuánto le queda, y si vence podés generar otro.',
      '📶 Sincronizar y exportar muestran en qué paso van, con una barra de progreso.',
      '🆘 Los errores dicen qué pasó y qué hacer, con un código y un botón para copiar el detalle si necesitás ayuda.',
      '🧹 Editar materia queda más limpio: sacamos el aviso de guardado automático.',
    ],
  },
  {
    version: '1.4.0',
    items: [
      '🎛️ Búsqueda más limpia: los filtros están en el botón "Filtros", que muestra cuántos tenés activos, y cada uno se quita con su ✕.',
      '🔢 En la pestaña Semestre saltás a cualquier semestre tocando su número.',
      '🔵 "Cursando" ahora es un botón de un toque en la tarjeta de la materia.',
      '🔎 Si una búsqueda no encuentra nada, te lo dice y podés limpiar los filtros con un toque.',
      '🖍️ Lo que buscás aparece resaltado en el nombre de la materia.',
      '💡 "Es previa de" y "Sus previas" muestran un ejemplo de qué preguntar.',
      '⇕ Expandir y colapsar todos los semestres ahora es un ícono, con su descripción.',
      '⚙️ "Configuración" ahora se llama "Ajustes": entra completo en la barra del celular.',
    ],
  },
  {
    version: '1.3.5',
    items: [
      '🆕 Esta ventana: al actualizar, vas a ver qué cambió.',
      'ℹ️ La versión de la app aparece al final de Ajustes, con acceso a las novedades.',
      '📝 "Esta nota es de examen" explica con tus valores desde qué nota aprobás.',
      '🔢 El redondeo de "Notas obtenidas" muestra un ejemplo con tus notas.',
      '✅ Los interruptores de "Aprobado" muestran un ejemplo con tus materias.',
      '🎉 Los mensajes de motivación muestran cómo se ven.',
    ],
  },
  {
    version: '1.3.3',
    items: [
      '📦 Exportar e importar ahora conserva toda la configuración, incluido el tema.',
      '👥 Si el archivo trae varios perfiles, elegís cuál importar.',
      '☑️ Las casillas Notas, Evaluaciones y Horarios exportan exactamente lo que dicen.',
      '📷 Los QR descargados incluyen créditos, previas y tipo de formación.',
    ],
  },
];

const KEY_ULTIMA_VISTA = '@cursus_ultima_version_vista';

/** Compara versiones "a.b.c". Negativo si a < b. */
export function compararVersiones(a: string, b: string): number {
  const pa = a.split('.').map(n => parseInt(n, 10) || 0);
  const pb = b.split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/**
 * Novedades que corresponde mostrar al abrir la app.
 * - `ultimaVista` null y sin datos: instalación nueva → nada (no hay "novedades" para quien recién llega).
 * - `ultimaVista` null con datos: venía de una versión sin este sistema → solo las de la versión actual.
 * - Si no: todas las versiones posteriores a la última vista, hasta la instalada.
 */
export function novedadesPendientes(
  ultimaVista: string | null,
  tieneDatos: boolean,
  actual: string = APP_VERSION,
  lista: NovedadesVersion[] = NOVEDADES,
): NovedadesVersion[] {
  const hastaActual = lista.filter(n => compararVersiones(n.version, actual) <= 0);
  if (ultimaVista === null) {
    if (!tieneDatos) return [];
    return hastaActual.filter(n => n.version === actual);
  }
  return hastaActual.filter(n => compararVersiones(n.version, ultimaVista) > 0);
}

export async function leerUltimaVersionVista(): Promise<string | null> {
  try {
    return await storage.getItem(KEY_ULTIMA_VISTA);
  } catch {
    return null;
  }
}

export async function marcarVersionVista(version: string = APP_VERSION): Promise<void> {
  try {
    await storage.setItem(KEY_ULTIMA_VISTA, version);
  } catch {
    // Si falla, la ventana vuelve a aparecer la próxima vez: no es grave.
  }
}

/**
 * Decide si hay que abrir la ventana de novedades al iniciar.
 * - `mostrarAlActualizar === false`: nunca (el enlace manual "Qué hay de nuevo" no pasa por acá).
 * - `ultimaVista` null: no se decide acá (instalación nueva o sin registro); lo resuelve `novedadesPendientes`.
 * - Si no: solo cuando la versión instalada es posterior a la última vista.
 */
export function debeMostrarNovedades(
  ultimaVista: string | null,
  versionActual: string,
  mostrarAlActualizar: boolean,
): boolean {
  if (!mostrarAlActualizar) return false;
  if (ultimaVista === null) return true;
  return compararVersiones(versionActual, ultimaVista) > 0;
}

/**
 * Variante de `novedadesPendientes` que respeta la preferencia "Mostrar novedades al actualizar".
 * Con la preferencia apagada devuelve []. En ese caso, la pantalla debe llamar igual a
 * `marcarVersionVista(actual)` para que, al volver a activarla, no aparezcan versiones viejas.
 */
export function novedadesAMostrar(
  ultimaVista: string | null,
  tieneDatos: boolean,
  mostrarAlActualizar: boolean,
  actual: string = APP_VERSION,
  lista: NovedadesVersion[] = NOVEDADES,
): NovedadesVersion[] {
  if (!debeMostrarNovedades(ultimaVista, actual, mostrarAlActualizar)) return [];
  return novedadesPendientes(ultimaVista, tieneDatos, actual, lista);
}
