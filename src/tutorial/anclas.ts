/**
 * Enganche mínimo con las pantallas: no importa nada de la app, así cualquiera puede usarlo.
 * - `ancla('fab')` va como `ref` del elemento que el tutorial señala.
 * - `avisarTutorial('simulado')` cuenta algo que no queda guardado en el perfil.
 * Sin tutorial activo no hacen nada visible.
 */
interface Nodo {
  measureInWindow?: (cb: (x: number, y: number, w: number, h: number) => void) => void;
  /** Solo web. */
  scrollIntoView?: (o: { block: 'center' | 'start'; behavior: 'smooth' }) => void;
}

const nodos = new Map<string, Nodo>();
const refs = new Map<string, (n: unknown) => void>();

/** Ref estable (la misma función en cada render). Si el elemento ya usa un ref, pasarlo en `otro`. */
export function ancla(id: string): (n: unknown) => void {
  let r = refs.get(id);
  if (!r) {
    r = n => { if (n) nodos.set(id, n as Nodo); else nodos.delete(id); };
    refs.set(id, r);
  }
  return r;
}

export interface Medida { x: number; y: number; ancho: number; alto: number }

/** Posición en la ventana, o null si no está montado o no ocupa lugar. */
export function medirNodo(nodo: Nodo | null | undefined): Promise<Medida | null> {
  return new Promise(ok => {
    if (!nodo?.measureInWindow) { ok(null); return; }
    // En una pantalla oculta la respuesta puede no llegar nunca.
    const limite = setTimeout(() => ok(null), 250);
    try {
      nodo.measureInWindow((x, y, ancho, alto) => {
        clearTimeout(limite);
        ok(ancho > 0 && alto > 0 ? { x, y, ancho, alto } : null);
      });
    } catch {
      clearTimeout(limite);
      ok(null);
    }
  });
}

export const medirAncla = (id: string) => medirNodo(nodos.get(id));

/** Lista que se desplaza en cada pantalla, para traer a la vista lo que se señala. */
const desplazables = new Map<string, { current: unknown }>();
export function desplazable(ruta: string, ref: { current: unknown }): void {
  desplazables.set(ruta, ref);
}

/** Desplaza la pantalla hasta el ancla. En el celular mide contra el contenido, sin necesidad de seguir el scroll. */
export async function traerALaVista(ruta: string, id: string): Promise<void> {
  const nodo = nodos.get(id);
  if (nodo?.scrollIntoView) {
    // Lo muy alto va arriba, así queda lugar abajo para la ventana.
    const alto = (await medirNodo(nodo))?.alto ?? 0;
    nodo.scrollIntoView({ block: alto > 220 ? 'start' : 'center', behavior: 'smooth' });
    return;
  }
  const ref = desplazables.get(ruta)?.current as any;
  const lista = ref?.scrollTo ? ref : ref?.getNode?.();
  const [contenido, destino] = await Promise.all([medirNodo(lista?.getInnerViewRef?.()), medirNodo(nodo)]);
  if (contenido && destino) lista.scrollTo({ y: Math.max(0, destino.y - contenido.y - (destino.alto > 220 ? 60 : 150)), animated: true });
}

type Oyente = (evento: string) => void;
const oyentes = new Set<Oyente>();

export function avisarTutorial(evento: string): void {
  oyentes.forEach(f => f(evento));
}

export function alAvisar(f: Oyente): () => void {
  oyentes.add(f);
  return () => { oyentes.delete(f); };
}
