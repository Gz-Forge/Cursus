/**
 * En Android el motor de JavaScript se queda con la zona horaria que había al abrir la app: después de viajar,
 * `new Date()` seguía dando el día y la hora de antes. El formateador de fechas del sistema sí conoce la zona nueva,
 * así que se mide la diferencia entre los dos y se la suma.
 */
const PASO = 15 * 60000;
const MAXIMO = 26 * 3600000;

/** Milisegundos que hay que sumarle a la hora del motor para tener la del dispositivo (0 si coinciden). */
export function medirDesfase(ahora: Date = new Date()): number {
  try {
    const texto = new Intl.DateTimeFormat('en-US', {
      year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
    }).format(ahora);
    const n = (texto.match(/\d+/g) ?? []).map(Number);
    if (n.length !== 5 || /[ap]\.?m/i.test(texto)) return 0;
    const [mes, dia, anio, hora, min] = n;
    const motor = Date.UTC(ahora.getFullYear(), ahora.getMonth(), ahora.getDate(), ahora.getHours(), ahora.getMinutes());
    const dif = Math.round((Date.UTC(anio, mes - 1, dia, hora % 24, min) - motor) / PASO) * PASO;
    return Math.abs(dif) <= MAXIMO ? dif : 0;
  } catch { return 0; }
}

// Medir cuesta un par de milisegundos y "hoy" se pide por cada materia: se guarda, y se repite si el motor cambia de zona.
let desfase: number | null = null;
let zonaMotor = 0;

/** Ese momento (o ahora), para leer con getDate(), getHours(), etc. en la zona actual del dispositivo. */
export function fechaLocal(ms: number = Date.now()): Date {
  const z = new Date().getTimezoneOffset();
  if (desfase === null || z !== zonaMotor) { desfase = medirDesfase(); zonaMotor = z; }
  return new Date(ms + desfase);
}

/** Minutos que se ven en el reloj respecto de UTC. */
const minutosVistos = () => (desfase ?? 0) / 60000 - zonaMotor;

/** Vuelve a medir. true si la zona horaria del dispositivo cambió desde la última vez. */
export function cambioLaZona(): boolean {
  fechaLocal();
  const antes = minutosVistos();
  desfase = null;
  fechaLocal();
  return minutosVistos() !== antes;
}
