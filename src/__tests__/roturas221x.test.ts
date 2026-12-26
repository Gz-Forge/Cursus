/** Ronda 24 de test-vul (2.2.1). */
import { readFileSync } from 'fs';
import { join } from 'path';
import { contraste, naranjaAviso, verdeBien } from '../theme/contraste';
import { aplicarTemaGuardado, migrarTemas, nombreRepetido, renombrarTema, restaurarTema, temaDePersonalizado } from '../theme/temasGuardados';
import { leerExportacionCompleta } from '../utils/importCompleto';
import { sinPreviaPropia, sinPreviasInexistentes } from '../utils/previas';
import { Materia } from '../types';

const leer = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8').replace(/\r\n/g, '\n');
const materia = (numero: number, previas: number[], extra: Partial<Materia> = {}): Materia => ({
  id: `m${numero}`, numero, nombre: `M${numero}`, semestre: 1, creditosQueDA: 1, creditosNecesarios: 0,
  previasNecesarias: previas, esPreviaDe: [], cursando: false, usarNotaManual: false, notaManual: null,
  evaluaciones: [], oportunidadesExamen: 3, ...extra,
} as Materia);

describe('una materia no es previa de sí misma', () => {
  it('se quita de las comunes, de los grupos y de "es previa de"', () => {
    const [a, b] = sinPreviaPropia([
      materia(1, [1, 2], { esPreviaDe: [1] }), materia(2, [], { previasOpciones: [[2, 1]] }),
    ]);
    expect(a.previasNecesarias).toEqual([2]);
    expect(a.esPreviaDe).toEqual([]);
    expect(b.previasNecesarias).toEqual([1]);
    expect(b.previasOpciones).toBeUndefined();
  });
  it('sin nada que corregir conserva la referencia', () => {
    const lista = [materia(1, []), materia(2, [1])];
    expect(sinPreviaPropia(lista)).toBe(lista);
    expect(sinPreviasInexistentes(lista)).toBe(lista);
  });
});

describe('temas guardados', () => {
  const base = migrarTemas({ tema: 'oscuro' })!;
  const temas = base.temasGuardados!;
  it('no deja repetir el nombre de otro, y sí conservar el propio', () => {
    expect(nombreRepetido(temas, 'claro', ' OSCURO ')).toBe(true);
    expect(nombreRepetido(temas, 'claro', 'Claro')).toBe(false);
  });
  it('restaurar no repite un nombre que ya usa otro', () => {
    const lista = renombrarTema(renombrarTema(temas, 'claro', 'Día'), 'oscuro', 'Claro');
    expect(restaurarTema(lista, 'claro').filter(t => t.nombre === 'Claro')).toHaveLength(1);
  });
  it('"Personalizado" vuelve al último usado aunque después se haya elegido Claro', () => {
    const ultimo = temas.filter(t => t.modo === 'personalizado').pop()!;
    const claro = temas.find(t => t.id === 'claro')!;
    const config = { temasGuardados: temas, ...aplicarTemaGuardado(ultimo) };
    expect(temaDePersonalizado({ ...config, ...aplicarTemaGuardado(claro) })?.id).toBe(ultimo.id);
    expect(temaDePersonalizado({ temasGuardados: temas, temaGuardadoActivoId: 'oscuro' })?.modo).toBe('personalizado');
  });
});

it('los verdes y naranjas de texto se leen sobre fondo claro y oscuro', () => {
  for (const f of ['#FFFFFF', '#F5F5F5', '#121212', '#1E1E1E']) {
    expect(contraste(verdeBien(f), f)).toBeGreaterThanOrEqual(4.5);
    expect(contraste(naranjaAviso(f), f)).toBeGreaterThanOrEqual(4.5);
  }
  expect(verdeBien('#121212')).toBe('#4CAF50');
});

it('un perfil con la configuración vacía no dice que trae configuración', () => {
  const archivo = (config: object) => ({ version: 2, perfiles: [{ nombre: 'P', materias: [materia(1, [])], config }] });
  expect(leerExportacionCompleta(archivo({}), 3)[0]?.config).toBeUndefined();
  expect(leerExportacionCompleta(archivo({ notaMaxima: 12 }), 3)[0]?.config).toEqual({ notaMaxima: 12 });
});

it('pantallas: el navegador pregunta, el archivo nuevo descarta el anterior y las ventanas se desplazan', () => {
  expect(leer('screens/TemaPersonalizadoScreen.tsx')).toContain("addEventListener('beforeunload'");
  expect(leer('screens/ImportarExportarScreen.tsx')).toMatch(/procesarContenido = async \(contenido: string\) => \{\n.*\n\s+setPendingImport\(null\);/);
  for (const c of ['SyncDispositivos', 'SalidaIncompleta', 'GuardarAlSalir', 'EvaluacionesQr', 'EvaluacionesRecibidas', 'AgregarMateria']) {
    expect(leer(`components/${c}Modal.tsx`)).toContain('<CajaVentana');
  }
  expect(leer('components/GlobalErrorBoundary.tsx')).toContain('Volver a la app');
});
