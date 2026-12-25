import { textoSobre } from '../theme/contraste';
import { colorSemestre } from '../theme/sanitizarTema';
import { useStore } from '../store/useStore';
import { FondoPantalla, ColoresScreen, ColoresSemestres } from '../types';
import { temaOscuro, temaClaro, Tema } from '../theme/colors';
import { sanitizarTema } from '../theme/ThemeContext';

export type PaginaFondo = 'carrera' | 'horario' | 'metricas' | 'config';

export function useFondoPantalla(pagina: PaginaFondo): FondoPantalla | undefined {
  const config = useStore(s => s.config);
  if (config.tema !== 'personalizado' || !config.temaPersonalizado) return undefined;
  switch (pagina) {
    case 'carrera':  return config.temaPersonalizado.fondoCarrera;
    case 'horario':  return config.temaPersonalizado.fondoHorario;
    case 'metricas': return config.temaPersonalizado.fondoMetricas;
    case 'config':   return config.temaPersonalizado.fondoConfig;
  }
}

/**
 * Retorna el tema base + overrides de colores específicos de la pantalla.
 *
 * Los sub-campos de acento (`acentoTexto`, `acentoFondo`, `acentoLineas`, `acentoGraficos`)
 * pueden ser `undefined` si el usuario no los configuró.
 * En los puntos de consumo usar siempre el patrón de fallback:
 *   color: tema.acentoTexto ?? tema.acento
 *   backgroundColor: tema.acentoFondo ?? tema.acento
 *   borderColor: tema.acentoLineas ?? tema.acento
 *   frontColor: tema.acentoGraficos ?? tema.acento
 */
export function useTemaPantalla(pagina: PaginaFondo): Tema {
  const config = useStore(s => s.config);
  if (config.tema !== 'personalizado' || !config.temaPersonalizado) {
    return config.tema === 'claro' ? temaClaro : temaOscuro;
  }
  const tp = config.temaPersonalizado;
  const base: Tema = sanitizarTema(tp);
  let overrides: ColoresScreen | undefined;
  switch (pagina) {
    case 'carrera':  overrides = tp.coloresCarrera;  break;
    case 'horario':  overrides = tp.coloresHorario;  break;
    case 'metricas': overrides = tp.coloresMetricas; break;
    case 'config':   overrides = tp.coloresConfig;   break;
  }
  if (!overrides) return base;
  const fondoBoton = overrides.acentoFondo || base.acentoFondo || overrides.acento || base.acento;
  return {
    ...base,
    ...(overrides.tarjeta         ? { tarjeta:         overrides.tarjeta }         : {}),
    ...(overrides.texto           ? { texto:           overrides.texto }           : {}),
    ...(overrides.textoSecundario ? { textoSecundario: overrides.textoSecundario } : {}),
    ...(overrides.acento          ? { acento:          overrides.acento }          : {}),
    ...(overrides.acentoTexto     ? { acentoTexto:     overrides.acentoTexto }     : {}),
    ...(overrides.acentoFondo     ? { acentoFondo:     overrides.acentoFondo }     : {}),
    ...(overrides.acentoLineas    ? { acentoLineas:    overrides.acentoLineas }    : {}),
    ...(overrides.acentoGraficos  ? { acentoGraficos:  overrides.acentoGraficos }  : {}),
    sobreAcento: textoSobre(fondoBoton),
    ...(overrides.borde           ? { borde:           overrides.borde }           : {}),
  };
}

/** Convierte opacidad 0-100 a sufijo hex AA para colores #RRGGBB. */
export function hexOpacity(pct: number): string {
  const val = Math.round(Math.max(0, Math.min(100, pct)) * 2.55);
  return val.toString(16).padStart(2, '0').toUpperCase();
}

/**
 * Returns one color per semestre number in semNums.
 * Respects TemaPersonalizado.coloresSemestres (paleta | unico | por_semestre).
 */
export function useColoresSemestres(semNums: number[]): string[] {
  const config = useStore(s => s.config);

  const tema = useTemaPantalla('carrera');
  const basePalette =
    config.tema === 'claro' ? temaClaro.semestres : temaOscuro.semestres;

  const cs: ColoresSemestres | undefined =
    config.tema === 'personalizado'
      ? config.temaPersonalizado?.coloresSemestres
      : undefined;

  // Los de fábrica se ajustan al fondo: el azul oscuro no se leía sobre negro. Los que elige la persona, no.
  return semNums.map((sem, i) => colorSemestre(cs, sem, i, basePalette, tema.fondo));
}
