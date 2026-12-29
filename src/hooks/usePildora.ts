import { useLayoutEffect, useState } from 'react';

interface Caja {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

/**
 * Mide el boton marcado con aria-pressed="true" dentro de un selector, para que
 * un fondo se deslice hasta el en vez de saltar.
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
      const boton = nodo.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (boton) {
        setCaja({ x: boton.offsetLeft, y: boton.offsetTop, ancho: boton.offsetWidth, alto: boton.offsetHeight });
      }
    };
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(nodo);
    return () => observador.disconnect();
  }, [nodo, activo]);

  return { ref, caja };
}
