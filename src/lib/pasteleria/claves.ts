import { ambitoSesion } from "../offline/sesionLocal";

/**
 * La identidad (`clienteRequestId`) de cada cobro sobre un pedido ya tomado:
 * otro anticipo y la entrega. Como `ClavesDePedidos` de Android.
 *
 * La clave de una operación **se repite hasta que el servidor la confirma**:
 * después de un «no sabemos si se registró», volver a tocar —aun cambiando el
 * monto, o habiendo recargado o cerrado la pestaña— devuelve lo que ya quedó
 * en vez de cobrar dos veces. Por eso se guardan en el equipo, con el negocio
 * y el usuario en la clave.
 */

const PREFIJO = "bamar.pasteleria.clave";

/** Si el navegador no deja guardar, al menos vive lo que la pestaña. */
const enMemoria = new Map<string, string>();

const dondeSeGuarda = (operacion: string) => `${PREFIJO}.${ambitoSesion() ?? "sin-sesion"}.${operacion}`;

export const operacionPago = (pedidoId: number) => `pago:${pedidoId}`;
export const operacionEntrega = (pedidoId: number) => `entrega:${pedidoId}`;

/** `crypto.randomUUID` sólo existe en contexto seguro (https o localhost). */
export function claveNueva(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `web-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function claveDe(operacion: string): string {
  const k = dondeSeGuarda(operacion);
  let clave = enMemoria.get(k) ?? null;
  try {
    clave = localStorage.getItem(k) ?? clave;
  } catch {
    /* sin almacenamiento: la de la memoria */
  }
  if (!clave) clave = claveNueva();
  enMemoria.set(k, clave);
  try {
    localStorage.setItem(k, clave);
  } catch {
    /* sin almacenamiento */
  }
  return clave;
}

/** El servidor la confirmó: la próxima es otra operación. */
export function claveResuelta(operacion: string): void {
  const k = dondeSeGuarda(operacion);
  enMemoria.delete(k);
  try {
    localStorage.removeItem(k);
  } catch {
    /* sin almacenamiento */
  }
}
