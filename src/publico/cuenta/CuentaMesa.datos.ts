import { ErrorCuenta } from "./apiCuenta";

/**
 * «Mirá tu cuenta», puro: el cronómetro que corre en el celular, el
 * «actualizado hace N s» y qué hace la pantalla con cada "no" del servidor.
 */

/** Cada cuánto vuelve a preguntar (el backend admite 30 por minuto por IP). */
export const CADA_MS = 20_000;
/** Sin conexión se espacia, pero se recupera sola. */
export const REINTENTO_MS = 30_000;

/**
 * Los segundos que lleva la mesa AHORA. Parte de lo que dijo el servidor
 * (`jugadoSeg`) y suma lo que pasó en ESTE celular desde que llegó la
 * respuesta: así el reloj del cliente no tiene que coincidir con el del
 * servidor (un celular con la hora corrida mostraría minutos de más o de
 * menos). Pausada, el tiempo no corre.
 */
export function segundosAhora(args: { jugadoSeg: number; pausada: boolean; recibidoEn: number; ahora: number }): number {
  if (args.pausada) return args.jugadoSeg;
  const pasados = Math.max(0, Math.floor((args.ahora - args.recibidoEn) / 1000));
  return args.jugadoSeg + pasados;
}

/** Lo que queda de un tiempo fijo, descontando lo que pasó desde la respuesta (puede dar negativo). */
export function restanteAhora(args: { restanteSeg: number; pausada: boolean; recibidoEn: number; ahora: number }): number {
  if (args.pausada) return args.restanteSeg;
  const pasados = Math.max(0, Math.floor((args.ahora - args.recibidoEn) / 1000));
  return args.restanteSeg - pasados;
}

/** «1:05:09» con horas, «05:09» sin ellas. */
export function cronometro(segundos: number): string {
  const s = Math.max(0, Math.floor(segundos));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const dos = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${dos(m)}:${dos(ss)}` : `${dos(m)}:${dos(ss)}`;
}

/** «Actualizado hace 5 s» / «hace 1 min». */
export function textoActualizado(recibidoEn: number, ahora: number): string {
  const s = Math.max(0, Math.floor((ahora - recibidoEn) / 1000));
  if (s < 5) return "Actualizado ahora";
  if (s < 60) return `Actualizado hace ${s} s`;
  return `Actualizado hace ${Math.floor(s / 60)} min`;
}

/** La llave tiene la forma que valida el backend: si no, ni se pregunta. */
export function llaveConForma(llave: string): boolean {
  return /^[A-Za-z0-9_-]{20,64}$/.test(llave);
}

/**
 * Qué significa un error:
 * - `noDisponible`: 404 (la llave no existe, la cambiaron, o el negocio apagó
 *   «Mirá tu cuenta»). El backend contesta igual a todo "no" a propósito.
 * - `sinConexion`: sin red, el servidor caído o el tope de pedidos: se
 *   reintenta y se recupera solo, y mientras tanto queda lo último que llegó.
 */
export function clasificarFalla(err: unknown): "noDisponible" | "sinConexion" {
  if (err instanceof ErrorCuenta && err.status >= 400 && err.status < 500 && err.status !== 408 && err.status !== 429) {
    return "noDisponible";
  }
  return "sinConexion";
}
