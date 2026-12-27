import { qs, request } from "../api";

/*
 * Traspaso de productos entre sucursales (27-dic-2026, rubros con agenda): el
 * dueño, el encargado o la recepción mandan a otra sucursal lo que allá falta.
 * El movimiento es una TRANSFERENCIA de inventario ya aplicada: baja en una y
 * sube en la otra en el momento. Ninguna respuesta trae costos.
 */

export interface SucursalTraspaso {
  id: number;
  nombre: string;
  esPrincipal: boolean;
}

export interface SucursalesTraspaso {
  /** La sucursal de la que saca quien pertenece a una; `null` = elige. */
  origenFijo: number | null;
  sucursales: SucursalTraspaso[];
}

export interface ProductoTraspaso {
  id: number;
  nombre: string;
  codBarra: string | null;
  icono: string | null;
  esInsumo: boolean;
  categoria: string | null;
  unidad: string | null;
  stockOrigen: number;
  stockDestino: number;
  /** El mínimo en la sucursal que recibe. 0 = no tiene. */
  minimo: number;
  /** Se terminó allá, o llegó a su mínimo. */
  falta: boolean;
  /** Cuánto conviene mandar. 0 = no hace falta o no hay de dónde. */
  sugerido: number;
}

export interface ProductosTraspaso {
  /** Sin control de stock el número no es un conteo y no pone tope. */
  controlaStock: boolean;
  productos: ProductoTraspaso[];
}

export interface LineaTraspaso {
  productoId: number;
  nombre: string;
  unidad: string | null;
  cantidad: number;
}

export interface Traspaso {
  id: number;
  fecha: string;
  estado: "PENDIENTE" | "APROBADO" | "ANULADO";
  nota: string | null;
  origen: { id: number; nombre: string };
  destino: { id: number; nombre: string } | null;
  usuario: string | null;
  lineas: LineaTraspaso[];
}

export interface NuevoTraspaso {
  origenId: number;
  destinoId: number;
  lineas: { productoId: number; cantidad: number }[];
  nota?: string | null;
  clienteRequestId: string;
}

export const apiTraspasos = {
  sucursales: () => request<SucursalesTraspaso>("/traspasos/sucursales"),
  productos: (origenId: number, destinoId: number) =>
    request<ProductosTraspaso>(`/traspasos/productos${qs({ origenId, destinoId })}`),
  historial: () => request<Traspaso[]>("/traspasos"),
  crear: (input: NuevoTraspaso) =>
    request<Traspaso>("/traspasos", { method: "POST", body: JSON.stringify(input) }),
};
