import { ApiError, request, tokenStore } from "../api";

const BASE_API = import.meta.env.VITE_API_URL || "/api";
import type { Cita, EstadoAnticipoCita, ResolucionAnticipo } from "./tiposAgenda";

/**
 * Lo del negocio en la reserva online (PLAN-AGENDA-BELLEZA §8.3 y §8.9): la
 * bandeja de solicitudes (A9), su contador para el menú y qué se publica.
 * Pasa por el `request` de siempre (token, sesión vencida, licencia).
 */

/**
 * El anticipo por QR que pagó el cliente al reservar (17-dic-2026): cuánto y
 * si mandó la foto del comprobante (la imagen se pide aparte, con la sesión).
 */
export interface AnticipoSolicitud {
  monto: number;
  pct: number;
  estado: EstadoAnticipoCita;
  conComprobante: boolean;
  subidoEn: string | null;
}

/**
 * Una cita de la bandeja: la del contrato más cuándo vence si nadie responde.
 * Sin el `anticipo` del detalle (Omit): la bandeja trae el suyo, con el %
 * y el comprobante, y las dos formas juntas en una intersección se pisan.
 */
export type CitaSolicitud = Omit<Cita, "anticipo"> & { venceEn: string | null; anticipo?: AnticipoSolicitud | null };

/** Un anticipo que espera que el negocio decida (`GET agenda/anticipos/por-resolver`). */
export interface AnticipoPorResolver {
  citaId: number;
  cliente: string;
  inicio: string | null;
  monto: number;
  resolucion: ResolucionAnticipo | null;
}

export interface BandejaSolicitudes {
  /** SOLICITADAS por aprobar, las más próximas primero. */
  solicitudes: CitaSolicitud[];
  /** Online que entraron solas (modo automático) y nadie miró todavía. */
  nuevas: CitaSolicitud[];
  contador: ContadorSolicitudes;
}

export interface ContadorSolicitudes {
  pendientes: number;
  nuevas: number;
}

export interface SucursalReservas {
  id: number;
  nombre: string;
  direccion: string | null;
  telefono: string | null;
  publicaReservas: boolean;
  slugReservas: string | null;
}

export interface ConfigReservaOnline {
  /** null: el negocio no tiene subdominio (no se puede armar el enlace). */
  subdominio: string | null;
  negocio: string;
  /** El negocio tiene la feature `reserva_online` (se prende desde el panel). */
  habilitada: boolean;
  modoConfirmacion: "MANUAL" | "AUTOMATICA" | "AUTOMATICA_CONOCIDOS" | "ANTICIPO_QR";
  serviciosPublicados: number;
  profesionalesPublicados: number;
  sucursales: SucursalReservas[];
}

const json = (cuerpo: unknown) => JSON.stringify(cuerpo);
const conSucursal = (sucursalId?: number | null) => (sucursalId != null ? `?sucursalId=${sucursalId}` : "");

export const apiReservaOnline = {
  bandeja: (sucursalId?: number | null) =>
    request<BandejaSolicitudes>(`/agenda/solicitudes${conSucursal(sucursalId)}`),
  contador: (sucursalId?: number | null) =>
    request<ContadorSolicitudes>(`/agenda/solicitudes/contador${conSucursal(sucursalId)}`),
  aprobar: (id: number) => request<CitaSolicitud>(`/agenda/solicitudes/${id}/aprobar`, { method: "POST" }),
  rechazar: (id: number, motivo?: string) =>
    request<CitaSolicitud>(`/agenda/solicitudes/${id}/rechazar`, {
      method: "POST",
      body: json(motivo ? { motivo } : {}),
    }),
  revisar: (id: number) => request<CitaSolicitud>(`/agenda/solicitudes/${id}/revisar`, { method: "POST" }),
  /** Los anticipos de citas que no se hicieron y esperan la decisión del negocio. */
  anticiposPorResolver: () => request<AnticipoPorResolver[]>("/agenda/anticipos/por-resolver"),
  /** El comprobante del anticipo como URL de objeto (con la sesión). El que la pide la libera. */
  async comprobanteComoUrl(id: number): Promise<string> {
    const token = tokenStore.get();
    const res = await fetch(`${BASE_API}/agenda/solicitudes/${id}/comprobante`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new ApiError("No se pudo cargar el comprobante", res.status);
    return URL.createObjectURL(await res.blob());
  },

  configuracion: () => request<ConfigReservaOnline>("/agenda/reserva-online"),
  publicarSucursal: (id: number, cambios: { publicaReservas?: boolean; slugReservas?: string | null }) =>
    request<SucursalReservas>(`/agenda/reserva-online/sucursales/${id}`, {
      method: "PATCH",
      body: json(cambios),
    }),
};

/**
 * El enlace público de reservas del negocio (PLAN-DESARROLLO-BELLEZA §11:
 * vive en la misma app, `…/r/<subdominio>`). Con sucursal, va directo a ella.
 */
export function enlaceReservas(subdominio: string, sucursalSlug?: string | null, origen = window.location.origin) {
  return `${origen}/r/${subdominio}${sucursalSlug ? `/reservar/${sucursalSlug}` : ""}`;
}
