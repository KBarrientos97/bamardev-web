import { aCentavos } from "../dinero";
import type { PagoVenta, ResumenCaja, Venta } from "../../types";

/**
 * Lo que las pantallas COMPARTIDAS (el recibo, el historial, anular, el cierre)
 * necesitan saber de una venta de pastelería. Sin los campos del rubro, todo
 * sale exactamente como antes. Va aparte y sin dependencias para no arrastrar
 * la pastelería a los demás rubros.
 */

/** «Torta Oreo · 20 personas»; sin tamaño, el producto a secas. */
export function conTamano(d: { producto: string; tamanoNombre?: string | null }): string {
  return d.tamanoNombre ? `${d.producto} · ${d.tamanoNombre}` : d.producto;
}

/** ¿Alguna línea lleva tamaño o precio libre? Esa venta no se modifica: se anula. */
export function tienePreciosPropios(venta: Pick<Venta, "detalles">): boolean {
  return (venta.detalles ?? []).some((d) => !!d.tamanoNombre || !!d.precioLibre);
}

/**
 * Los pagos juntados por forma de pago. La venta que entregó un pedido trae un
 * pago por cada anticipo más el saldo, y el papel decía sólo el primero.
 */
export function juntarPorForma(pagos: PagoVenta[]): PagoVenta[] {
  const por = new Map<string, PagoVenta>();
  for (const p of pagos) {
    const clave = `${p.formaPagoId}:${p.formaPago ?? ""}`;
    const ya = por.get(clave);
    if (!ya) {
      por.set(clave, { ...p, recibido: p.recibido ?? p.monto, entregado: p.entregado ?? 0 });
      continue;
    }
    ya.monto = aCentavos(ya.monto + p.monto);
    ya.recibido = aCentavos((ya.recibido ?? 0) + (p.recibido ?? p.monto));
    ya.entregado = aCentavos((ya.entregado ?? 0) + (p.entregado ?? 0));
  }
  return [...por.values()];
}

export interface FilaDelCajon {
  etiqueta: string;
  valor: number;
}

/**
 * Pastelería: las tres filas que reemplazan a «Ventas en efectivo» en el cajón
 * (contrato §12). Ahí NO se usa `efectivo`: incluye los anticipos, que se
 * contaron el día que entraron. Las que están en cero no salen.
 *
 * `devuelto` es lo devuelto en efectivo al modificar ventas: va en su propio
 * renglón (negativo), así que se le suma a las ventas sin pedido.
 */
export function filasDePedidosEnElCajon(
  pedidos: NonNullable<ResumenCaja["pedidosEncargo"]>,
  devuelto = 0,
): FilaDelCajon[] {
  return [
    { etiqueta: "Ventas sin pedido en efectivo", valor: aCentavos(pedidos.otrasVentasEfectivo + devuelto) },
    { etiqueta: "Saldo cobrado al entregar", valor: pedidos.saldoCobradoEfectivo },
    { etiqueta: "Anticipos recibidos en efectivo", valor: pedidos.anticiposRecibidos.efectivo },
  ].filter((f) => Math.abs(f.valor) >= 0.005);
}

/** Lo recibido de anticipos por QR u otro medio: no va al cajón, pero entró. */
export function anticiposPorOtroMedio(pedidos: NonNullable<ResumenCaja["pedidosEncargo"]>): number {
  return Math.max(0, aCentavos(pedidos.anticiposRecibidos.total - pedidos.anticiposRecibidos.efectivo));
}
