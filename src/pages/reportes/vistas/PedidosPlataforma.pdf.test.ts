import { describe, expect, it } from "vitest";
import type { PedidoPlataforma, ReportePedidosPlataforma } from "../../../lib/pedidosPlataforma/tipos";
import { nombreDelPdf, pedidosPorDia } from "./PedidosPlataforma.datos";
import { documentoPedidosPlataforma } from "./PedidosPlataforma.pdf";

const pedido = (id: number, extra: Partial<PedidoPlataforma>): PedidoPlataforma => ({
  id,
  clienteRequestId: `r-${id}`,
  plataforma: "PEDIDOS_YA",
  codigoExterno: `N${id}`,
  fecha: "2026-12-05T16:00:00.000Z",
  almacen: { id: 1, nombre: "Principal" },
  usuario: { id: 2, nombre: "Cajera" },
  total: 0,
  sinStock: false,
  anuladoEn: null,
  motivoAnulacion: null,
  detalles: [],
  ...extra,
});

const reporte: ReportePedidosPlataforma = {
  plataforma: "PEDIDOS_YA",
  periodo: {
    indice: 0,
    desde: "2026-12-04T04:00:00.000Z",
    hasta: "2026-12-11T04:00:00.000Z",
    pagaEl: "2026-12-11",
    enCurso: false,
    etiqueta: "jue 4 al mié 10 de dic",
  },
  cantidad: 3,
  total: 137 + 20,
  descuentos: 55,
  anulados: { cantidad: 1, total: 30 },
  porDia: [
    { fecha: "2026-12-05", cantidad: 2, total: 137 },
    { fecha: "2026-12-06", cantidad: 1, total: 20 },
  ],
  porProducto: [{ productoId: 1, nombre: "Brasa cuarto", cantidad: 8, total: 212 }],
  porSucursal: [
    { almacenId: 1, nombre: "Principal", cantidad: 2, total: 137 },
    { almacenId: 2, nombre: "Norte", cantidad: 1, total: 20 },
  ],
  pedidos: [
    // A propósito desordenados: el reporte tiene que salir del más viejo al más nuevo.
    pedido(3, { fecha: "2026-12-06T16:00:00.000Z", total: 20, detalles: [{ id: 7, productoId: 1, nombre: "Brasa cuarto", cantidad: 1, precio: 20, subtotal: 20 }] }),
    pedido(2, {
      fecha: "2026-12-05T23:40:00.000Z",
      total: 93,
      subtotal: 128,
      descuento: 35,
      observaciones: "sin ají",
      detalles: [
        { id: 4, productoId: 1, nombre: "Brasa cuarto", cantidad: 4, precio: 32, subtotal: 128 },
        { id: 5, lineaPadreId: 4, productoId: 8, nombre: "Salsa", cantidad: 1, precio: 0, subtotal: 0, incluido: true },
      ],
    }),
    pedido(1, {
      total: 44,
      subtotal: 64,
      descuento: 20,
      detalles: [{ id: 1, productoId: 1, nombre: "Brasa cuarto", cantidad: 2, precio: 32, subtotal: 64 }],
    }),
    pedido(9, { anuladoEn: "2026-12-05T20:00:00.000Z", motivoAnulacion: "Duplicado", total: 30 }),
  ],
};

const doc = () => documentoPedidosPlataforma(reporte, { negocio: "Demo", sucursal: null, pagaEl: "vie 11/12" });

describe("pedidosPorDia", () => {
  it("agrupa por día de Bolivia, del más viejo al más nuevo, y los anulados no suman", () => {
    const dias = pedidosPorDia(reporte.pedidos);
    expect(dias.map((d) => d.fecha)).toEqual(["2026-12-05", "2026-12-06"]);
    expect(dias[0].pedidos.map((p) => p.id)).toEqual([1, 9, 2]);
    expect(dias[0].cantidad).toBe(2);
    expect(dias[0].total).toBe(137);
  });
});

describe("el nombre del PDF", () => {
  it("lleva las fechas del período, con el último día y no el exclusivo", () => {
    expect(nombreDelPdf("PEDIDOS_YA", reporte.periodo)).toBe("pedidos-pedidosya-2026-12-04-al-2026-12-10.pdf");
    expect(nombreDelPdf("YANGO", { ...reporte.periodo, desde: "x", hasta: "y", indice: -2 })).toBe("pedidos-yango-periodo-2.pdf");
  });
});

describe("el documento PDF de Yango / PedidosYa", () => {
  it("arma el encabezado, las columnas y el total que paga la app", () => {
    const d = doc();
    expect(d.titulo).toBe("Pedidos de PedidosYa");
    expect(d.columnas).toEqual(["CONCEPTO", "PEDIDOS / CANT.", "TOTAL"]);
    expect(d.resumen).toMatch(/^3 pedidos · Total Bs\s157,00 · paga el vie 11\/12$/);
    expect(d.total.etiqueta).toBe("TOTAL QUE PAGA PEDIDOSYA");
    expect(d.total.celdas.map((c) => c.texto)).toEqual(["3", expect.stringMatching(/^Bs\s157,00$/)]);
  });

  it("tiene Por día, Por producto y, por cada día con pedidos, su cabecera y un grupo por pedido", () => {
    const titulos = doc().grupos.map((g) => g.titulo);
    expect(titulos.slice(0, 3)).toEqual(["Por día", "Por producto", "Por sucursal"]);
    const resto = titulos.slice(3);
    expect(resto).toHaveLength(2 + 3);
    expect(resto[0]).toMatch(/^sáb 0?5\/12 · 2 pedidos$/);
    expect(resto[1]).toMatch(/^N° N1 · .* · Cajera$/);
    expect(resto[2]).toMatch(/^N° N2 · .* · Cajera$/);
    expect(resto[3]).toMatch(/^dom 0?6\/12 · 1 pedido$/);
  });

  it("cada pedido lista sus productos, el Descuento con guion común y el Total del pedido", () => {
    const g = doc().grupos.find((x) => x.titulo.startsWith("N° N2 "))!;
    expect(g.nota).toBe("Obs.: sin ají");
    expect(g.filas.map((f) => f.nombre)).toEqual(["Brasa cuarto", "Descuento", "Total del pedido"]);
    expect(g.filas[0].detalle).toMatch(/^Bs\s32,00 c\/u$/);
    expect(g.filas[0].celdas[0].texto).toBe("4");
    expect(g.filas[1].celdas[1].texto).toMatch(/^-Bs\s35,00$/);
    expect(g.filas[1].celdas[1].texto).not.toContain("−");
    expect(g.filas[2].celdas[1].texto).toMatch(/^Bs\s93,00$/);
  });

  it("un pedido sin descuento no tiene esa fila, y el anulado no va (sólo su nota)", () => {
    const d = doc();
    const g = d.grupos.find((x) => x.titulo.startsWith("N° N3 "))!;
    expect(g.filas.map((f) => f.nombre)).toEqual(["Brasa cuarto", "Total del pedido"]);
    expect(d.grupos.some((x) => x.titulo.includes("N9"))).toBe(false);
    expect(d.notas?.some((n) => /1 anulado · Bs\s30,00 no suma/.test(n))).toBe(true);
    expect(d.notas?.some((n) => /Descuentos: Bs\s55,00/.test(n))).toBe(true);
  });
});
