import { ERRORES, CodigoError, detalleError, mensajeTecnico } from '../utils/errores';
import { formatearCuentaRegresiva } from '../utils/fecha';
import { resumenExportacion, formatearTamano, bytesUtf8, ExportPayload } from '../utils/exportPayload';
import { EvaluacionSimple, Materia } from '../types';

describe('errores con código (127)', () => {
  it('todos los códigos siguen el formato ÁREA-NN y tienen título y mensaje', () => {
    for (const [codigo, info] of Object.entries(ERRORES)) {
      expect(codigo).toMatch(/^(IMP|EXP|SYNC|QR)-\d{2}$/);
      expect(info.titulo.length).toBeGreaterThan(0);
      expect(info.mensaje.length).toBeGreaterThan(0);
      expect(info.titulo).not.toBe('Error');
    }
  });

  it('el detalle lleva versión, plataforma, código y mensaje técnico', () => {
    const d = detalleError('IMP-02', { version: '1.4.5', plataforma: 'web', fecha: new Date('2026-11-15T12:00:00Z') }, 'Unexpected token');
    expect(d).toBe([
      'Cursus 1.4.5 · web',
      `Error IMP-02: ${ERRORES['IMP-02'].titulo}`,
      'Detalle: Unexpected token',
      'Fecha: 2026-11-15T12:00:00.000Z',
    ].join('\n'));
  });

  it('sin mensaje técnico no agrega la línea "Detalle"', () => {
    const d = detalleError('SYNC-03' as CodigoError, { version: '1.4.5', plataforma: 'Android' });
    expect(d).not.toContain('Detalle:');
  });

  it('mensajeTecnico acepta Error, string, objetos y vacío', () => {
    expect(mensajeTecnico(new Error('falló'))).toBe('falló');
    expect(mensajeTecnico('texto')).toBe('texto');
    expect(mensajeTecnico({ message: 'de supabase' })).toBe('de supabase');
    expect(mensajeTecnico({ code: 42 })).toBe('{"code":42}');
    expect(mensajeTecnico(undefined)).toBeUndefined();
  });
});

describe('cuenta regresiva (131)', () => {
  it('formatea minutos y segundos', () => {
    expect(formatearCuentaRegresiva(10 * 60 * 1000)).toBe('10:00');
    expect(formatearCuentaRegresiva(432000)).toBe('7:12');
    expect(formatearCuentaRegresiva(5000)).toBe('0:05');
  });

  it('redondea hacia arriba y nunca es negativa', () => {
    expect(formatearCuentaRegresiva(1)).toBe('0:01');
    expect(formatearCuentaRegresiva(0)).toBe('0:00');
    expect(formatearCuentaRegresiva(-3000)).toBe('0:00');
  });
});

describe('resumen de exportación (129)', () => {
  const materia = (id: string): Materia => ({ id } as unknown as Materia);

  it('nombra solo lo que va en el archivo', () => {
    const payload: ExportPayload = {
      version: 1, exportadoEn: '',
      perfiles: [{ id: 'p1', nombre: 'P', materias: [materia('a'), materia('b')] }],
    };
    expect(resumenExportacion(payload, 2048)).toBe('2 materias · ≈2 KB');
  });

  it('suma bloques, evaluaciones, notas y configuración de varios perfiles', () => {
    const ev = { id: 'e' } as unknown as EvaluacionSimple;
    const payload: ExportPayload = {
      version: 1, exportadoEn: '',
      perfiles: [
        { id: 'p1', nombre: 'A', materias: [materia('a')], horarios: [{} as any, {} as any], evaluaciones: { a: [ev, ev] }, notas: {}, config: {} as any },
        { id: 'p2', nombre: 'B', materias: [materia('b'), materia('c')], horarios: [{} as any], evaluaciones: { b: [ev] }, notas: {} },
      ],
    };
    expect(resumenExportacion(payload, 46000)).toBe('2 perfiles · 3 materias · 3 bloques · 3 evaluaciones · notas · configuración · ≈45 KB');
  });

  it('usa singular con uno', () => {
    const payload: ExportPayload = {
      version: 1, exportadoEn: '',
      perfiles: [{ id: 'p1', nombre: 'P', materias: [materia('a')], horarios: [{} as any], evaluaciones: { a: [{} as any] } }],
    };
    expect(resumenExportacion(payload, 10)).toBe('1 materia · 1 bloque · 1 evaluación · ≈1 KB');
  });

  it('formatearTamano y bytesUtf8', () => {
    expect(formatearTamano(0)).toBe('≈1 KB');
    expect(formatearTamano(1.5 * 1024 * 1024)).toBe('≈1,5 MB');
    expect(bytesUtf8('abc')).toBe(3);
    expect(bytesUtf8('á')).toBe(2);
    expect(bytesUtf8('😀')).toBe(4);
  });
});
