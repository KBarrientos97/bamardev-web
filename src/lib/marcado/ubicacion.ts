import type { Ubicacion } from "./apiMarcado";

/*
 * Dónde estaba el celular al marcar (17-dic-2026, pedido del dueño: «en vez
 * de la foto, la ubicación»). Sólo se manda junto con la marca y el servidor
 * la compara con la del local. Nunca traba la marca: sin permiso, sin GPS o
 * si tarda, se marca igual y el servidor la deja «sin ubicación».
 */

/** Lo que espera el GPS una vez que el permiso está dado. */
export const ESPERA_GPS_MS = 8000;
/** Una posición de hace un minuto todavía sirve: el empleado está en la puerta. */
export const VIGENCIA_GPS_MS = 60_000;
/**
 * Lo que se espera la ubicación DESPUÉS de leer el QR. El código vale 30 s
 * más 8 de gracia: esperar más podría hacerlo vencer en el camino.
 */
export const ESPERA_AL_MARCAR_MS = 6000;

const EXPLICADA_KEY = "bamardev_marcado_ubicacion_explicada";

/**
 * Pide la posición al navegador. Nunca falla: sin permiso, sin GPS o con el
 * tiempo cumplido devuelve null.
 *
 * El `timeout` del navegador corre recién después de que la persona contesta
 * el permiso; por eso quien la espera al marcar le pone su propio tope
 * (`conTope`): un cartel de permiso sin contestar no deja a nadie en la puerta.
 */
export function pedirUbicacion(): Promise<Ubicacion | null> {
  const geo = typeof navigator !== "undefined" ? navigator.geolocation : undefined;
  if (!geo?.getCurrentPosition) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      geo.getCurrentPosition(
        (p) =>
          resolve({
            latitud: p.coords.latitude,
            longitud: p.coords.longitude,
            precisionM: Math.round(p.coords.accuracy),
          }),
        () => resolve(null),
        { enableHighAccuracy: true, timeout: ESPERA_GPS_MS, maximumAge: VIGENCIA_GPS_MS },
      );
    } catch {
      resolve(null);
    }
  });
}

/** La ubicación, o null si no llegó a tiempo. */
export function conTope(
  promesa: Promise<Ubicacion | null>,
  ms = ESPERA_AL_MARCAR_MS,
): Promise<Ubicacion | null> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), ms);
    promesa.then(
      (u) => {
        clearTimeout(t);
        resolve(u);
      },
      () => {
        clearTimeout(t);
        resolve(null);
      },
    );
  });
}

/** ¿Ya se le explicó, en este navegador, por qué se pide la ubicación? */
export const explicacionUbicacion = {
  vista(): boolean {
    try {
      return localStorage.getItem(EXPLICADA_KEY) === "1";
    } catch {
      // Sin almacenamiento se explica cada vez: es una línea.
      return false;
    }
  },
  marcarVista() {
    try {
      localStorage.setItem(EXPLICADA_KEY, "1");
    } catch {
      /* sin almacenamiento: se vuelve a explicar la próxima vez */
    }
  },
};

/** ¿El navegador puede dar la ubicación? Sin GPS no hay nada que explicar. */
export function hayUbicacion(): boolean {
  return typeof navigator !== "undefined" && !!navigator.geolocation?.getCurrentPosition;
}
