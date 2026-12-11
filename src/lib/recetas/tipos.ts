import type { PartesInsumo } from "../../types";

/**
 * Lo que viaja con el backend para la receta del plato y el tablero «Costos de
 * platos» (CONTRATO-recetas-plato §2.3 y §2.5). Los nombres de campo son los
 * del backend.
 *
 * Toda la plata llega en `null` a quien no tiene `costos.ver`: la pantalla no
 * dibuja costo ni ganancia en ese caso (un «Bs 0,00» se leería como que no
 * cuesta nada).
 *
 * «Receta» a secas ya es la receta médica de la farmacia
 * (`DetalleVentaInput.receta`): lo de acá es la receta del PLATO.
 */

/**
 * Dónde va cada renglón:
 *  · FIJO: lo que lleva siempre (aceite, gas, salsas, la bandeja);
 *  · GUARNICION: sale completa en cada venta, el cliente puede quitar una o
 *    pedirla «puro»;
 *  · PRESA: las presas del pollo (a lo sumo un renglón por plato);
 *  · LLEVAR: «Sólo para llevar» (bandejas, bolsas, sachets): se descuenta sólo
 *    cuando el plato sale para llevar y no entra en el costo del plato de mesa
 *    (CONTRATO-para-llevar §1).
 */
export type GrupoReceta = "FIJO" | "GUARNICION" | "PRESA" | "LLEVAR";

/** Un renglón de la receta, como lo devuelve `GET /recetas-plato/:platoId`. */
export interface LineaRecetaPlato {
  insumoId: number;
  nombre: string;
  grupo: GrupoReceta;
  /**
   * Cuántas porciones del insumo lleva un plato (hasta 3 decimales). Null si el
   * renglón va por cantidad (CONTRATO-produccion-mermas §2, 29-nov).
   */
  porciones: number | null;
  /**
   * Por cantidad: cuánto lleva, en la unidad BASE del insumo (0,15 son 150 g
   * de un insumo que va en kilos). Null si va por porciones; un backend de
   * antes del 29-nov no lo manda (todo va por porciones).
   */
  cantidad?: number | null;
  /** Lo que cuesta la unidad base del insumo (su `costo`). Null sin `costos.ver` o sin compras. */
  costoBase?: number | null;
  /** Sólo en la guarnición: se puede pedir «puro» (pura papa). */
  puro: boolean;
  /** Cómo se llama lo que sirve el insumo, en singular: «porción», «presa»… */
  porcionNombre: string | null;
  /**
   * La unidad base del insumo (Kilogramo, Litro, Unidad) y su rinde («con 1 kilo
   * sirvo 12 porciones»), para decir cuánto es en el plato («3 porciones = 250
   * g»). No son plata: llegan también sin `costos.ver`. Opcionales: un backend
   * de antes del 28-nov no los manda y esa línea no se dibuja.
   */
  unidad?: string | null;
  rindeCantidad?: number | null;
  rindePorciones?: number | null;
  partes: PartesInsumo | null;
  /** «Lo cuento» (true) / «lo estimo» (false). */
  seCuenta: boolean;
  /** Lo que cuesta una porción, sin redondear. Null sin `costos.ver` o sin compras. */
  costoPorcion: number | null;
  /**
   * `round2(costoPorcion × porciones)`, o `round2(costoBase × cantidad)` si va
   * por cantidad. Null sin `costos.ver` o sin compras.
   */
  costo: number | null;
}

/** `GET /recetas-plato/:platoId` (y lo que devuelve el `PUT`). */
export interface RecetaPlato {
  platoId: number;
  nombre: string;
  /** El precio de venta; null si quien pregunta no ve los precios. */
  precio: number | null;
  conReceta: boolean;
  lineas: LineaRecetaPlato[];
  /** Con la guarnición completa: la suma de los renglones ya redondeados. */
  costo: number | null;
  costoMinimo: number | null;
  costoMaximo: number | null;
  /**
   * Lo que suman los empaques de «Sólo para llevar»; null sin renglones LLEVAR
   * o sin `costos.ver`. Opcional: un backend de antes del 4-dic no lo manda.
   */
  costoLlevar?: number | null;
  /**
   * La receta sólo tiene empaques: el costo del plato no sale de ella, es el que
   * se cargó en el artículo y se sigue editando ahí (5-dic). Opcionales los dos:
   * un backend de antes no los manda.
   */
  costoAMano?: boolean;
  /** Lo que dice la ficha del plato; null sin `costos.ver`. */
  costoFicha?: number | null;
  /** Para cuántos platos alcanza el stock de lo que se cuenta; null si nada se cuenta. Puede ser ≤ 0. */
  alcanza: number | null;
  /** El insumo que limita `alcanza`. */
  limite: string | null;
  /** Los insumos de la receta que todavía no tienen costo (no entran en la cuenta). */
  sinCosto: string[];
}

/**
 * Cómo se mide un renglón al guardarlo: en porciones del insumo O en cantidad
 * (en su unidad base), nunca las dos. El campo que no se usa no viaja: el
 * cuerpo de una receta por porciones es el mismo de siempre.
 */
export type MedidaRenglon = { porciones: number; cantidad?: undefined } | { cantidad: number; porciones?: undefined };

/** Un renglón como se manda al guardar. */
export type LineaRecetaInput = {
  insumoId: number;
  grupo: GrupoReceta;
  puro: boolean;
} & MedidaRenglon;

/**
 * `PUT /recetas-plato/:platoId`: reemplaza la receta entera. Con `conReceta:
 * false` guarda los renglones pero el plato vuelve a ser un Elaborado común
 * (el costo queda como estaba).
 */
export interface GuardarRecetaInput {
  conReceta: boolean;
  lineas: LineaRecetaInput[];
}

/** `GET /recetas-plato/insumos`: los insumos vigentes para armar recetas, por nombre. */
export interface InsumoReceta {
  id: number;
  nombre: string;
  /** La unidad base del insumo (Kilogramo, Litro, Unidad). */
  unidad: string | null;
  porcionNombre: string | null;
  /**
   * El rinde: «con `rindeCantidad` (en la unidad base) sirvo `rindePorciones`».
   * No es plata: llega también sin `costos.ver`. Opcional: un backend de antes
   * del 28-nov no lo manda (la pantalla no dice el equivalente).
   */
  rindeCantidad?: number | null;
  rindePorciones?: number | null;
  /**
   * Tiene su rinde completo: entra en una receta por porciones. Sin rinde entra
   * igual, medido en su unidad exacta (gramos, ml, unidades; 29-nov).
   */
  configurado: boolean;
  seCuenta: boolean;
  partes: PartesInsumo | null;
  /** Null sin `costos.ver`, sin compras o sin rinde. */
  costoPorcion: number | null;
  /** Lo que cuesta su unidad base (su `costo`): el de un renglón por cantidad. Null sin `costos.ver` o sin compras. */
  costoBase?: number | null;
  /**
   * Es un preparado (29-nov): «Agregar un insumo» lo marca. Sólo viaja con
   * «Preparaciones y producción» prendido.
   */
  sePrepara?: boolean;
  /**
   * Sólo en un preparado: los ids de los insumos de SU receta (un nivel), para
   * avisar si un plato lleva el mismo insumo suelto y dentro del preparado (se
   * descontaría dos veces, §3.6). Apagado, no viaja.
   */
  lleva?: number[];
}

/** Un plato cuyo costo cambió desde la última vez que se miró. */
export interface AvisoPlato {
  id: number;
  nombre: string;
  /** Lo que costaba al empezar la ventana del aviso. */
  antes: number;
  ahora: number;
  precio: number | null;
}

/** Un insumo que movió el costo de esos platos (una compra o un cambio de rinde). */
export interface CausaAviso {
  insumoId: number;
  nombre: string;
  compraUnidad: string | null;
  compraContenido: number | null;
  /** La unidad base: los costos van por esa unidad. */
  unidad: string | null;
  costoAntes: number;
  costoAhora: number;
}

/** Un plato con receta en el tablero. */
export interface CostoDePlato {
  id: number;
  nombre: string;
  precio: number | null;
  costo: number | null;
  /** «Para llevar + Bs…»: lo que suman los empaques; null sin renglones LLEVAR o sin `costos.ver`. */
  costoLlevar?: number | null;
  /** La receta sólo tiene empaques: `costo` es el que se cargó en el artículo. */
  costoAMano?: boolean;
  alcanza: number | null;
  limite: string | null;
  sinCosto: string[];
}

/** Un elaborado que todavía no tiene receta (su costo sigue siendo a mano). */
export interface PlatoSinReceta {
  id: number;
  nombre: string;
  precio: number | null;
}

/** Uno de los insumos que menos quedan. */
export interface InsumoQueQueda {
  id: number;
  nombre: string;
  seCuenta: boolean;
  /** En la unidad base. */
  stock: number;
  unidad: string | null;
  /** Para cuántas porciones alcanza ese stock; null sin rinde. */
  porciones: number | null;
  porcionNombre: string | null;
}

/** `GET /recetas-plato/costos` (`costos.ver`). */
export interface TableroCostos {
  /** Desde qué % de cambio se avisa (Configuración › Inventario y stock). */
  avisoPct: number;
  /** Cuándo se tocó «Ya lo vi» por última vez (ISO); null = nunca. */
  vistoEn: string | null;
  aviso: { platos: AvisoPlato[]; causas: CausaAviso[] };
  platos: CostoDePlato[];
  sinReceta: PlatoSinReceta[];
  insumos: InsumoQueQueda[];
}

/** `GET /recetas-plato/:platoId/historial`: hasta 12 puntos, del más viejo al de hoy. */
export interface HistorialCostoPlato {
  puntos: { fecha: string; costo: number }[];
}
