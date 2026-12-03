import { describe, expect, it } from "vitest";
import { fmtMoney } from "../../../lib/format";
import { armarInsumos, hojaCompraPorInsumo, lineaInsumo, proporcionSobreVentas } from "./Insumos.datos";

describe("insumos", () => {
  it("dice qué parte de lo vendido se fue en comprar insumos", () => {
    expect(proporcionSobreVentas(6059.12, 9906)).toBeCloseTo(0.6117, 3);
  });

  it("sin ventas no hay porcentaje: no se escribe 0 % ni infinito", () => {
    expect(proporcionSobreVentas(500, 0)).toBeNull();
    expect(proporcionSobreVentas(500, 0.004)).toBeNull();
  });

  it("comprar más de lo que se vendió no se recorta: es justo lo que hay que ver", () => {
    expect(proporcionSobreVentas(1300, 1000)).toBeCloseTo(1.3);
  });

  it("cada insumo dice cuánto se compró y a cuánto la unidad", () => {
    expect(lineaInsumo({ cantidad: 12, unidad: "Kilogramo", costoUnitario: 15 })).toBe(`12 kilogramos · ${fmtMoney(15)} c/u`);
  });

  it("la lista va de lo que más se gastó a lo que menos, con la barra contra el primero", () => {
    const filas = armarInsumos([
      { nombre: "Aceite", unidad: "Litro", cantidad: 10, total: 150, costoUnitario: 15 },
      { nombre: "Pollo", unidad: "Kilogramo", cantidad: 40, total: 600, costoUnitario: 15 },
    ]);
    expect(filas.map((f) => [f.nombre, f.fraccion])).toEqual([
      ["Pollo", 1],
      ["Aceite", 0.25],
    ]);
  });

  it("la planilla: el costo unitario va a centavos, como en pantalla (3-dic)", () => {
    const h = hojaCompraPorInsumo([
      { nombre: "Aceite", unidad: "Litro", cantidad: 10, total: 150, costoUnitario: 15 },
      { nombre: "Arroz", unidad: "Kilogramo", cantidad: 46, total: 290, costoUnitario: 6.304348 },
      { nombre: "Huevo", unidad: "Unidad", cantidad: 360, total: 250, costoUnitario: 0.694444 },
    ]);
    const [titulos, ...filas] = h.filas;
    expect(h.nombre).toBe("Compra por insumo");
    expect(titulos).toEqual(["Insumo", "Cantidad", "Unidad", "Costo unitario (Bs)", "Total (Bs)"]);
    // En el orden de la lista: de lo que más se gastó a lo que menos.
    expect(filas).toEqual([
      ["Arroz", 46, "Kilogramo", 6.3, 290],
      ["Huevo", 360, "Unidad", 0.69, 250],
      // Uno de hoy, con centavos: igual que antes.
      ["Aceite", 10, "Litro", 15, 150],
    ]);
    // Y en pantalla, lo mismo: «Bs 6,30 c/u».
    expect(lineaInsumo({ cantidad: 46, unidad: "Kilogramo", costoUnitario: 6.304348 })).toBe(`46 kilogramos · ${fmtMoney(6.3)} c/u`);
  });
});
