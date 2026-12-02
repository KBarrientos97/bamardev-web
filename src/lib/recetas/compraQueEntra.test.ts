import { describe, expect, it } from "vitest";
import { cuentaCompra, textoCompraQueEntra } from "./unidades";

/**
 * Lo que entra en una compra (2-dic): lo que se cuenta por pieza da justo y va
 * sin «unas/unos» («Entran 1 unidad, 8 presas.»); de kilos a platos es una
 * estimación y queda «unos 552 platos».
 */

describe("lo que entra en una compra", () => {
  it("lo que se cuenta por pieza (o un pollo entero) da justo: sin «unas»", () => {
    const pollo = cuentaCompra({ cantidad: 1, contenido: 1, total: null, rindeCantidad: 1, rindePorciones: 8, porcionNombre: "presa" });
    expect(textoCompraQueEntra(pollo, "UNIDAD", "Unidad", "presa")).toBe("Entran 1 unidad, 8 presas.");
    expect(textoCompraQueEntra(pollo, "UNIDAD", "Unidad", "presa", "POLLO_8")).toBe("Entran 1 unidad, 8 presas.");
    const cinco = cuentaCompra({ cantidad: 5, contenido: 1, total: null, rindeCantidad: 1, rindePorciones: 8, porcionNombre: "presa" });
    expect(textoCompraQueEntra(cinco, "UNIDAD", "Unidad", "presa")).toBe("Entran 5 unidades, 40 presas.");
  });

  it("de kilos a platos es una estimación: «unos 552 platos»", () => {
    const arroz = cuentaCompra({ cantidad: 1, contenido: 46, total: null, rindeCantidad: 1, rindePorciones: 12, porcionNombre: "plato" });
    expect(textoCompraQueEntra(arroz, "KILO", "Kilogramo", "plato")).toBe("Entran 46 kg, unos 552 platos.");
  });

  it("por pieza pero sin dar justo, sigue «unas»", () => {
    // 3 unidades × 5 porciones cada 2 = 7,5.
    const c = cuentaCompra({ cantidad: 3, contenido: 1, total: null, rindeCantidad: 2, rindePorciones: 5, porcionNombre: "porción" });
    expect(textoCompraQueEntra(c, "UNIDAD", "Unidad", "porción")).toBe("Entran 3 unidades, unas 8 porciones.");
  });
});
