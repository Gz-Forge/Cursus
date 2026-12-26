import fs from 'fs';
import path from 'path';

const leer = (f: string) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const form = leer('screens/FormularioMateria.tsx');

describe('Crear y Editar materia comparten el formulario', () => {
  it('las dos pantallas solo lo abren', () => {
    const crear = leer('screens/CrearMateriaScreen.tsx');
    const editar = leer('screens/EditMateriaScreen.tsx');
    expect(crear).toContain('<FormularioMateria crear />');
    expect(editar).toContain('<FormularioMateria />');
    for (const p of [crear, editar]) expect(p.split('\n').length).toBeLessThan(10);
  });

  it('Crear nunca toma una materia existente ni se guarda sola', () => {
    expect(form).toContain('const materiaOriginal = crear ? undefined :');
    expect(form).toContain('if (!esMateriaExistente) return;');
  });

  it('lo propio de cada pantalla sigue separado', () => {
    expect(form).toMatch(/\{crear && \(\s*<TouchableOpacity ref=\{anclaCrear\('crear-guardar'\)\}/);
    expect(form).toMatch(/\{materiaOriginal && \(\s*<TouchableOpacity\s+onPress=\{handleEliminar\}/);
    expect(form).toContain("desplazable(crear ? 'CrearMateria' : 'EditMateria', scrollRef)");
    expect(form).toContain('onVer={crear ? undefined :');
  });
});
