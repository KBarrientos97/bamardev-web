/*
 * La pantalla del QR de marcado (PLAN-MARCADO-QR §5.2), sin sesión: la tablet
 * de la sucursal se identifica con la credencial de su equipo.
 *
 * Va aparte de `lib/api.ts` por lo mismo que la TV (`publico/tv/apiTv.ts`):
 * aquel cliente agrega el token de la sesión guardada y la cierra ante un 401.
 * Si esa compu tiene además una sesión abierta (la PC con dos monitores), la
 * pantalla no la puede tocar.
 */

const BASE = import.meta.env.VITE_API_URL || "/api";
const TIMEOUT_MS = 10_000;

export interface QrVentana {
  qr: string;
  desde: number;
  hasta: number;
}

export interface EstadoPantalla {
  equipo: string;
  sucursal: string;
  negocio: { nombre: string; tipoNegocio: string | null; tema: { tokens?: unknown } | null };
  /** La hora del servidor: el QR cambia con ella, no con el reloj de la tablet. */
  ahora: number;
  ventanaS: number;
  actual: QrVentana;
  siguiente: QrVentana;
  recientes: { id: number; nombre: string; tipo: "ENTRADA" | "SALIDA"; momento: string }[];
}

/** Un "no" del backend (con su código) o la falta de red (status 0). */
export class ErrorPantalla extends Error {
  status: number;
  codigo?: string;
  constructor(mensaje: string, status: number, codigo?: string) {
    super(mensaje);
    this.name = "ErrorPantalla";
    this.status = status;
    this.codigo = codigo;
  }
}

export async function pedirEstado(credencial: string): Promise<EstadoPantalla> {
  const corte = new AbortController();
  const alarma = setTimeout(() => corte.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${BASE}/marcado/pantalla/estado`, {
      headers: { Authorization: `Bearer ${credencial}` },
      signal: corte.signal,
      cache: "no-store",
    });
  } catch {
    throw new ErrorPantalla("Sin conexión", 0);
  } finally {
    clearTimeout(alarma);
  }
  if (!res.ok) {
    let cuerpo: { message?: string; codigo?: string } = {};
    try {
      cuerpo = await res.json();
    } catch {
      /* sin cuerpo */
    }
    throw new ErrorPantalla(cuerpo.message ?? "No se pudo traer el QR", res.status, cuerpo.codigo);
  }
  return (await res.json()) as EstadoPantalla;
}

/** Los códigos con los que la pantalla deja de mostrar el QR para siempre. */
export const CODIGOS_FIN = ["EQUIPO_INVALIDO", "EQUIPO_SIN_QR", "MARCADO_APAGADO", "LICENCIA_VENCIDA", "LICENCIA_SUSPENDIDA"];

/**
 * El QR que corresponde ahora, con el reloj del servidor (`desfase` = hora del
 * servidor − hora de la tablet). Con el siguiente ya en mano, cambia justo a
 * tiempo sin esperar la red. null si los dos vencieron (la red se cortó):
 * mostrar uno vencido sólo haría fallar a quien lo escanee.
 */
export function qrVigente(
  estado: Pick<EstadoPantalla, "actual" | "siguiente">,
  ahoraLocal: number,
  desfase: number,
): { qr: string; restanMs: number; totalMs: number } | null {
  const ahora = ahoraLocal + desfase;
  for (const v of [estado.actual, estado.siguiente]) {
    if (ahora >= v.desde && ahora < v.hasta) {
      return { qr: v.qr, restanMs: v.hasta - ahora, totalMs: v.hasta - v.desde };
    }
  }
  return null;
}

/** Las marcas que todavía no se anunciaron, de la más vieja a la más nueva. */
export function nuevas<T extends { id: number }>(recientes: readonly T[], vistas: ReadonlySet<number>): T[] {
  return recientes.filter((r) => !vistas.has(r.id)).reverse();
}
