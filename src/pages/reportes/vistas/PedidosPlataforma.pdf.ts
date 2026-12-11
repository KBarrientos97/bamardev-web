import { fmtCantidad, fmtMoney } from "../../../lib/format";
import type { CeldaPdf, DocumentoPdf, FilaPdf, GrupoPdf } from "../../../lib/pdf/tablaPdf";
import {
  descuentoDelPedido,
  NOMBRE_PLATAFORMA,
  observacionesDelPedido,
  type ReportePedidosPlataforma,
} from "../../../lib/pedidosPlataforma/tipos";
import {
  descuentosDelReporte,
  diaCorto,
  horaDelPedido,
  lineasDelPedido,
  pedidosPorDia,
  textoAnulados,
  tituloDelPedido,
} from "./PedidosPlataforma.datos";

/**
 * El PDF de «Yango / PedidosYa». Es el mismo documento que arma Android
 * (`PedidosPlataformaReporteFragment.documentoPdf`): resumen del período,
 * «Por día», «Por producto», «Por sucursal» y, nuevo (Kevin, 8-dic: «cada
 * venta que se hizo del día […] entendible, detallado todo, descargar por
 * PDF»), cada día con sus pedidos, uno por uno, con lo que llevó, su descuento
 * y lo que paga la app por él.
 *
 * Los anulados no van: no suman en nada de este papel. Sólo la nota de cuántos
 * son y cuánto.
 *
 * Los negativos se escriben con guion común («-Bs 20,00»): la Helvetica del
 * PDF no tiene el signo menos «−» y lo dibujaría roto.
 */
export function documentoPedidosPlataforma(
  r: ReportePedidosPlataforma,
  o: { negocio?: string | null; sucursal?: string | null; pagaEl: string },
): DocumentoPdf {
  const nombre = NOMBRE_PLATAFORMA[r.plataforma];
  const celdas = (cantidad: string, total: string): CeldaPdf[] => [{ texto: cantidad }, { texto: total }];
  const pedidos = (n: number) => `${n} ${n === 1 ? "pedido" : "pedidos"}`;
  // «Por producto» suma cada renglón al precio de la app (el bruto): su cabecera tiene que cuadrar con sus filas.
  const brutoProductos = r.porProducto.reduce((s, p) => s + p.total, 0);

  const grupos: GrupoPdf[] = [
    {
      titulo: "Por día",
      celdas: celdas(String(r.cantidad), fmtMoney(r.total)),
      filas: r.porDia.map((d) => ({ nombre: diaCorto(d.fecha), celdas: celdas(String(d.cantidad), fmtMoney(d.total)) })),
    },
  ];
  if (r.porProducto.length > 0) {
    grupos.push({
      titulo: "Por producto",
      celdas: celdas(fmtCantidad(r.porProducto.reduce((s, p) => s + p.cantidad, 0)), fmtMoney(brutoProductos)),
      filas: r.porProducto.map((p) => ({ nombre: p.nombre, celdas: celdas(fmtCantidad(p.cantidad), fmtMoney(p.total)) })),
    });
  }
  if (r.porSucursal.length > 1) {
    grupos.push({
      titulo: "Por sucursal",
      celdas: celdas(String(r.cantidad), fmtMoney(r.total)),
      filas: r.porSucursal.map((s) => ({ nombre: s.nombre, celdas: celdas(String(s.cantidad), fmtMoney(s.total)) })),
    });
  }

  // Pedido por pedido (Kevin, 8-dic): sólo los vivos, cada día con su cabecera y cada pedido con su grupo.
  const vivos = r.pedidos.filter((p) => !p.anuladoEn);
  for (const dia of pedidosPorDia(vivos)) {
    grupos.push({
      titulo: `${diaCorto(dia.fecha)} · ${pedidos(dia.cantidad)}`,
      // Estilo de sección con la aclaración vacía: marca el día sin repetir texto y baja con su primer pedido.
      aclaracion: "",
      celdas: celdas(String(dia.cantidad), fmtMoney(dia.total)),
      filas: [],
    });
    for (const p of dia.pedidos) {
      const filas: FilaPdf[] = lineasDelPedido(p).map((l) => ({
        nombre: l.agregado ? `+ ${l.nombre}` : l.nombre,
        detalle: `${fmtMoney(l.precio)} c/u`,
        celdas: [{ texto: fmtCantidad(l.cantidad) }, { texto: fmtMoney(l.subtotal) }],
      }));
      const descuento = descuentoDelPedido(p);
      if (descuento > 0) filas.push({ nombre: "Descuento", celdas: [{ texto: "" }, { texto: `-${fmtMoney(descuento)}` }] });
      filas.push({ nombre: "Total del pedido", celdas: [{ texto: "" }, { texto: fmtMoney(p.total) }] });
      const obs = observacionesDelPedido(p);
      grupos.push({
        titulo: [tituloDelPedido(p), horaDelPedido(p.fecha), p.usuario?.nombre].filter(Boolean).join(" · "),
        tituloTalCual: true,
        nota: obs ? `Obs.: ${obs}` : undefined,
        sinPartir: true,
        celdas: [],
        filas,
      });
    }
  }

  const descuentos = descuentosDelReporte(r);
  const notas = [
    "Lo vendido por la app en los pedidos tomados acá, ya con el descuento del local restado. La comisión de la app y su liquidación no se calculan: usá el N° de pedido para cruzarlo con lo que paga cada app.",
    descuentos > 0 ? `Descuentos: ${fmtMoney(descuentos)} (el total ya los resta).` : null,
    textoAnulados(r.anulados),
  ].filter((n): n is string => !!n);

  return {
    titulo: `Pedidos de ${nombre}`,
    negocio: o.negocio,
    subtitulo: [r.periodo.etiqueta, o.sucursal].filter(Boolean).join(" · "),
    resumen: `${pedidos(r.cantidad)} · Total ${fmtMoney(r.total)} · paga el ${o.pagaEl}`,
    columnas: ["CONCEPTO", "PEDIDOS / CANT.", "TOTAL"],
    grupos,
    total: {
      etiqueta: `TOTAL QUE PAGA ${nombre.toLocaleUpperCase("es")}`,
      celdas: celdas(String(r.cantidad), fmtMoney(r.total)),
    },
    notas,
  };
}
