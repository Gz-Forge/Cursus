/** Ronda 26 de test-vul (2.2.1). */
import { codificarEvaluacionesQr, decodificarEvaluacionesQr } from '../utils/qrPayload';
import { generarICS } from '../utils/exportarICS';
import { importarCarreraJson } from '../utils/importExport';
import { nombreTipo } from '../utils/tiposBloque';
import { plazoAplica } from '../utils/plazoExamen';
import { CONFIG_DEFAULT } from '../utils/configInicial';

const simple = (x: object = {}): any => ({ id: 'e', tipo: 'simple', nombre: 'Parcial', pesoEnMateria: 50, tipoNota: 'numero', nota: 3, notaMaxima: 12, ...x });

describe('R26-1: el QR de evaluaciones va sin notas', () => {
  const grupo: any = { id: 'g', tipo: 'grupo', nombre: 'Pruebas', pesoEnMateria: 50, subEvaluaciones: [{ id: 's', nombre: 'P1', tipoNota: 'numero', nota: 2, notaMaxima: 12, fecha: '2027-03-01' }] };
  it('ni en una evaluación ni dentro de un grupo, y el resto llega igual', () => {
    const originales = [simple(), grupo];
    const leidas = decodificarEvaluacionesQr(JSON.parse(codificarEvaluacionesQr(originales)).data) as any[];
    expect(leidas[0]).toMatchObject({ nombre: 'Parcial', pesoEnMateria: 50, notaMaxima: 12, nota: null });
    expect(leidas[1].subEvaluaciones[0]).toMatchObject({ nombre: 'P1', fecha: '2027-03-01', nota: null });
    expect(originales[0].nota).toBe(3);
  });
});

describe('R26-7: un archivo no puede meter eventos en el calendario', () => {
  const malo = 'x\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:falso\r\nSUMMARY:Metido\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:y';
  const eventos = (t: string) => t.split('\r\n').filter(l => l === 'BEGIN:VEVENT').length;
  it('por el identificador de una evaluación', () => {
    const { materias } = importarCarreraJson([], [{ numero: 1, nombre: 'A', semestre: 1, creditos_da: 6, creditos_necesarios: 0, evaluaciones: [simple({ id: malo, fecha: '2027-03-01' })] }] as any, 'nuevas' as any, 3 as any);
    expect(eventos(generarICS(materias, { incluirEvaluaciones: true }))).toBe(1);
  });
  it('ni por el de una clase o una materia, y sin caracteres de control', () => {
    const m: any = { id: malo, numero: 1, nombre: 'A\u0000B', evaluaciones: [], bloques: [{ id: malo, tipo: 'teorica', fecha: '2027-03-01', horaInicio: 480, horaFin: 540, salon: 'x\u000bz' }] };
    const t = generarICS([m], { incluirEvaluaciones: true });
    expect(eventos(t)).toBe(1);
    // eslint-disable-next-line no-control-regex
    expect(t.replace(/\r\n/g, '')).not.toMatch(/[\u0000-\u001f]/);
  });
});

it('R26-12: un nombre con solo espacios vale como vacío', () => {
  expect(nombreTipo({ ...CONFIG_DEFAULT, labelTeorica: '   ' }, 'teorica')).toBe('Teórica');
  expect(nombreTipo({ ...CONFIG_DEFAULT, labelOtro: ' Taller ' }, 'otro')).toBe('Taller');
});

it('R26-11: con el estado Aprobadas apagado, el plazo alcanza a las reprobadas aunque antes se eligiera "Aprobadas"', () => {
  const c = { ...CONFIG_DEFAULT, plazoExamenAnios: 2, plazoExamenAplica: 'aprobadas' as const };
  expect(plazoAplica('reprobado', { ...c, usarEstadoAprobado: false })).toBe(true);
  expect(plazoAplica('reprobado', { ...c, usarEstadoAprobado: true })).toBe(false);
});
