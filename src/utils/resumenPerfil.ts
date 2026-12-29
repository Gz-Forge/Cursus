/**
 * Resumen de un perfil para el selector de perfiles (punto 16):
 * "52/120 cr · modificado hoy".
 */
import { materiasTxt } from './cantidad';
import { AppState } from '../types';
import { fmtNum } from './ayudas';
import { calcularEstadoFinal, creditosDeAvance } from './calculos';
import { sinRuido } from './decimal';
import { inicioDelDia } from './calendario';
import { fechaLocal } from './zonaHoraria';

const MS_DIA = 24 * 60 * 60 * 1000;

/** "modificado hoy", "ayer", "hace 3 días" o "el 12/10/2026". */
export function textoModificado(modificadoEn: number, ahora: number = Date.now()): string {
  const dias = Math.round((inicioDelDia(fechaLocal(ahora).getTime()) - inicioDelDia(fechaLocal(modificadoEn).getTime())) / MS_DIA);
  if (dias <= 0) return 'modificado hoy';
  if (dias === 1) return 'modificado ayer';
  if (dias < 7) return `modificado hace ${dias} días`;
  const d = fechaLocal(modificadoEn);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `modificado el ${dd}/${mm}/${d.getFullYear()}`;
}

/** Créditos obtenidos (los mismos que muestra Carrera) sobre el total de créditos de la carrera. */
export function creditosPerfil(estado: Pick<AppState, 'materias' | 'config'>): { obtenidos: number; total: number } {
  const materias = estado.materias ?? [];
  return { obtenidos: creditosDeAvance(materias, estado.config), total: sinRuido(materias.reduce((a, m) => a + (m.creditosQueDA ?? 0), 0)) };
}

/** Línea completa: "52/120 cr · modificado hoy", o solo los créditos si no hay fecha. */
export function textoResumenPerfil(estado: AppState, ahora: number = Date.now()): string {
  const materias = estado.materias ?? [];
  const { obtenidos, total } = creditosPerfil(estado);
  const partes = [
    materias.length === 0 ? 'Sin materias'
      : total > 0 ? `${fmtNum(obtenidos)}/${fmtNum(total)} cr`
      : materiasTxt(materias.length, `${materias.filter(m => calcularEstadoFinal(m, estado.config) === 'exonerado').length}/${materias.length}`),
  ];
  if (estado.modificadoEn) partes.push(textoModificado(estado.modificadoEn, ahora));
  return partes.join(' · ');
}
