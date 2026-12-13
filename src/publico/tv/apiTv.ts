import type { EstadoMesa, Prepago, TiempoPrevio, TipoMesa } from "../../pages/billar/tipos";
import type { MenuPublicoApi } from "../../types/menuDigital";
import type { PantallaTicketsApi } from "../../types/tickets";

/**
 * Cliente de la TV pública del billar (`GET /publico/billar/salon/:llave`),
 * sin sesión.
 *
 * Va aparte de `lib/api.ts` por lo mismo que la reserva (apiReserva.ts): aquel
 * cliente agrega el token de la sesión guardada, la cierra ante un 401 y corta
 * por licencia ante un 403. En un televisor del salón nada de eso aplica, y
 * si esa compu tiene además una sesión abierta, la TV no la puede tocar.
 */

const BASE = import.meta.env.VITE_API_URL || "/api";
/** Más corto que el de la app: la TV vuelve a preguntar sola enseguida. */
const TIMEOUT_MS = 15_000;

/** Una mesa como la manda el backend a la TV: sin ids internos, sin cliente y sin montos. */
export interface MesaTvApi {
  numero: number;
  alias?: string;
  tipo: string;
  tarifaPropia?: number;
  estado: EstadoMesa;
  /** Sólo la hora: el nombre de quién reservó no sale de la caja. */
  reserva?: { hora: number };
  sesion?: {
    start: number;
    pausedAt: number | null;
    /** Desde cuándo está en pausa de verdad (backend del 18-oct; sin él, `pausedAt`). */
    pausaDesde?: number;
    pausedTotal: number;
    prepago: Prepago | null;
    prev: TiempoPrevio | null;
    consumos: never[];
    pagos: never[];
  };
}

export interface SalonPublicoApi {
  negocio: string;
  /** "BOB", "USD", "PEN". Opcional: un backend anterior no la manda. */
  moneda?: string;
  sucursal: string;
  /** La hora del servidor: el cronómetro corre en la TV, pero contado desde acá. */
  ahora: number;
  avisos: number[];
  tipos: TipoMesa[];
  mesas: MesaTvApi[];
  /**
   * Quiénes esperan mesa, por orden de llegada: sólo el primer nombre y
   * cuántos son. Opcional: un backend anterior no lo manda.
   */
  espera?: { nombre: string; personas: number | null; desdeMs: number }[];
}

/** Una ruta pública del API (la foto de un plato, el logo) como URL de un `<img>`. */
export function urlPublica(ruta: string): string {
  return /^https?:\/\//.test(ruta) ? ruta : `${BASE}${ruta}`;
}

/** Un "no" del backend (con su status) o la falta de red (status 0). */
export class ErrorTv extends Error {
  status: number;
  constructor(mensaje: string, status: number) {
    super(mensaje);
    this.name = "ErrorTv";
    this.status = status;
  }
}

async function pedir<T>(ruta: string, cancelar?: AbortSignal, method: "GET" | "POST" = "GET"): Promise<T> {
  const corte = new AbortController();
  const alarma = setTimeout(() => corte.abort(), TIMEOUT_MS);
  const alCancelar = () => corte.abort();
  cancelar?.addEventListener("abort", alCancelar);
  let res: Response;
  try {
    // Sin cabeceras ni cuerpo: un GET o un POST simple no dispara el OPTIONS
    // previo de CORS.
    res = await fetch(`${BASE}${ruta}`, { method, signal: corte.signal, cache: "no-store" });
  } catch {
    throw new ErrorTv(
      typeof navigator !== "undefined" && navigator.onLine === false
        ? "sin internet"
        : "el servidor no responde",
      0,
    );
  } finally {
    clearTimeout(alarma);
    cancelar?.removeEventListener("abort", alCancelar);
  }
  if (!res.ok) {
    let mensaje = `error ${res.status}`;
    try {
      const cuerpo = (await res.json()) as { message?: unknown };
      if (typeof cuerpo.message === "string") mensaje = cuerpo.message;
    } catch {
      /* sin cuerpo JSON */
    }
    throw new ErrorTv(mensaje, res.status);
  }
  return res.json() as Promise<T>;
}

/** Una TV de `/tv` que espera que la conecten: el código que muestra. */
export interface TvEsperando {
  estado: "ESPERANDO";
  codigo: string;
  venceEn: number;
}

/** Una TV ya conectada: qué pantalla de las de siempre abrir, y con qué llave. */
export interface TvConectada {
  estado: "CONECTADA";
  nombre: string | null;
  muestra: "TICKETS" | "MENU";
  menu: number | null;
  sucursalId: number | null;
  llave: string;
}

export const apiTv = {
  /** Una TV recién prendida en `/tv`: su secreto (lo guarda ella) y su código. */
  televisorNuevo: () => pedir<TvEsperando & { secreto: string }>("/publico/televisores", undefined, "POST"),
  /** Qué hace la TV: esperar con su código o mostrar una pantalla. 404 = la desconectaron. */
  televisor: (secreto: string, cancelar?: AbortSignal) =>
    pedir<TvEsperando | TvConectada>(`/publico/televisores/${encodeURIComponent(secreto)}`, cancelar),
  salon: (llave: string, sucursalId?: number, cancelar?: AbortSignal) =>
    pedir<SalonPublicoApi>(
      `/publico/billar/salon/${encodeURIComponent(llave)}${sucursalId != null ? `?sucursalId=${sucursalId}` : ""}`,
      cancelar,
    ),
  /** Las TVs del menú que hay, para el selector de una TV recién enchufada. */
  menus: (llave: string, cancelar?: AbortSignal) =>
    pedir<{ negocio: string; pantallas: { numero: number; nombre: string }[] }>(
      `/publico/pantallas/${encodeURIComponent(llave)}/menu`,
      cancelar,
    ),
  /** Una TV del menú: su diseño y sus platos, con precio, foto y agotados. */
  menu: (llave: string, numero: number, sucursalId?: number, cancelar?: AbortSignal) =>
    pedir<MenuPublicoApi>(
      `/publico/pantallas/${encodeURIComponent(llave)}/menu/${numero}${sucursalId != null ? `?sucursalId=${sucursalId}` : ""}`,
      cancelar,
    ),
  /** La TV de tickets del restaurante: sólo números, sin montos ni nombres. */
  tickets: (llave: string, sucursalId?: number, cancelar?: AbortSignal) =>
    pedir<PantallaTicketsApi>(
      `/publico/pantallas/${encodeURIComponent(llave)}/tickets${sucursalId != null ? `?sucursalId=${sucursalId}` : ""}`,
      cancelar,
    ),
};
