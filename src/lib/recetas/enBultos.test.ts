import { describe, expect, it } from "vitest";
import { enBultos } from "./unidades";

/**
 * «Sólo queda 1 paquete de bolsas, es decir 50 unidades» (Kevin, 7-dic): la
 * cantidad dicha en el bulto con que se compra. Los mismos casos que la app.
 */
describe("la cantidad en el bulto con que se compra", () => {
  const casos: [number, string | null, number | null, string | null, boolean?][] = [
    [100, "Paquete", 100, "1 paquete", true],
    [130, "Paquete", 100, "1,3 paquetes", false],
    [204, "Paquete", 100, "2 paquetes", false],
    [30, "Paquete", 100, "menos de 1 paquete", true],
    [250, "Caja", 250, "1 caja", true],
    [600, "Jaba", 400, "1,5 jabas", false],
    [50, "Bidón", 20, "2,5 bidones", false],
    [40, "Bidón", 20, "2 bidones", false],
    [199, "Paquete", 100, "1,9 paquetes", false],
    [92, "Quintal", 46, "2 quintales", false],
    [23, "Arroba", 11.5, "2 arrobas", false],
    [3, "Bolsa", 2, "1,5 bolsas", false],
  ];
  for (const [cantidad, unidad, contenido, texto, singular] of casos) {
    it(`${cantidad} con ${unidad} de ${contenido} se dice «${texto}»`, () => {
      expect(enBultos(cantidad, unidad, contenido)).toEqual({ texto, singular });
    });
  }

  it("no dice nada si no suma: bulto de 1, sin forma de compra o sin stock", () => {
    expect(enBultos(5, "Unidad", 1)).toBeNull();
    expect(enBultos(5, "Kilo", 1)).toBeNull();
    expect(enBultos(5, "Bolsa", 1)).toBeNull();
    expect(enBultos(0, "Paquete", 100)).toBeNull();
    expect(enBultos(-3, "Paquete", 100)).toBeNull();
    expect(enBultos(10, null, null)).toBeNull();
    expect(enBultos(10, "Paquete", null)).toBeNull();
    expect(enBultos(10, "  ", 100)).toBeNull();
  });

  it("nunca dice de más: 1,96 paquetes son «1,9», no «2»", () => {
    expect(enBultos(196, "Paquete", 100)?.texto).toBe("1,9 paquetes");
  });

  it("el nombre del bulto va en minúscula y sin espacios de más", () => {
    expect(enBultos(100, "  PAQUETE ", 100)?.texto).toBe("1 paquete");
  });
});
