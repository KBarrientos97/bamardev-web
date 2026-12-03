import { qs, request } from "../api";
import type { AporteInput, DetalleDelDia, ListaDiaADia, ListaMetas, MetaAhorro, MetaInput } from "./tipos";

/**
 * Cliente de «Día a día» y las metas de ahorro (CONTRATO-dia-a-dia-tablero-movil-2dic
 * §3.1 a §3.3). Pasa por el mismo `request` que el resto de la app; acá sólo
 * se arman las rutas. Toda la cuenta vive en el backend.
 */

const json = (body: unknown) => ({ body: JSON.stringify(body) });

/** `sucursalId` sólo si hay uno: sin él, el negocio entero (o el local de quien es de un local). */
const deSucursal = (sucursalId?: number | null) => sucursalId ?? undefined;

export const apiDiaADia = {
  /**
   * Los días del rango (`AAAA-MM-DD` del negocio, los dos incluidos), sus
   * totales y el promedio por día. Sin fechas, los últimos 7 con hoy.
   */
  dias: (filtro: { desde?: string; hasta?: string; sucursalId?: number | null } = {}) =>
    request<ListaDiaADia>(
      `/dia-a-dia${qs({ desde: filtro.desde, hasta: filtro.hasta, sucursalId: deSucursal(filtro.sucursalId) })}`,
    ),

  /** Un día (sin fecha, hoy): sus cifras, lo que salió por categoría y cada compra y cada gasto. */
  detalle: (filtro: { fecha?: string | null; sucursalId?: number | null } = {}) =>
    request<DetalleDelDia>(
      `/dia-a-dia/detalle${qs({ fecha: filtro.fecha ?? undefined, sucursalId: deSucursal(filtro.sucursalId) })}`,
    ),
};

export const apiMetas = {
  /** El ritmo, lo que hay que guardar por día y las metas (del negocio entero, sin sucursal). */
  listar: () => request<ListaMetas>("/metas-ahorro"),

  /** «Nueva meta». Devuelve la meta. */
  crear: (input: MetaInput) => request<MetaAhorro>("/metas-ahorro", { method: "POST", ...json(input) }),

  /** «Editar»: sólo lo que cambió (`fechaLimite: null` le saca la fecha). Devuelve la meta. */
  editar: (id: number, cambios: Partial<MetaInput>) =>
    request<MetaAhorro>(`/metas-ahorro/${id}`, { method: "PATCH", ...json(cambios) }),

  /** «Eliminar» (baja lógica; sus aportes dejan de verse). */
  eliminar: (id: number) => request<{ mensaje: string }>(`/metas-ahorro/${id}`, { method: "DELETE" }),

  /** «Guardé plata»: es una libreta, no mueve la caja. Devuelve la meta. */
  aportar: (id: number, input: AporteInput) =>
    request<MetaAhorro>(`/metas-ahorro/${id}/aportes`, { method: "POST", ...json(input) }),

  /** «Quitar» un aporte. Devuelve la meta. */
  quitarAporte: (id: number, aporteId: number) =>
    request<MetaAhorro>(`/metas-ahorro/${id}/aportes/${aporteId}`, { method: "DELETE" }),
};
