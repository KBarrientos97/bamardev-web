import { describe, expect, it } from "vitest";
import { filasDeSobras, leerCantidadSobra, renglonesAGuardar, textoSobras } from "./sobras";

const fila = (nombre: string, texto = "", libre = false) => ({ nombre, texto, libre });

describe("comida que sobró", () => {
  it("vacío es 0; coma o punto para la media porción; lo que no es una cantidad, null", () => {
    expect(leerCantidadSobra("")).toBe(0);
    expect(leerCantidadSobra("3")).toBe(3);
    expect(leerCantidadSobra("1,5")).toBe(1.5);
    expect(leerCantidadSobra("1.5")).toBe(1.5);
    // A medio escribir: tiene que entrar en el campo.
    expect(leerCantidadSobra("1,")).toBe(1);
    for (const mal of ["-1", "abc", "1,234", "1,2,3", "10000", "."]) expect(leerCantidadSobra(mal)).toBeNull();
  });

  it("el resumen nombra sólo lo que sobró; todo en 0 es «No sobró nada»", () => {
    expect(
      textoSobras([
        { nombre: "Pierna", cantidad: 3 },
        { nombre: "Ala", cantidad: 0 },
        { nombre: "Arroz (porción)", cantidad: 1.5 },
      ]),
    ).toBe("3 Pierna · 1,5 Arroz (porción)");
    expect(textoSobras([{ nombre: "Pierna", cantidad: 0 }])).toBe("No sobró nada");
  });

  it("abre con la lista y lo anotado; lo que ya no está en la lista no se pierde", () => {
    const filas = filasDeSobras({
      lista: ["Pierna", "Ala"],
      anotado: {
        items: [
          { nombre: "Yuca", cantidad: 2 },
          { nombre: "pierna", cantidad: 1.5 },
          { nombre: "Ala", cantidad: 0 },
        ],
        por: "Ana",
        en: 1,
      },
    });
    expect(filas).toEqual([fila("Pierna", "1,5"), fila("Ala"), fila("Yuca", "2")]);
  });

  it("una cantidad de miles vuelve al campo de forma que se pueda leer", () => {
    const [f] = filasDeSobras({ lista: ["Ala"], anotado: { items: [{ nombre: "Ala", cantidad: 1200 }], por: null, en: 1 } });
    expect(leerCantidadSobra(f.texto)).toBe(1200);
  });

  it("manda también los que quedaron en 0 y se olvida de la «otra cosa» vacía", () => {
    expect(renglonesAGuardar([fila("Pierna", "3"), fila("Ala"), fila("", "", true)])).toEqual({
      items: [
        { nombre: "Pierna", cantidad: 3 },
        { nombre: "Ala", cantidad: 0 },
      ],
    });
  });

  it("dice por qué no se puede: sin nombre o repetido", () => {
    expect(renglonesAGuardar([fila("", "2", true)])).toEqual({ error: "Escribí qué es lo que sobró." });
    expect(renglonesAGuardar([fila("Pierna", "1"), fila("pierna ", "2", true)])).toEqual({
      error: "«pierna» está dos veces.",
    });
  });
});
