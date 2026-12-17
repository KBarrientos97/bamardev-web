import { describe, expect, it } from "vitest";
import type { SesionNegocio } from "../types";
import { CONFIG_POS_DE_SIEMPRE, configPosDe, rubroOrdenaCategorias } from "./configPos";

/** Qué rubros acomodan sus categorías en el punto de venta (el billar, desde el 17-dic). */

const pos = { vista: "COLUMNAS", cobro: "EN_VENTA", iconos: false, ordenCategorias: [3, 1, 2] };
const negocio = (tipoNegocio: string) => ({ tipoNegocio, pos }) as unknown as SesionNegocio;

describe("configPosDe", () => {
  it("el billar toma sólo el orden de las categorías; lo demás, de fábrica", () => {
    expect(configPosDe(negocio("BILLAR"))).toEqual({ ...CONFIG_POS_DE_SIEMPRE, ordenCategorias: [3, 1, 2] });
  });

  it("el restaurante sigue tomando todo", () => {
    expect(configPosDe(negocio("RESTAURANTE"))).toMatchObject(pos);
  });

  it.each(["LICORERIA", "MINIMARKET", "FARMACIA", "BARBERIA", "ACADEMIA", "FERRETERIA"])("%s sigue con lo de fábrica", (rubro) => {
    expect(rubroOrdenaCategorias(rubro)).toBe(false);
    expect(configPosDe(negocio(rubro))).toEqual(CONFIG_POS_DE_SIEMPRE);
  });

  it("sin negocio o sin `pos`, lo de fábrica", () => {
    expect(configPosDe(null)).toEqual(CONFIG_POS_DE_SIEMPRE);
    expect(configPosDe({ tipoNegocio: "BILLAR" } as SesionNegocio)).toEqual(CONFIG_POS_DE_SIEMPRE);
  });
});
