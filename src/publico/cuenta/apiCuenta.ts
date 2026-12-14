/**
 * Cliente de «Mirá tu cuenta» (`GET /publico/billar/cuenta/:llave`), sin
 * sesión: lo abre un jugador desde el QR de su mesa.
 *
 * Va aparte de `lib/api.ts` por lo mismo que la TV (`publico/tv/apiTv.ts`):
 * aquel cliente agrega el token de la sesión guardada en ese navegador, la
 * cierra ante un 401 y corta por licencia ante un 403. Un jugador que tiene
 * además la app abierta en su celular no puede ver afectada su sesión por
 * mirar su cuenta.
 */

const BASE = import.meta.env.VITE_API_URL || "/api";
const TIMEOUT_MS = 15_000;

/** Lo que el backend manda: nunca cliente, garantía, notas, cajero ni ids internos. */
export interface CuentaMesaApi {
  negocio: { nombre: string };
  /** "BOB", "USD", "PEN". */
  moneda: string;
  /** La hora del servidor, en ms. */
  ahora: number;
  mesa: { numero: number; alias: string | null; tipo: string };
  /** null = la mesa está libre. */
  sesion: null | {
    inicio: number;
    pausada: boolean;
    /** Segundos jugados a la hora `ahora`. */
    jugadoSeg: number;
    modo: "libre" | "fijo";
    /** Tiempo fijo: lo que queda (negativo = ya se pasó). null en tiempo libre. */
    restanteSeg: number | null;
    tiempoBs: number;
    promo: { nombre: string; descuento: number } | null;
    consumos: { nombre: string; cantidad: number; subtotal: number }[];
    consumosBs: number;
    total: number;
    pagado: number;
    saldo: number;
  };
}

/** Un "no" del backend (con su status) o la falta de red (status 0). */
export class ErrorCuenta extends Error {
  status: number;
  constructor(mensaje: string, status: number) {
    super(mensaje);
    this.name = "ErrorCuenta";
    this.status = status;
  }
}

export async function pedirCuenta(llave: string, cancelar?: AbortSignal): Promise<CuentaMesaApi> {
  const corte = new AbortController();
  const alarma = setTimeout(() => corte.abort(), TIMEOUT_MS);
  const alCancelar = () => corte.abort();
  cancelar?.addEventListener("abort", alCancelar);
  let res: Response;
  try {
    // Sin cabeceras ni cuerpo: un GET simple no dispara el OPTIONS previo de CORS.
    res = await fetch(`${BASE}/publico/billar/cuenta/${encodeURIComponent(llave)}`, {
      signal: corte.signal,
      cache: "no-store",
    });
  } catch {
    throw new ErrorCuenta(
      typeof navigator !== "undefined" && navigator.onLine === false ? "sin internet" : "el servidor no responde",
      0,
    );
  } finally {
    clearTimeout(alarma);
    cancelar?.removeEventListener("abort", alCancelar);
  }
  if (!res.ok) throw new ErrorCuenta(`error ${res.status}`, res.status);
  return res.json() as Promise<CuentaMesaApi>;
}
