import { describe, expect, it } from "vitest";
import { INSUMOS_SUGERIDOS, sugeridosQueFaltan } from "./sugeridos";

describe("Lista sugerida: los descartables que sólo se registran (17-dic)", () => {
  it("servilletas, vasos y cubiertos vienen como «Sólo registro la compra», en paquete", () => {
    for (const n of ["Servilletas", "Vasos descartables", "Cubiertos descartables"]) {
      const s = INSUMOS_SUGERIDOS.find((x) => x.nombre === n);
      expect(s, n).toBeDefined();
      expect(s).toMatchObject({ gastoAlComprar: true, descartable: true, compra: "Paquete", seCuenta: false });
    }
  });

  it("la bandeja y la bolsa siguen yendo a recetas", () => {
    for (const n of ["Bandeja", "Bolsa"]) {
      expect(INSUMOS_SUGERIDOS.find((x) => x.nombre === n)?.gastoAlComprar).toBeUndefined();
    }
  });

  it("ya cargados, no se vuelven a ofrecer", () => {
    const faltan = sugeridosQueFaltan(["Servilletas", "Vasos descartables"]).map((s) => s.nombre);
    expect(faltan).not.toContain("Servilletas");
    expect(faltan).not.toContain("Vasos descartables");
    expect(faltan).toContain("Cubiertos descartables");
  });
});
