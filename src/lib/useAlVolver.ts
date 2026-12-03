import { useEffect, useRef } from "react";

/**
 * Cuando la pestaña vuelve a estar a la vista (`visibilitychange`) o la ventana
 * recupera el foco: para las pantallas que quedan abiertas de un día para el
 * otro (3-dic: «Día a día» seguía en el día viejo hasta recargar). Sin
 * sondeos: sólo al volver. Las dos señales suelen llegar juntas, así que se
 * atiende una por segundo.
 */
export function useAlVolver(alVolver: () => void) {
  const aviso = useRef(alVolver);
  aviso.current = alVolver;
  useEffect(() => {
    let ultima = 0;
    const volver = () => {
      if (document.visibilityState === "hidden") return;
      const ahora = Date.now();
      if (ahora - ultima < 1000) return;
      ultima = ahora;
      aviso.current();
    };
    document.addEventListener("visibilitychange", volver);
    window.addEventListener("focus", volver);
    return () => {
      document.removeEventListener("visibilitychange", volver);
      window.removeEventListener("focus", volver);
    };
  }, []);
}
