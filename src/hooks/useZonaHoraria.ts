import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useStore } from '../store/useStore';
import { cambioLaZona } from '../utils/zonaHoraria';

/** Al volver a la app, y cada minuto si sigue abierta, redibuja las pantallas si cambió la zona horaria. No guarda nada. */
export function useZonaHoraria(): void {
  useEffect(() => {
    const revisar = () => {
      if (cambioLaZona()) useStore.setState(s => ({ config: { ...s.config } }));
    };
    const sub = AppState.addEventListener('change', e => { if (e === 'active') revisar(); });
    const id = setInterval(revisar, 60000);
    return () => { sub.remove(); clearInterval(id); };
  }, []);
}
