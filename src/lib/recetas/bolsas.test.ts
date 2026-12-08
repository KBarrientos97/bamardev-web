import { describe, expect, it } from "vitest";
import { bolsasParaEnviar, comoQueda, validarBolsas, type FilaBolsa } from "./bolsas";

const fila = (insumoId: number | null, nombre: string, hasta: string): FilaBolsa => ({ insumoId, nombre, hasta });
const CHICA = fila(1, "Bolsa chica", "1");
const MEDIO = fila(2, "Bolsa medio", "3");
const GRANDE = fila(3, "Bolsa grande", "10");

describe("comoQueda", () => {
  it("con una sola bolsa dice hasta cuántos platos lleva y qué pasa con más", () => {
    expect(comoQueda([fila(3, "Bolsa grande", "5")])).toEqual(["1 a 5 platos → Bolsa grande", "Más de 5 platos: se juntan varias bolsas"]);
  });

  it("con varias bolsas arma un tramo por bolsa, de la más chica a la más grande", () => {
    expect(comoQueda([GRANDE, CHICA, MEDIO])).toEqual([
      "1 plato → Bolsa chica",
      "2 a 3 platos → Bolsa medio",
      "4 a 10 platos → Bolsa grande",
      "Más de 10 platos: se juntan varias bolsas",
    ]);
  });

  it("respeta los huecos: con chica 1 y grande 10, de 2 a 10 platos va la grande", () => {
    expect(comoQueda([CHICA, GRANDE])).toEqual(["1 plato → Bolsa chica", "2 a 10 platos → Bolsa grande", "Más de 10 platos: se juntan varias bolsas"]);
  });

  it("una lista sin completar no muestra nada", () => {
    expect(comoQueda([])).toEqual([]);
    expect(comoQueda([fila(null, "", "")])).toEqual([]);
    expect(comoQueda([CHICA, fila(2, "Bolsa medio", "")])).toEqual([]);
    expect(comoQueda([CHICA, fila(null, "", "3")])).toEqual([]);
  });

  it("una lista con un error tampoco muestra nada", () => {
    // Una explicación a medias se lee como la regla.
    expect(comoQueda([CHICA, fila(2, "Bolsa medio", "1")])).toEqual([]);
  });
});

describe("validarBolsas", () => {
  it("una lista completa y sin repetidos es válida", () => {
    expect(validarBolsas([CHICA, MEDIO, GRANDE])).toBeNull();
  });

  it("falta la bolsa", () => {
    expect(validarBolsas([fila(null, "", "2")])).toMatch(/Elegí la bolsa/);
  });

  it("falta el número o no es un entero de 1 a 100", () => {
    for (const malo of ["", "0", "101", "2,5", "-1", "abc", "1.5"]) {
      expect(validarBolsas([fila(1, "Bolsa chica", malo)]), malo).toMatch(/entero de 1 a 100/);
    }
    expect(validarBolsas([fila(1, "Bolsa chica", "100")])).toBeNull();
  });

  it("la misma bolsa dos veces", () => {
    expect(validarBolsas([CHICA, fila(1, "Bolsa chica", "5")])).toBe("Esa bolsa ya está en la lista.");
  });

  it("dos bolsas con el mismo número", () => {
    expect(validarBolsas([CHICA, fila(2, "Bolsa medio", " 1 ")])).toBe("Dos bolsas no pueden llevar la misma cantidad de platos.");
  });

  it("más de seis bolsas no", () => {
    const siete = Array.from({ length: 7 }, (_, i) => fila(i + 1, `B${i}`, String(i + 1)));
    expect(validarBolsas(siete)).toMatch(/Hasta 6/);
  });
});

describe("bolsasParaEnviar", () => {
  it("manda ordenado por cantidad y sin el nombre", () => {
    expect(bolsasParaEnviar([GRANDE, CHICA, MEDIO])).toEqual([
      { insumoId: 1, hasta: 1 },
      { insumoId: 2, hasta: 3 },
      { insumoId: 3, hasta: 10 },
    ]);
  });
});
