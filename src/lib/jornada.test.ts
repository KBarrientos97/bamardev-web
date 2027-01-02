import { describe, expect, it } from "vitest";
import { eligeJornada, fechaDeJornada } from "./jornada";

describe("a qué hora termina el día", () => {
  it("la eligen el billar y el restaurante; a los demás ni se les pregunta", () => {
    expect(eligeJornada("BILLAR")).toBe(true);
    expect(eligeJornada("RESTAURANTE")).toBe(true);
    for (const rubro of ["FARMACIA", "ACADEMIA", "PASTELERIA", "NUTRICION", undefined]) expect(eligeJornada(rubro)).toBe(false);
  });

  it("con corte a las 7, la madrugada es del día anterior; sin corte, el calendario", () => {
    const madrugada = new Date(2027, 0, 11, 3);
    expect(fechaDeJornada(madrugada, 420)).toBe("2027-01-10");
    expect(fechaDeJornada(madrugada, 0)).toBe("2027-01-11");
  });
});
