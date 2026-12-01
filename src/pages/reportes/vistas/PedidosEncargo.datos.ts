import { fmtFechaHora } from "../../../lib/format";
import type { CanceladoDelReporte, ReportePedidos } from "../../../lib/pasteleria/tipos";
import type { HojaNueva } from "../../../lib/planilla";
import { hoja } from "../contexto";

/** El Excel de «Pedidos y anticipos»: el resumen, las formas de pago y los cancelados. */
export function hojasDePedidos(r: ReportePedidos): HojaNueva[] {
  const resumen: [string, number, number][] = [
    ["Anticipos recibidos en el período", r.recibidos.cantidad, r.recibidos.total],
    ["Pedidos entregados en el período", r.entregados.pedidos, r.entregados.total],
    ["Anticipos retenidos", r.retenidos.pedidos, r.retenidos.total],
    ["Anticipos devueltos", r.devueltos.pedidos, r.devueltos.total],
    ["Anticipos de pedidos sin entregar (hoy)", r.pendientes.pedidos, r.pendientes.total],
    ["Falta cobrar de esos pedidos (hoy)", r.pendientes.pedidos, r.pendientes.porCobrar],
  ];
  const cancelados: (CanceladoDelReporte & { devuelto: boolean })[] = [
    ...r.retenidos.detalle.map((c) => ({ ...c, devuelto: false })),
    ...r.devueltos.detalle.map((c) => ({ ...c, devuelto: true })),
  ];
  return [
    hoja<[string, number, number]>(
      "Resumen",
      [
        ["Concepto", (f) => f[0]],
        ["Cantidad", (f) => f[1]],
        ["Monto (Bs)", (f) => f[2]],
      ],
      resumen,
    ),
    hoja<ReportePedidos["recibidos"]["porFormaPago"][number]>(
      "Anticipos por forma de pago",
      [
        ["Forma de pago", (f) => f.formaPago],
        ["Cobros", (f) => f.cantidad],
        ["Monto (Bs)", (f) => f.monto],
      ],
      r.recibidos.porFormaPago,
    ),
    hoja<CanceladoDelReporte & { devuelto: boolean }>(
      "Cancelados con anticipo",
      [
        ["Pedido", (c) => c.codigo],
        ["Cliente", (c) => c.clienteNombre],
        ["Cancelado", (c) => fmtFechaHora(c.canceladoEn)],
        ["Motivo", (c) => c.motivo],
        ["Anticipo", (c) => (c.devuelto ? "Devuelto" : "Retenido")],
        ["Monto (Bs)", (c) => c.monto],
      ],
      cancelados,
    ),
  ];
}
