import { Config, Materia } from '../types';
import { calcularEstadoFinal } from './calculos';
import { calcularLayoutSuperposicion } from './horarioLayout';
import { clasesPorDia, colorDeEvaluacion, colorDeMateria, evaluacionesPorDia, textoDeEvaluacion } from './vistaMes';
import { anchoTexto, recortarLineas } from './textoSvg';

/** Medidas de la imagen del horario, en píxeles. Funciones puras: el dibujo está en ImagenHorario. */
export const ANCHO_IMAGEN = 1080;
export const MARGEN = 40;
export const COL_HORAS = 76;
export const ALTO_TITULO = 150;
export const ALTO_DIAS = 76;
export const ALTO_PIE = 76;
const PX_HORA = 100;
const ALTO_SIN_HORA = 96;
/** Se usa la letra más grande con la que no haya que partir palabras. */
const LETRAS = [23, 21, 19, 17];
const renglon = (letra: number) => letra + 4;
/** Alto mínimo de un bloque: lo que ocupa un renglón. */
const ALTO_MINIMO = renglon(LETRAS[LETRAS.length - 1]) + 14;

export interface TextoBloqueImagen { texto: string; y: number; letra: number; negrita: boolean }
export interface BloqueImagen {
  id: string; x: number; y: number; ancho: number; alto: number;
  fondo: string; color: string; textos: TextoBloqueImagen[];
}
export interface DatosImagenHorario {
  alto: number;
  dias: { fecha: string; nombre: string; numero: string; x: number; ancho: number }[];
  horas: { hora: string; y: number }[];
  bloques: BloqueImagen[];
}

const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

const diaSemana = (iso: string) => new Date(`${iso}T12:00:00`).getDay();
const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/** "Semana del 14 al 20 de diciembre" o "Semana del 28 de diciembre al 3 de enero". */
export function tituloSemana(fechas: string[]): string {
  const [a, b] = [fechas[0], fechas[fechas.length - 1]];
  const dia = (iso: string) => Number(iso.slice(8, 10));
  const mes = (iso: string) => MESES[Number(iso.slice(5, 7)) - 1];
  const inicio = a.slice(0, 7) === b.slice(0, 7) ? `${dia(a)}` : `${dia(a)} de ${mes(a)}`;
  return `Semana del ${inicio} al ${dia(b)} de ${mes(b)}`;
}

/** null si esa semana no tiene nada para mostrar. Respeta los filtros del horario. */
export function datosImagenHorario(materias: Materia[], config: Config, fechas: string[]): DatosImagenHorario | null {
  const enCurso = materias.filter(m => calcularEstadoFinal(m, config) === 'cursando');
  const clases = clasesPorDia(enCurso, config.horarioFiltroOcultos ?? []);
  const evaluaciones = config.horarioMostrarEvaluaciones && !config.horarioFiltroOcultarEvaluaciones
    ? evaluacionesPorDia(materias) // también las de materias para examen, como en la vista Mes
    : new Map();

  type Item = { id: string; inicio: number; fin: number; fondo: string; color: string; titulo: string; detalle: string; salon: string };
  const porDia = new Map<string, Item[]>();
  /** Evaluaciones con fecha y sin hora: van arriba, debajo del nombre del día. */
  const sinHora = new Map<string, Item[]>();
  for (const fecha of fechas) {
    const items: Item[] = [];
    const arriba: Item[] = [];
    for (const c of clases.get(fecha) ?? []) {
      const { fondo, texto } = colorDeMateria(
        enCurso.find(m => m.id === c.materiaId) ?? { id: c.materiaId, numero: c.materiaNumero }, config, c.tipo);
      items.push({
        id: c.bloqueId, inicio: c.horaInicio, fin: c.horaFin, fondo, color: texto,
        titulo: c.materiaNombre, detalle: '', salon: c.salon ?? '',
      });
    }
    for (const e of (evaluaciones.get(fecha) ?? []) as NonNullable<ReturnType<ReturnType<typeof evaluacionesPorDia>['get']>>) {
      const inicio = e.hora ?? 0;
      (e.hora === undefined ? arriba : items).push({
        id: e.evaluacionId, inicio, fin: e.horaFin ?? Math.min(24 * 60, inicio + 60), fondo: colorDeEvaluacion(e, config), color: textoDeEvaluacion(e, config),
        titulo: e.materiaNombre, detalle: e.nombre, salon: e.salon ?? '',
      });
    }
    porDia.set(fecha, items);
    sinHora.set(fecha, arriba);
  }
  const todos = [...porDia.values()].flat();
  const filasArriba = Math.max(...[...sinHora.values()].map(l => l.length));
  if (todos.length === 0 && filasArriba === 0) return null;

  // El fin de semana solo ocupa lugar si tiene algo.
  const visibles = fechas.filter(f => ![0, 6].includes(diaSemana(f)) || porDia.get(f)!.length > 0 || sinHora.get(f)!.length > 0);
  const desde = todos.length === 0 ? 0 : Math.floor(Math.min(...todos.map(t => t.inicio)) / 60);
  const hasta = todos.length === 0 ? 0 : Math.min(24, Math.ceil(Math.max(...todos.map(t => t.fin)) / 60));
  const y0 = ALTO_TITULO + ALTO_DIAS + filasArriba * ALTO_SIN_HORA + (filasArriba > 0 ? 14 : 0);
  const yDe = (min: number) => y0 + ((min - desde * 60) / 60) * PX_HORA;

  const dias = visibles.map(fecha => {
    const items = porDia.get(fecha)!;
    // Una clase corta se dibuja con el alto mínimo: si con eso pisa a la siguiente, van en columnas.
    const layout = calcularLayoutSuperposicion(items.map(t => ({
      id: t.id, horaInicio: t.inicio, horaFin: Math.max(t.fin, t.inicio + Math.ceil((ALTO_MINIMO / PX_HORA) * 60)),
    })));
    // Todas las columnas del día iguales: con el máximo propio de cada bloque, una cadena de choques se pisaría.
    const columnas = Math.max(1, ...[...layout.values()].map(l => l.subCol + 1));
    // Un día con clases a la misma hora se lleva más ancho.
    return { fecha, items, layout, columnas, peso: columnas === 1 ? 1 : columnas * 0.85, x: 0, ancho: 0 };
  });
  const pesoTotal = dias.reduce((a, d) => a + d.peso, 0);
  let x = MARGEN + COL_HORAS;
  for (const d of dias) {
    d.x = x;
    d.ancho = ((ANCHO_IMAGEN - MARGEN * 2 - COL_HORAS) * d.peso) / pesoTotal;
    x += d.ancho;
  }

  const bloques: BloqueImagen[] = [];
  dias.forEach(({ fecha, x: xDia, ancho }) => sinHora.get(fecha)!.forEach((t, i) => bloques.push({
    id: t.id, x: xDia + 3, y: ALTO_TITULO + ALTO_DIAS + i * ALTO_SIN_HORA + 2, ancho: ancho - 6, alto: ALTO_SIN_HORA - 4,
    fondo: t.fondo, color: t.color, textos: textosBloque(t, ancho - 6 - 16, ALTO_SIN_HORA - 4, 'Sin hora'),
  })));
  dias.forEach(({ items, layout, columnas, x: xDia, ancho: anchoDia }) => {
    const ancho = anchoDia / columnas;
    for (const t of items) {
      const alto = Math.max(yDe(Math.min(t.fin, hasta * 60)) - yDe(t.inicio), ALTO_MINIMO);
      bloques.push({
        id: t.id,
        x: xDia + layout.get(t.id)!.subCol * ancho + 3,
        y: yDe(t.inicio) + 2,
        ancho: ancho - 6,
        alto: alto - 4,
        fondo: t.fondo,
        color: t.color,
        textos: textosBloque(t, ancho - 6 - 16, alto - 4),
      });
    }
  });

  return {
    alto: y0 + (hasta - desde) * PX_HORA + ALTO_PIE,
    dias: dias.map(({ fecha, x: xDia, ancho }) => ({
      fecha, nombre: DIAS[diaSemana(fecha)], numero: String(Number(fecha.slice(8, 10))),
      x: xDia, ancho,
    })),
    horas: todos.length === 0 ? [] : Array.from({ length: hasta - desde + 1 }, (_, i) => ({ hora: hhmm((desde + i) * 60), y: y0 + i * PX_HORA })),
    bloques,
  };
}

/** La hora y el salón tienen su lugar asegurado; el nombre usa los renglones que sobran (hasta 4). */
function textosBloque(
  t: { inicio: number; fin: number; titulo: string; detalle: string; salon: string },
  ancho: number, alto: number, hora = `${hhmm(t.inicio)}-${hhmm(t.fin)}`,
): TextoBloqueImagen[] {
  const letra = LETRAS.find(l =>
    anchoTexto(hora, l - 2) <= ancho && t.titulo.split(/\s+/).every(p => anchoTexto(p, l, true) <= ancho),
  ) ?? LETRAS[LETRAS.length - 1];
  const alturaRenglon = renglon(letra);
  const caben = Math.max(1, Math.floor((alto - 10) / alturaRenglon));
  const entra = (x: string) => anchoTexto(x, letra - 2) <= ancho;
  // La hora no se corta como una palabra: va entera, en dos renglones, solo el comienzo o nada (está al costado).
  const [comienzo, final] = hora.split('-');
  const horaQueEntra = final === undefined || entra(hora) ? hora : entra(comienzo) ? comienzo : '';
  const renglones = [t.detalle, horaQueEntra, t.salon].map(x => x.trim()).filter(Boolean).slice(0, caben - 1);
  const titulo = recortarLineas(t.titulo, ancho, letra, Math.min(4, caben - renglones.length), true);
  // Si sobra lugar, el nombre de la prueba y el salón pueden ocupar más de un renglón.
  let libres = caben - titulo.length - renglones.length;
  const datos = renglones.flatMap(x => {
    if (final !== undefined && x === horaQueEntra) {
      if (x === hora || libres < 1 || !entra(`${comienzo}-`)) return [x];
      libres--;
      return [`${comienzo}-`, final];
    }
    const lineas = recortarLineas(x, ancho, letra - 2, 1 + libres);
    libres -= lineas.length - 1;
    return lineas;
  });
  return [
    ...titulo.map(texto => ({ texto, letra, negrita: true })),
    ...datos.map(texto => ({ texto, letra: letra - 2, negrita: false })),
  ].map((l, i) => ({ ...l, y: 8 + (i + 1) * alturaRenglon - 6 }));
}
