import type { PartesInsumo } from "../../types";
import type { MedidaRenglon } from "./tipos";

/**
 * Lo que viaja con el backend para los preparados y la producción
 * (CONTRATO-produccion-mermas §3.3 y §3.4, 29-nov). Los nombres de campo son
 * los del backend.
 *
 * Un **preparado** es lo que la cocina deja listo con sus insumos antes de
 * vender (el pollo marinado, la llajua, el silpancho empanizado): un insumo
 * que no se compra, con su receta y su stock. Una **producción** es «hoy
 * preparé 30»: descuenta los insumos de la receta y suma lo preparado.
 *
 * Toda la plata llega en `null` a quien no tiene `costos.ver`.
 */

/** Un renglón de la receta de un preparado: un insumo (o otro preparado), en porciones o en cantidad. */
export interface LineaPreparado {
  insumoId: number;
  nombre: string;
  /** La unidad base del insumo: «Kilogramo», «Litro», «Unidad»… */
  unidad: string | null;
  /** El insumo es a su vez un preparado. */
  sePrepara: boolean;
  /** Por porciones del insumo; null si va por cantidad. */
  porciones: number | null;
  /** Por cantidad, en la unidad base del insumo; null si va por porciones. */
  cantidad: number | null;
  porcionNombre: string | null;
  rindeCantidad: number | null;
  rindePorciones: number | null;
  /** Lo que cuesta la unidad base del insumo. Null sin `costos.ver` o sin compras. */
  costoBase: number | null;
  /** Lo que cuesta el renglón. Null sin `costos.ver` o sin compras. */
  costo: number | null;
}

/** Un preparado de `GET /produccion/preparados` (y lo que devuelve el `PUT` de su receta). */
export interface Preparado {
  id: number;
  nombre: string;
  categoriaId: number | null;
  /** Su unidad base: «Unidad», «Kilogramo», «Litro». */
  unidad: string | null;
  /** En su unidad base, de la sucursal pedida. Puede ser negativo. */
  stock: number;
  /**
   * «Avisarme cuando queden menos de…» (2-dic), en su unidad base; 0 = sin
   * aviso. Opcional: un backend anterior no lo manda.
   */
  minimo?: number;
  porcionNombre: string | null;
  rindeCantidad: number | null;
  rindePorciones: number | null;
  /** Para cuántas porciones alcanza su stock; null sin rinde. */
  porciones: number | null;
  /** «Lo cuento» (true) / «lo estimo» (false). */
  seCuenta: boolean;
  partes: PartesInsumo | null;
  /** Cuánto sale con UNA vez su receta (`preparaRinde`), en su unidad base; null si todavía no tiene receta. */
  rinde: number | null;
  /** Lo que cuesta su unidad base (sale de su receta). Null sin `costos.ver`. */
  costo: number | null;
  /** En cuántas recetas (de platos o de otros preparados) aparece. */
  enPlatos: number;
  /** Los insumos de su receta que todavía no tienen costo. */
  sinCosto: string[];
  lineas: LineaPreparado[];
}

/** Lo que hay de un insumo que lleva algún preparado («hay 50»). */
export interface StockDeInsumo {
  id: number;
  nombre: string;
  unidad: string | null;
  stock: number;
  /**
   * «Lo cuento» (true) / «lo estimo» (false). Opcional: un backend anterior no
   * lo manda y se trata como «lo cuento» (no cambia nada).
   */
  seCuenta?: boolean;
}

/** `GET /produccion/preparados`. */
export interface ListaPreparados {
  preparados: Preparado[];
  /** El stock de cada insumo que lleva algún preparado (también de los preparados que van dentro de otro). */
  insumos: StockDeInsumo[];
}

/** Un renglón como se manda al guardar la receta de un preparado: `porciones` o `cantidad`, nunca las dos. */
export type LineaRecetaPreparadoInput = { insumoId: number } & MedidaRenglon;

/** `PUT /produccion/preparados/:id/receta`: reemplaza la receta entera. */
export interface RecetaPreparadoInput {
  /** Cuánto sale con esta receta, en la unidad base del preparado. */
  rinde: number;
  lineas: LineaRecetaPreparadoInput[];
}

/** `POST /produccion`: «hoy preparé esto». */
export interface ProducirInput {
  /** El de quien prepara si no viene (las mismas reglas de sucursal que un movimiento). */
  almacenId?: number;
  nota?: string;
  /** El mismo dos veces devuelve la producción ya hecha: un doble toque no prepara dos veces. */
  clienteRequestId: string;
  lineas: { preparadoId: number; cantidad: number }[];
}

export type EstadoProduccion = "HECHA" | "ANULADA";

/** Una producción de `GET /produccion` (y lo que devuelven `POST /produccion` y anular). */
export interface Produccion {
  id: number;
  /** ISO. */
  fecha: string;
  estado: EstadoProduccion;
  nota: string | null;
  /** Quién la hizo; null si ya no se sabe. */
  usuario: string | null;
  almacen: { id: number; nombre: string } | null;
  /** Lo preparado, en la unidad base de cada preparado. */
  lineas: { preparadoId: number; nombre: string; unidad: string | null; cantidad: number }[];
  /** Lo usado de cada insumo, en total, en su unidad base. */
  usados: { insumoId: number; nombre: string; unidad: string | null; cantidad: number }[];
  /** Σ consumo × su costo, a centavos. Null sin `costos.ver`. */
  costo: number | null;
}

/** `GET /produccion`. */
export interface ListaProducciones {
  producciones: Produccion[];
}
