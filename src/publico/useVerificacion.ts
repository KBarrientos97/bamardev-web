import { useCallback, useEffect, useRef, useState } from "react";
import { siteKeyTurnstile } from "../lib/turnstile";
import type { EstadoCaptcha } from "./Captcha";

/** Lo que se espera a Cloudflare antes de ofrecer reintentar. */
export const ESPERA_VERIFICACION_MS = 12_000;

/**
 * La verificación anti-robots que no se ve (29-nov): el widget va en modo
 * «sólo si hace falta» (ver `Verificacion`), así que el botón del formulario no
 * puede quejarse de un recuadro que no está a la vista. `correr()` ejecuta la
 * acción enseguida si el token ya llegó; si no, la deja esperando y la corre
 * sola cuando llega.
 *
 * `accion` es la del render actual: al correr sola usa lo que está escrito en
 * ese momento. `activa` dice si el widget está montado: al desmontarse, el
 * token y la espera se olvidan.
 */
export function useVerificacion(accion: () => void, activa = true) {
  const siteKey = siteKeyTurnstile();
  const [token, setToken] = useState<string | null>(null);
  const [estado, setEstado] = useState<EstadoCaptcha>("verificando");
  const [vuelta, setVuelta] = useState(0);
  const [pedida, setPedida] = useState(false);

  const ultima = useRef(accion);
  useEffect(() => {
    ultima.current = accion;
  });

  /** Los tokens son de un solo uso: después de mandarlo se pide otro. */
  const reiniciar = useCallback(() => {
    setToken(null);
    setEstado("verificando");
    setVuelta((v) => v + 1);
  }, []);

  useEffect(() => {
    if (activa) return;
    setPedida(false);
    setToken(null);
    setEstado("verificando");
  }, [activa]);

  useEffect(() => {
    if (!pedida) return;
    if (token) {
      setPedida(false);
      ultima.current();
    } else if (estado === "fallo") setPedida(false);
  }, [pedida, token, estado]);

  // Un Cloudflare que no contesta no puede dejar el botón esperando para siempre.
  useEffect(() => {
    if (!pedida || token || estado !== "verificando") return;
    const t = window.setTimeout(() => setEstado("fallo"), ESPERA_VERIFICACION_MS);
    return () => window.clearTimeout(t);
  }, [pedida, token, estado]);

  function correr() {
    if (!siteKey || token) return ultima.current();
    if (estado === "fallo") reiniciar();
    setPedida(true);
  }

  return {
    siteKey,
    token,
    estado,
    vuelta,
    /** Tocó el botón y se está esperando el token. */
    esperando: pedida && !token,
    correr,
    reiniciar,
    alToken: setToken,
    alEstado: setEstado,
  };
}

export type EstadoDeVerificacion = ReturnType<typeof useVerificacion>;
