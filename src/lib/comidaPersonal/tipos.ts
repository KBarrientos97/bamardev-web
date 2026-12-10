import type { Armado } from "../../types";

/**
 * Lo que viaja con el backend para «Comida del personal» (CONTRATO-comida-personal
 * §1, 10-dic). Los nombres de campo son los del backend. Los Bs llegan en `null`
 * a quien no tiene `costos.ver`.
 *
 * No es una merma (producto dañado) ni una venta: es lo que comió el personal,
 * con el motor de descuento de una venta de mesa. Tampoco es la «cena del
 * personal» del billar (`cenasPersonal`), que es plata que sale de la caja.
 */

/** Una caja abierta del local, de `GET /comida-personal/cajas`. */
export interface CajaAbierta {
  id: number;
  cajero: string;
  /** ISO. */
  abiertaEn: string;
}

/** Una línea de `POST /comida-personal`. */
export interface LineaComidaInput {
  productoId: number;
  /** Más de 0, hasta 999 y 3 decimales como mucho. */
  cantidad: number;
  /** Las presas y la guarnición, como en una venta (`Armado`). Sin esto, el plato de siempre. */
  armado?: Armado;
}

/** `POST /comida-personal`. */
export interface ComidaInput {
  /** El mismo por intento de guardado: el reintento devuelve la comida que ya entró, sin descontar dos veces. */
  clienteRequestId: string;
  sucursalId?: number;
  /** Sin esto el servidor toma la única caja abierta del local (con 2 o más, 400 «Elegí a qué turno va»). */
  cajaId?: number | null;
  /** «¿Para quién?»: texto libre, hasta 80. */
  para?: string;
  nota?: string;
  lineas: LineaComidaInput[];
}

export interface LineaComida {
  productoId: number | null;
  nombre: string;
  cantidad: number;
  /** «sin arroz · pierna». */
  armadoTexto: string | null;
  /** Null sin `costos.ver`. */
  costo: number | null;
}

/** Una comida (la forma de §1.4). */
export interface ComidaPersonal {
  id: number;
  /** ISO. */
  fecha: string;
  para: string | null;
  nota: string | null;
  /** Quién la cargó; null si ya no se sabe. */
  registradoPor: string | null;
  sucursal: { id: number; nombre: string };
  /** El turno al que va; null si no había caja abierta. */
  caja: { id: number; cajero: string } | null;
  /** Null sin `costos.ver`. */
  costo: number | null;
  /** Alguna línea dejó el stock en negativo (la comida ya se comió: no se frena). */
  sinStock: boolean;
  anulada: boolean;
  anuladaEn: string | null;
  motivoAnulacion: string | null;
  lineas: LineaComida[];
}

export interface ResumenComida {
  /** Las no anuladas. */
  veces: number;
  /** Suma de las cantidades de las no anuladas. */
  platos: number;
  /** Null sin `costos.ver`. */
  costo: number | null;
  /** El producto con más cantidad («Broaster económico»). */
  masSeguido: string | null;
}

/** `GET /comida-personal`. */
export interface ListaComidaPersonal {
  comidas: ComidaPersonal[];
  resumen: ResumenComida;
}
