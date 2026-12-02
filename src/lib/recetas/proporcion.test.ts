import { describe, expect, it } from "vitest";
import { entraDeMas, mismaPorcion } from "./proporcion";

/**
 * ¿Entra más de lo que sale? (2-dic): de un pollo que rinde 8 presas, 8 pollos
 * para 1 pollo a la brasa de 8 presas son 64 presas que entran y 8 que salen.
 */

/** Un pollo a la brasa: cada unidad sale en 8 presas. */
const BRASA = { rindeCantidad: 1, rindePorciones: 8, porcionNombre: "presa" };
/** El pollo que se compra: cada unidad rinde 8 presas. */
const POLLO = { unidad: "Unidad", rindeCantidad: 1, rindePorciones: 8, porcionNombre: "presa" };

describe("entra más de lo que sale", () => {
  it("8 pollos para 1 pollo a la brasa de 8 presas: avisa y sugiere 1", () => {
    expect(entraDeMas({ preparado: BRASA, rinde: 1, insumo: POLLO, numero: 8, unidad: "BASE" })).toEqual({
      entran: 64,
      salen: 8,
      sugerido: 1,
      porUnidad: 1,
    });
  });

  it("1 pollo para 1 pollo a la brasa no avisa; tampoco 10 para 10", () => {
    expect(entraDeMas({ preparado: BRASA, rinde: 1, insumo: POLLO, numero: 1, unidad: "BASE" })).toBeNull();
    expect(entraDeMas({ preparado: BRASA, rinde: 10, insumo: POLLO, numero: 10, unidad: "BASE" })).toBeNull();
  });

  it("80 pollos para 10: avisa y sugiere 10 (1 por cada uno)", () => {
    expect(entraDeMas({ preparado: BRASA, rinde: 10, insumo: POLLO, numero: 80, unidad: "BASE" })).toEqual({
      entran: 640,
      salen: 80,
      sugerido: 10,
      porUnidad: 1,
    });
  });

  it("un insumo sin rinde, o con otra porción, no se compara", () => {
    const sinRinde = { unidad: "Unidad", rindeCantidad: null, rindePorciones: null, porcionNombre: null };
    expect(entraDeMas({ preparado: BRASA, rinde: 1, insumo: sinRinde, numero: 8, unidad: "BASE" })).toBeNull();
    const otraPorcion = { ...POLLO, porcionNombre: "porción" };
    expect(entraDeMas({ preparado: BRASA, rinde: 1, insumo: otraPorcion, numero: 8, unidad: "BASE" })).toBeNull();
    // Un preparado sin rinde tampoco.
    expect(entraDeMas({ preparado: { rindeCantidad: null, rindePorciones: null, porcionNombre: null }, rinde: 1, insumo: POLLO, numero: 8, unidad: "BASE" })).toBeNull();
  });

  it("la porción se compara sin mayúsculas, tildes ni plural", () => {
    expect(mismaPorcion("presa", "Presas")).toBe(true);
    expect(mismaPorcion("Porción", "porciones")).toBe(true);
    expect(mismaPorcion("presa", "porción")).toBe(false);
    expect(entraDeMas({ preparado: { ...BRASA, porcionNombre: "Presas" }, rinde: 1, insumo: POLLO, numero: 8, unidad: "BASE" })).not.toBeNull();
  });

  it("escrito en porciones: entran esas porciones y se sugiere en porciones", () => {
    expect(entraDeMas({ preparado: BRASA, rinde: 1, insumo: POLLO, numero: 16, unidad: "PORCION" })).toEqual({
      entran: 16,
      salen: 8,
      sugerido: 8,
      porUnidad: 8,
    });
  });

  it("si lo que habría que poner no da un número prolijo, no se sugiere", () => {
    // Cada unidad del preparado sale en 3 presas: harían falta 0,375 pollos.
    const tres = { rindeCantidad: 1, rindePorciones: 3, porcionNombre: "presa" };
    expect(entraDeMas({ preparado: tres, rinde: 1, insumo: POLLO, numero: 1, unidad: "BASE" })).toEqual({
      entran: 8,
      salen: 3,
      sugerido: null,
      porUnidad: null,
    });
  });

  it("lo escrito o lo que sale sin valor no avisa", () => {
    expect(entraDeMas({ preparado: BRASA, rinde: null, insumo: POLLO, numero: 8, unidad: "BASE" })).toBeNull();
    expect(entraDeMas({ preparado: BRASA, rinde: 1, insumo: POLLO, numero: null, unidad: "BASE" })).toBeNull();
  });
});
