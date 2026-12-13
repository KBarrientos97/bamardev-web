import { describe, expect, it } from "vitest";
import { cuandoValePromo } from "./borrador";

describe("cuandoValePromo", () => {
  it("una promo sin días ni horario rige siempre y no dice nada", () => {
    expect(cuandoValePromo({})).toBeNull();
    expect(cuandoValePromo({ dias: [] })).toBeNull();
  });

  it("dice los días y el horario de la hora feliz", () => {
    // El simulador mostraba la promo como si valiera a toda hora.
    expect(cuandoValePromo({ dias: [3, 1, 2], horaDesde: "14:00", horaHasta: "18:00" })).toBe("sólo lun, mar y mié de 14:00 a 18:00");
  });

  it("con sólo días o sólo horario, dice lo que hay", () => {
    expect(cuandoValePromo({ dias: [6, 7] })).toBe("sólo sáb y dom");
    expect(cuandoValePromo({ horaDesde: "20:00", horaHasta: "23:00" })).toBe("sólo de 20:00 a 23:00");
  });
});
