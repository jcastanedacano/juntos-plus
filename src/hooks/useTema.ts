import { useCallback, useLayoutEffect, useState } from 'react';

export type Tema = 'claro' | 'oscuro';
const CLAVE = 'juntos:tema';

const leer = (): Tema => {
  try {
    return localStorage.getItem(CLAVE) === 'oscuro' ? 'oscuro' : 'claro';
  } catch {
    return 'claro';
  }
};

/**
 * Tema del escritorio, guardado en cada dispositivo. `activo` es false en el
 * celular, que tiene su propia capa clara (classical.css) y no se toca.
 */
export function useTema(activo: boolean) {
  const [tema, setTema] = useState<Tema>(leer);

  useLayoutEffect(() => {
    const raiz = document.documentElement;
    if (activo) raiz.dataset.tema = tema;
    return () => { delete raiz.dataset.tema; };
  }, [tema, activo]);

  const alternar = useCallback(() => {
    setTema(actual => {
      const siguiente: Tema = actual === 'claro' ? 'oscuro' : 'claro';
      try {
        localStorage.setItem(CLAVE, siguiente);
      } catch {
        // Sin almacenamiento el cambio vale solo hasta recargar.
      }
      return siguiente;
    });
  }, []);

  return { tema, alternar };
}
