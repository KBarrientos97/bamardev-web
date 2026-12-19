/**
 * Lo que viaja con el backend para las mermas del restaurante
 * (CONTRATO-produccion-mermas §4.1, 29-nov). Los nombres de campo son los del
 * backend. Toda la plata llega en `null` a quien no tiene `costos.ver`.
 *
 * No es el reporte de mermas de la farmacia (`ReporteMermas` en `types.ts`):
 * eso es otra cosa, de otro rubro.
 */

/** Por qué se perdió (el CHECK de la tabla). */
export type MotivoMerma = "VENCIDO" | "DANADO" | "PREPARACION" | "ACCIDENTE" | "PERSONAL" | "OTRO";

/** Algo que se puede dar de merma, de `GET /mermas/articulos`: un insumo (también un preparado) o un artículo con stock. */
export interface ArticuloMerma {
  id: number;
  nombre: string;
  /** Su unidad base: «Kilogramo», «Litro», «Unidad» u otra. */
  unidad: string | null;
  esInsumo: boolean;
  /** Un preparado (con «Preparaciones y producción» prendido; apagado viene en false). */
  sePrepara: boolean;
  /** En su unidad base, de la sucursal pedida. Puede ser negativo. */
  stock: number;
  porcionNombre: string | null;
  rindeCantidad: number | null;
  rindePorciones: number | null;
  /** Lo que cuesta su unidad base. Null sin `costos.ver`. */
  costo: number | null;
  /** «Sólo registro la compra» (17-dic): ya se contó como gasto al comprarlo; no se da de merma. Opcional: un backend anterior no lo manda. */
  gastoAlComprar?: boolean;
}

/** `POST /mermas`: lo que se perdió, cuánto y por qué. */
export interface MermaInput {
  productoId: number;
  /** En la unidad base del producto (> 0, 3 decimales como mucho). */
  cantidad: number;
  /** Informativo: si se cargó en porciones («3 presas»). */
  porciones?: number;
  motivo: MotivoMerma;
  /** Obligatoria con «Otro». */
  nota?: string;
  /** El de quien la carga si no viene (las mismas reglas de sucursal que un movimiento). */
  almacenId?: number;
  /** La misma dos veces devuelve la merma que ya entró: un doble toque no descuenta dos veces. */
  clienteRequestId: string;
}

/** Una merma de `GET /mermas` (y lo que devuelven registrar y anular). */
export interface Merma {
  id: number;
  /** ISO. */
  fecha: string;
  producto: { id: number; nombre: string; unidad: string | null };
  /** En la unidad base del producto. */
  cantidad: number;
  /** Si se cargó en porciones; null si no. */
  porciones: number | null;
  /** Cómo se llama la porción («presa»), sólo si se cargó en porciones. */
  porcionNombre: string | null;
  /** Uno de `MotivoMerma` (un backend más nuevo podría mandar otro). */
  motivo: string;
  nota: string | null;
  almacen: { id: number; nombre: string } | null;
  /** Quién la cargó; null si ya no se sabe. */
  usuario: string | null;
  /** `round2(cantidad × costo de ese momento)`. Null sin `costos.ver`. */
  costo: number | null;
  anulada: boolean;
}

/** El resumen del período, ya calculado por el backend (las anuladas no cuentan). */
export interface ResumenMermas {
  veces: number;
  /** Null sin `costos.ver`. */
  costo: number | null;
  /** De mayor a menor costo; sin `costos.ver`, de más a menos veces. */
  porMotivo: { motivo: string; veces: number; costo: number | null }[];
}

/** `GET /mermas`. */
export interface ListaMermas {
  mermas: Merma[];
  resumen: ResumenMermas;
}
