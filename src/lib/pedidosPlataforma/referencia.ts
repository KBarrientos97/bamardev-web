import { NOMBRE_PLATAFORMA, type Plataforma } from "./tipos";

/**
 * Los orígenes de la bitácora que no son de una plataforma y se nombran
 * igual, por su `referenciaTipo` (CONTRATO-produccion-mermas §3.5, 29-nov): lo
 * que movió una producción o una merma, y su anulación. El motivo sigue siendo
 * ENTRADA o SALIDA (no se agrega ninguno al enum: hay APKs viejos que lo leen).
 */
const REFERENCIA_LEGIBLE = new Map<string, string>([
  ["PRODUCCION", "Producción"],
  ["PRODUCCION_ANULADA", "Producción anulada"],
  ["MERMA", "Merma"],
  ["MERMA_ANULADA", "Merma anulada"],
  // Comida del personal (CONTRATO-comida-personal §1.1, 10-dic): no es una merma ni una venta.
  ["COMIDA_PERSONAL", "Comida del personal"],
  ["COMIDA_PERSONAL_ANULADA", "Comida del personal anulada"],
  // Venta suelta (15-dic): el sistema abrió una caja solo para vender unidades sueltas.
  ["CAJA_ABIERTA", "Caja abierta para vender suelto"],
  // Billar (25-dic): el consumo baja al cargarlo a la mesa o la cuenta, no al cobrar.
  ["CONSUMO_BILLAR", "Consumo del billar"],
  ["CONSUMO_BILLAR_ANULADO", "Consumo del billar anulado"],
]);

/**
 * De dónde salió un movimiento de la bitácora de stock, cuando no es una venta
 * común (PLAN-PEDIDOS-PLATAFORMA §4 bis). El backend no agrega un motivo nuevo
 * al enum (un APK viejo que no lo conozca podría romperse al leer la
 * bitácora): el origen se distingue por `referenciaTipo = "PEDIDO_PLATAFORMA"`
 * y el motivo sigue siendo VENTA o ANULACION.
 *
 * Dice «Pedido Yango» o «Pedido PedidosYa» si el apunte trae la plataforma
 * (`plataforma`); si no la trae, «Pedido de plataforma»: el apunte
 * sólo guarda el id del pedido, y inventar una de las dos sería peor que
 * decir lo que sí se sabe.
 *
 * Desde el 29-nov también «Producción», «Producción anulada», «Merma» y «Merma
 * anulada» (ver `REFERENCIA_LEGIBLE`).
 */
export function etiquetaReferenciaStock(a: {
  referenciaTipo: string | null;
  plataforma?: Plataforma | null;
  referenciaId?: number | null;
}): string | null {
  const legible = a.referenciaTipo ? REFERENCIA_LEGIBLE.get(a.referenciaTipo) : undefined;
  // La comida del personal dice cuál fue («Comida del personal #12»): es un registro propio con su número.
  if (legible && a.referenciaTipo?.startsWith("COMIDA_PERSONAL") && a.referenciaId != null) return `${legible} #${a.referenciaId}`;
  if (legible) return legible;
  if (a.referenciaTipo !== "PEDIDO_PLATAFORMA") return null;
  return a.plataforma && NOMBRE_PLATAFORMA[a.plataforma]
    ? `Pedido ${NOMBRE_PLATAFORMA[a.plataforma]}`
    : "Pedido de plataforma";
}
