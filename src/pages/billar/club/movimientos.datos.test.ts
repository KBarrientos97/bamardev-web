import { describe, expect, it } from "vitest";
import { textoMovimientoClub } from "./movimientos.datos";

describe("textoMovimientoClub", () => {
  it("traduce los códigos del servidor", () => {
    expect(textoMovimientoClub("ACUMULA")).toBe("Jugó");
    expect(textoMovimientoClub("REVIERTE")).toBe("Se anuló una visita");
    expect(textoMovimientoClub("AJUSTE")).toBe("Ajuste manual");
    expect(textoMovimientoClub("RECOMPENSA")).toBe("Ganó una recompensa");
    expect(textoMovimientoClub("RECOMPENSA_ANULADA")).toBe("Recompensa anulada");
    expect(textoMovimientoClub("CANJE")).toBe("Usó una recompensa");
    expect(textoMovimientoClub("CANJE_REVERTIDO")).toBe("Recompensa devuelta (venta anulada)");
  });

  it("un código que no conoce se muestra tal cual, sin romper", () => {
    // El probador vio «canje_revertido» crudo: un código nuevo del backend no debe desaparecer.
    expect(textoMovimientoClub("OTRA_COSA")).toBe("OTRA_COSA");
  });

  it("una visita pagada entera con recompensa no dice «Jugó · 0 h»", () => {
    expect(textoMovimientoClub("ACUMULA", 0)).toBe("Jugó con una recompensa (no suma horas)");
    expect(textoMovimientoClub("ACUMULA", 75)).toBe("Jugó");
  });

  it("no distingue mayúsculas", () => {
    expect(textoMovimientoClub("canje_revertido")).toBe("Recompensa devuelta (venta anulada)");
  });
});
