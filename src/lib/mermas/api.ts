import { qs, request } from "../api";
import type { ArticuloMerma, ListaMermas, Merma, MermaInput } from "./tipos";

/**
 * Cliente de las mermas del restaurante (CONTRATO-produccion-mermas §4.1).
 * Pasa por el mismo `request` que el resto de la app; acá sólo se arman las
 * rutas. Toda la regla (el stock que baja, el costo de ese momento, la
 * bitácora) vive en el backend; con las recetas apagadas cada ruta responde
 * 400. Todo pide `insumos.gestionar`.
 */

const json = (body: unknown) => ({ body: JSON.stringify(body) });

export const apiMermas = {
  /** Lo que se puede dar de merma, con su stock (de la sucursal pedida; sin ella, el criterio de `GET /insumos`). */
  articulos: (sucursalId?: number | null) =>
    request<ArticuloMerma[]>(`/mermas/articulos${qs({ sucursalId: sucursalId ?? undefined })}`),

  /** «Registrar merma»: baja el stock y deja el costo de ese momento. */
  registrar: (input: MermaInput) => request<Merma>("/mermas", { method: "POST", ...json(input) }),

  /**
   * Las mermas del período (de la más nueva a la más vieja, hasta 200) y su
   * resumen. `desde` y `hasta` son días `AAAA-MM-DD` del negocio, los dos
   * incluidos; sin fechas, los últimos 7 días.
   */
  listar: (filtro: { desde?: string; hasta?: string; sucursalId?: number | null } = {}) =>
    request<ListaMermas>(
      `/mermas${qs({ desde: filtro.desde, hasta: filtro.hasta, sucursalId: filtro.sucursalId ?? undefined })}`,
    ),

  /** Lo perdido vuelve al stock. Dos veces: 400 «Esta merma ya está anulada». */
  anular: (id: number) => request<Merma>(`/mermas/${id}/anular`, { method: "POST", ...json({}) }),
};
