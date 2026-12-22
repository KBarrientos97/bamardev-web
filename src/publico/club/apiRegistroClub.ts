/**
 * Cliente de «Sumate al club» (`/publico/billar/club/:llave`), sin sesión: lo
 * abre un jugador desde el QR del club del billar.
 *
 * Va aparte de `lib/api.ts` por lo mismo que «Mirá tu cuenta»
 * (`publico/cuenta/apiCuenta.ts`): aquel cliente agrega el token de la sesión
 * guardada en ese navegador, la cierra ante un 401 y corta por licencia ante
 * un 403. Anotarse en un club no puede tocar la sesión de nadie.
 */

const BASE = import.meta.env.VITE_API_URL || "/api";
const TIMEOUT_MS = 15_000;

/** El billar y las reglas de su club. Nunca datos de otros clientes. */
export interface ClubPublicoApi {
  negocio: string;
  /** "BOB", "USD", "PEN". */
  moneda: string;
  activo: boolean;
  metaHoras: number;
  premioBs: number;
  /** 1 = lunes … 7 = domingo. */
  diasCanje: number[];
  /** null = la recompensa no vence. */
  venceDias: number | null;
}

/** Un "no" del backend (con su status y su mensaje) o la falta de red (status 0). */
export class ErrorClub extends Error {
  status: number;
  codigo?: string;
  constructor(mensaje: string, status: number, codigo?: string) {
    super(mensaje);
    this.name = "ErrorClub";
    this.status = status;
    this.codigo = codigo;
  }
}

async function pedir(url: string, init: RequestInit): Promise<Response> {
  const corte = new AbortController();
  const alarma = setTimeout(() => corte.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: corte.signal, cache: "no-store" });
  } catch {
    throw new ErrorClub(
      typeof navigator !== "undefined" && navigator.onLine === false
        ? "No hay internet. Revisá tu conexión y probá de nuevo."
        : "No se pudo conectar. Probá de nuevo en un ratito.",
      0,
    );
  } finally {
    clearTimeout(alarma);
  }
}

/** El mensaje que manda el backend (`message`, texto o lista), o uno de repuesto. */
async function errorDe(res: Response): Promise<ErrorClub> {
  let mensaje = "";
  let codigo: string | undefined;
  try {
    const b = (await res.json()) as { message?: unknown; codigo?: unknown };
    if (typeof b.message === "string") mensaje = b.message;
    else if (Array.isArray(b.message) && typeof b.message[0] === "string") mensaje = b.message[0];
    if (typeof b.codigo === "string") codigo = b.codigo;
  } catch {
    // Sin cuerpo legible: queda el de repuesto.
  }
  if (res.status === 429 && !mensaje) mensaje = "Muchos intentos seguidos. Esperá un minuto y probá de nuevo.";
  return new ErrorClub(mensaje || "No se pudo anotar. Probá de nuevo.", res.status, codigo);
}

export async function verClub(llave: string): Promise<ClubPublicoApi> {
  // Sin cabeceras: un GET simple no dispara el OPTIONS previo de CORS.
  const res = await pedir(`${BASE}/publico/billar/club/${encodeURIComponent(llave)}`, {});
  if (!res.ok) throw await errorDe(res);
  return res.json() as Promise<ClubPublicoApi>;
}

export async function anotarme(
  llave: string,
  datos: { nombre: string; celular: string },
): Promise<{ ok: true; nombre: string }> {
  const res = await pedir(`${BASE}/publico/billar/club/${encodeURIComponent(llave)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(datos),
  });
  if (!res.ok) throw await errorDe(res);
  return res.json() as Promise<{ ok: true; nombre: string }>;
}
