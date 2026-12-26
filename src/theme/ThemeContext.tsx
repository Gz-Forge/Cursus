import React, { createContext, useContext, useEffect, useMemo } from 'react';
import { Platform } from 'react-native';
import { esClaro } from './contraste';
import { temaOscuro, temaClaro, Tema } from './colors';
import { sanitizarTema } from './sanitizarTema';
import { useStore } from '../store/useStore';

export { sanitizarTema };

export const ThemeContext = createContext<Tema>(temaOscuro);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const config = useStore(s => s.config);

  const tema: Tema = useMemo(() => {
    if (config.tema === 'personalizado' && config.temaPersonalizado) {
      return sanitizarTema(config.temaPersonalizado);
    }
    return config.tema === 'claro' ? temaClaro : temaOscuro;
  }, [config.tema, config.temaPersonalizado]);

  // Barras de desplazamiento y controles del navegador acordes al fondo.
  useEffect(() => {
    if (Platform.OS === 'web') document.documentElement.style.colorScheme = esClaro(tema.fondo) ? 'light' : 'dark';
  }, [tema.fondo]);

  return <ThemeContext.Provider value={tema}>{children}</ThemeContext.Provider>;
}

export const useTema = () => useContext(ThemeContext);
