import { urlReporte, FORMULARIO_REPORTE_URL } from '../utils/linkReporte';

describe('2.1.6: link al formulario de reportes', () => {
  test('Android completa dispositivo y versión', () => {
    expect(urlReporte('Android', '2.1.6')).toBe(
      `${FORMULARIO_REPORTE_URL}?usp=pp_url&entry.1183688924=Android&entry.533912605=2.1.6`,
    );
  });

  test('Windows va con el texto exacto de la opción', () => {
    const url = new URL(urlReporte('Windows (Microsoft Store)', '2.1.6'));
    expect(url.searchParams.get('entry.1183688924')).toBe('Windows (Microsoft Store)');
  });

  test('sin dispositivo conocido (web) solo completa la versión', () => {
    const url = new URL(urlReporte(null, '2.1.6'));
    expect(url.searchParams.has('entry.1183688924')).toBe(false);
    expect(url.searchParams.get('entry.533912605')).toBe('2.1.6');
  });
});
