import { describe, expect, it } from "vitest";
import { CODIGOS_GASTO, MOTIVOS_BILLAR, MOTIVO_SUELDO, motivoDeCodigo, motivosParaQuien } from "./motivosMovimiento";

describe("el motivo Sueldo (Kevin, 13-dic)", () => {
  it("sale del cajón, resta de la ganancia y se nombra en listas y reportes", () => {
    expect(MOTIVO_SUELDO.tipo).toBe("EGRESO");
    expect(MOTIVOS_BILLAR).toContain(MOTIVO_SUELDO);
    expect(CODIGOS_GASTO.has("SUELDO")).toBe(true);
    expect(motivoDeCodigo("SUELDO")?.etiqueta).toBe("Sueldo");
  });

  it("avisa que cargarlo también en Gastos operativos lo resta dos veces", () => {
    expect(MOTIVO_SUELDO.efecto).toMatch(/Sueldos pagados de la caja/);
    expect(MOTIVO_SUELDO.efecto).toMatch(/dos veces/);
  });

  it("sólo el administrador lo ve: a la cajera el servidor se lo rechazaría con 403", () => {
    expect(motivosParaQuien(MOTIVOS_BILLAR, true)).toContain(MOTIVO_SUELDO);
    const paraCajera = motivosParaQuien(MOTIVOS_BILLAR, false);
    expect(paraCajera.map((m) => m.origen)).not.toContain("SUELDO");
    // Lo demás queda igual.
    expect(paraCajera.length).toBe(MOTIVOS_BILLAR.length - 1);
  });
});
