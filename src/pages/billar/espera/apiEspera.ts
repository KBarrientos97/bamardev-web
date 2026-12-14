import { request } from "../../../lib/api";
import type { Espera } from "./ListaEspera.datos";

/**
 * Las rutas de la lista de espera del salón (`/billar/espera`, `billar.operar`).
 * Van aparte de `api.ts` del billar para no engordar un archivo que tocan
 * varias tandas a la vez.
 */

const deSucursal = (sucursalId?: number | null) => (sucursalId != null ? `?sucursalId=${sucursalId}` : "");

export interface EsperaNueva {
  sucursalId?: number | null;
  nombre: string;
  telefono?: string;
  personas?: number;
  tipoCodigo?: string;
  nota?: string;
}

export const apiEspera = {
  listar: (sucursalId?: number | null) => request<Espera[]>(`/billar/espera${deSucursal(sucursalId)}`),
  anotar: (cuerpo: EsperaNueva) => {
    const { sucursalId, ...resto } = cuerpo;
    return request<Espera>("/billar/espera", {
      method: "POST",
      body: JSON.stringify({ ...resto, ...(sucursalId != null ? { sucursalId } : {}) }),
    });
  },
  cerrar: (id: number, estado: "ATENDIDO" | "SE_FUE", mesaId?: number) =>
    request<{ id: number; estado: string }>(`/billar/espera/${id}/cerrar`, {
      method: "POST",
      body: JSON.stringify({ estado, ...(mesaId != null ? { mesaId } : {}) }),
    }),
};
