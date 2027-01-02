import { describe, expect, it } from "vitest";
import { comparacionDe, diasDelMes, enElPeriodo, esMesEnCurso, leyendaDe, mesDe, periodoDe } from "./periodo";

/** «Mes» en un negocio que cierra el 10 (Kevin, 1-ene-2027). */
const a = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h);

describe("el mes que cierra el 10", () => {
  const p = periodoDe("mes", a(2027, 1, 1), 0, 10);

  it("el 1 de enero «Mes» va desde el 11 de diciembre, no arranca de cero", () => {
    expect(p).toEqual({ preset: "mes", desde: "2026-12-11", hasta: "2027-01-01", cierre: 10 });
    expect(periodoDe("mes", a(2027, 1, 10), 0, 10).desde).toBe("2026-12-11");
    expect(periodoDe("mes", a(2027, 1, 11), 0, 10)).toMatchObject({ desde: "2027-01-11", hasta: "2027-01-11" });
  });

  it("la madrugada del 11 todavía es la noche del 10: el mes no cambió", () => {
    expect(periodoDe("mes", a(2027, 1, 11, 2), 360, 10)).toMatchObject({ desde: "2026-12-11", hasta: "2027-01-10" });
  });

  it("el mes pasado es el anterior entero", () => {
    const pasado = periodoDe("mesPasado", a(2027, 1, 1), 0, 10);
    expect(pasado).toMatchObject({ desde: "2026-11-11", hasta: "2026-12-10" });
    expect(comparacionDe(pasado)).toMatchObject({ desde: "2026-10-11", hasta: "2026-11-10", contra: "11 oct – 10 nov" });
  });

  it("se compara con los mismos días del mes anterior, sin pasarse de su cierre", () => {
    // Van 22 días: del 11 de diciembre al 1 de enero.
    expect(comparacionDe(p)).toMatchObject({ desde: "2026-11-11", hasta: "2026-12-02", contra: "11 nov – 2 dic" });
    // El mes de 31 días contra el de 30: hasta el 10 de diciembre, no el 11.
    expect(comparacionDe(periodoDe("mes", a(2027, 1, 10), 0, 10))).toMatchObject({ desde: "2026-11-11", hasta: "2026-12-10" });
  });

  it("los días del mes y los nombres", () => {
    expect(diasDelMes(p)).toBe(31);
    expect(esMesEnCurso(p, a(2027, 1, 1))).toBe(true);
    expect(esMesEnCurso(p, a(2027, 1, 2))).toBe(false);
    expect([enElPeriodo(p), leyendaDe(p), mesDe(p)]).toEqual(["de este mes", "Este mes", "este mes"]);
  });

  it("los demás períodos no cambian", () => {
    for (const preset of ["hoy", "ayer", "semana", "dias30", "dias90"] as const) {
      expect(periodoDe(preset, a(2027, 1, 1), 0, 10)).toEqual(periodoDe(preset, a(2027, 1, 1)));
    }
  });
});

describe("sin cierre propio, el mes de siempre", () => {
  const p = periodoDe("mes", a(2026, 10, 12));
  it("del 1 a hoy, contra el mismo tramo del mes anterior", () => {
    expect(p).toEqual({ preset: "mes", desde: "2026-10-01", hasta: "2026-10-12" });
    expect(comparacionDe(p)).toMatchObject({ desde: "2026-09-01", hasta: "2026-09-12", contra: "1–12 de septiembre" });
    expect([enElPeriodo(p), mesDe(p), diasDelMes(p), esMesEnCurso(p, a(2026, 10, 12))]).toEqual(["en octubre", "octubre", 31, true]);
    expect(periodoDe("mesPasado", a(2026, 10, 12))).toEqual({ preset: "mesPasado", desde: "2026-09-01", hasta: "2026-09-30" });
  });
});
