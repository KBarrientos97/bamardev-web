import { qs, request } from "../api";
import type { ParaReponer } from "./tipos";

/**
 * Cliente de «Para reponer» (CONTRATO-dia-a-dia-tablero-movil-2dic §3.4). Pide
 * `dashboard.ver` o `insumos.gestionar`; con las recetas apagadas no es 400:
 * responde `activo: false` y las listas vacías.
 */
export const apiReponer = {
  /** El stock de la sucursal mirada (sin ella, el criterio de `GET /insumos`). */
  listar: (sucursalId?: number | null) => request<ParaReponer>(`/reponer${qs({ sucursalId: sucursalId ?? undefined })}`),
};
