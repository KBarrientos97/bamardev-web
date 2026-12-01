import { useEffect, useState } from "react";

/**
 * La pastelería trabaja sólo con internet: ni ventas ni pedidos van a la cola
 * sin conexión, tampoco en la app instalada de la compu.
 */

export const SIN_INTERNET =
  "Sin internet. La pastelería trabaja sólo con conexión: no se guarda nada para después.";

export function useConectado(): boolean {
  const [conectado, setConectado] = useState(() => typeof navigator === "undefined" || navigator.onLine !== false);
  useEffect(() => {
    const si = () => setConectado(true);
    const no = () => setConectado(false);
    window.addEventListener("online", si);
    window.addEventListener("offline", no);
    return () => {
      window.removeEventListener("online", si);
      window.removeEventListener("offline", no);
    };
  }, []);
  return conectado;
}
