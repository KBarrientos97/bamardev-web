import { describe, expect, it } from "vitest";
import { esRutaPublica } from "./telemetria";

describe("telemetría: las páginas del cliente final no van a PostHog", () => {
  it("«Sumate al club» del billar es pública (21-dic)", () => {
    expect(esRutaPublica("/club/abcdefghijklmnopqrstuvwxyz012345")).toBe(true);
  });

  it("la pantalla del club en la app no lo es", () => {
    expect(esRutaPublica("/club-billar")).toBe(false);
  });

  it("las de antes siguen igual", () => {
    expect(esRutaPublica("/r/negocio")).toBe(true);
    expect(esRutaPublica("/p/negocio")).toBe(true);
    expect(esRutaPublica("/tv/billar/llave")).toBe(true);
    expect(esRutaPublica("/mesas-billar")).toBe(false);
  });
});
