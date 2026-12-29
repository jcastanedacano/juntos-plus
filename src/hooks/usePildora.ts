import { useLayoutEffect, useState, type CSSProperties } from 'react';

export interface Caja {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

/** El elegido: aria-pressed en los botones de alternancia, aria-selected en las pestanias. */
const ELEGIDO = '[aria-pressed="true"], [aria-selected="true"]';

/**
 * Mide el boton elegido dentro de un selector, para que un fondo se deslice
 * hasta el en vez de saltar. Sirve igual con botones de ancho desigual.
 *
 * El selector tiene que ser position: relative, porque las medidas son
 * relativas a el.
 *
 * La referencia es un estado y no un useRef porque el selector puede montarse
 * despues (solo existe en algunas pantallas).
 */
export function usePildora<T extends HTMLElement>(activo: string) {
  const [nodo, ref] = useState<T | null>(null);
  const [caja, setCaja] = useState<Caja | null>(null);

  useLayoutEffect(() => {
    if (!nodo) return;
    const medir = () => {
      const boton = nodo.querySelector<HTMLElement>(ELEGIDO);
      if (!boton) return;
      const nueva = { x: boton.offsetLeft, y: boton.offsetTop, ancho: boton.offsetWidth, alto: boton.offsetHeight };
      // Sin cambios no se vuelve a renderizar: el observador avisa tambien mientras la propia pildora anima.
      setCaja((previa) =>
        previa && previa.x === nueva.x && previa.y === nueva.y && previa.ancho === nueva.ancho && previa.alto === nueva.alto
          ? previa
          : nueva
      );
    };
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(nodo);
    // Los botones tambien: con columnas desiguales, una fuente que termina de cargar o una
    // etiqueta mas larga ensanchan uno sin que el selector cambie de tamano.
    nodo.querySelectorAll<HTMLElement>(':scope > :not([aria-hidden="true"])').forEach((hijo) => observador.observe(hijo));
    return () => observador.disconnect();
  }, [nodo, activo]);

  return { ref, caja };
}

/** Posicion y tamano de la pildora; el movimiento lo pone la clase .pildora. */
export function estiloPildora(caja: Caja): CSSProperties {
  return { width: caja.ancho, height: caja.alto, transform: `translate(${caja.x}px, ${caja.y}px)` };
}
