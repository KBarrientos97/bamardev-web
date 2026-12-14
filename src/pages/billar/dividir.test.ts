import { describe, expect, it } from "vitest";
import { aCentavos } from "../../lib/dinero";
import { partesIguales, partesPorConsumo, redondearPartes } from "./dividir";

const suma = (xs: number[]) => aCentavos(xs.reduce((s, x) => s + x, 0));

describe("partesIguales", () => {
  it("78 entre 3 da 26 cada uno", () => {
    expect(partesIguales(78, 3)).toEqual([26, 26, 26]);
  });

  it("100 entre 3: los dos primeros a 33,50 y el último absorbe 33", () => {
    expect(partesIguales(100, 3)).toEqual([33.5, 33.5, 33]);
  });

  it("77,30 entre 3 suma exacto 77,30", () => {
    const partes = partesIguales(77.3, 3);
    expect(suma(partes)).toBe(77.3);
    expect(partes.slice(0, 2)).toEqual([26, 26]);
  });

  it("Bs 1 entre 4 no deja partes negativas y suma 1", () => {
    // 0,25 redondea a 0,50: tres veces 0,50 pasan de 1 y la última quedaría en -0,50.
    const partes = partesIguales(1, 4);
    expect(partes.every((p) => p >= 0)).toBe(true);
    expect(suma(partes)).toBe(1);
  });

  it("entre uno solo es el total entero", () => {
    expect(partesIguales(45.7, 1)).toEqual([45.7]);
  });
});

describe("redondearPartes", () => {
  it("la suma siempre da el total, aunque las exactas no sean redondas", () => {
    for (const total of [10.01, 99.99, 0.3, 1234.56]) {
      for (const n of [2, 3, 5, 7]) {
        expect(suma(partesIguales(total, n))).toBe(aCentavos(total));
      }
    }
  });
});

describe("partesPorConsumo", () => {
  // El caso de la captura de Kevin: tiempo 10, Conti 8 (persona 2), Corona 25
  // (persona 0), Monster 35 (persona 1), entre 3.
  const consumos = [
    { id: "conti", monto: 8 },
    { id: "corona", monto: 25 },
    { id: "monster", monto: 35 },
  ];
  const asignacion = { conti: 2, corona: 0, monster: 1 };

  it("reparte el tiempo entre todos y cada consumo a quien lo pidió", () => {
    const exactas = partesPorConsumo({ tiempoBs: 10, consumos, asignacion, n: 3 });
    expect(exactas[0]).toBeCloseTo(28.33, 2);
    expect(exactas[1]).toBeCloseTo(38.33, 2);
    expect(exactas[2]).toBeCloseTo(11.33, 2);
  });

  it("redondeadas dan 28,50 · 38,50 · 11 (suma 78)", () => {
    const exactas = partesPorConsumo({ tiempoBs: 10, consumos, asignacion, n: 3 });
    expect(redondearPartes(exactas, 78)).toEqual([28.5, 38.5, 11]);
  });

  it("el tiempo sólo lo pagan los que se marcaron", () => {
    const exactas = partesPorConsumo({ tiempoBs: 10, consumos: [], asignacion: {}, n: 3, pagaTiempo: [0, 2] });
    expect(exactas).toEqual([5, 0, 5]);
  });

  it("un consumo «entre todos» o sin asignar se reparte parejo", () => {
    const exactas = partesPorConsumo({
      tiempoBs: 0,
      consumos: [
        { id: "a", monto: 30 },
        { id: "b", monto: 6 },
      ],
      asignacion: { a: "todos" },
      n: 3,
    });
    expect(exactas).toEqual([12, 12, 12]);
  });

  it("si nadie paga el tiempo, lo pagan todos (no se pierde)", () => {
    expect(suma(partesPorConsumo({ tiempoBs: 9, consumos: [], asignacion: {}, n: 3, pagaTiempo: [] }))).toBe(9);
  });
});
