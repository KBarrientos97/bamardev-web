import { qs, request } from "../api";
import type { CajaAbierta, ComidaInput, ComidaPersonal, ListaComidaPersonal } from "./tipos";

/**
 * Cliente de «Comida del personal» (CONTRATO-comida-personal §1.3, 10-dic).
 * Toda la regla (el stock que baja con la receta, el costo de ese momento, el
 * turno) vive en el backend; acá sólo se arman las rutas. Todo pide
 * `insumos.gestionar`: lo registra el administrador o el encargado, no el cajero.
 */

const json = (body: unknown) => ({ body: JSON.stringify(body) });

export const apiComidaPersonal = {
  /** Las cajas abiertas del local: la pantalla pregunta a cuál va sólo si hay 2 o más. */
  cajas: (sucursalId?: number | null) =>
    request<CajaAbierta[]>(`/comida-personal/cajas${qs({ sucursalId: sucursalId ?? undefined })}`),

  /** «Registrar comida del personal»: baja el stock como una venta de mesa y deja el costo de ese momento. */
  registrar: (input: ComidaInput) => request<ComidaPersonal>("/comida-personal", { method: "POST", ...json(input) }),

  /** Las comidas del período (la más nueva primero, hasta 200, anuladas incluidas) y su resumen. */
  listar: (filtro: { desde?: string; hasta?: string; sucursalId?: number | null } = {}) =>
    request<ListaComidaPersonal>(
      `/comida-personal${qs({ desde: filtro.desde, hasta: filtro.hasta, sucursalId: filtro.sucursalId ?? undefined })}`,
    ),

  /** Todo vuelve al stock. Dos veces: 409. El motivo es obligatorio (hasta 200). */
  anular: (id: number, motivo: string) =>
    request<ComidaPersonal>(`/comida-personal/${id}/anular`, { method: "POST", ...json({ motivo }) }),
};
