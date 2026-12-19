import { describe, expect, it } from "vitest";
import { textoFaltaRegistrarCompra } from "./textos";

describe("textoFaltaRegistrarCompra (17-dic)", () => {
  it("lista lo que se estima y dice que no frena", () => {
    expect(textoFaltaRegistrarCompra(["Sal", "Pimienta", "Comino"])).toBe(
      "Falta registrar la compra de Sal, Pimienta y Comino. Se descuentan igual (quedan en negativo) y su costo entra en el plato cuando cargues la compra en Movimientos.",
    );
  });

  it("con uno solo, en singular", () => {
    expect(textoFaltaRegistrarCompra(["Aceite"])).toContain("Se descuenta igual");
  });
});
