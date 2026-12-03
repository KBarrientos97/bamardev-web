import { describe, expect, it } from "vitest";
import {
  preguntaAnularProduccion,
  textoEntraDeMas,
  textoNoAlcanzaInsumo,
  textoParaHacer,
  textoQuedaEnNegativo,
  textoRevisaLaReceta,
} from "./textos";

/**
 * Las frases que dicen con números lo que hace una receta y lo que no cuadra
 * (2-dic): la receta en palabras, el aviso de «entra más de lo que sale», lo
 * que no alcanza al preparar y lo que vuelve al anular.
 */

const BRASA = { nombre: "Pollo a la brasa", unidad: "Unidad" };
const POLLO = { unidad: "Unidad", rindeCantidad: 1, rindePorciones: 8, porcionNombre: "presa" };
const ACEITE = { unidad: "Litro" };

describe("la receta en palabras", () => {
  it("lo que usa para lo que sale, con las porciones sólo del insumo con rinde", () => {
    expect(
      textoParaHacer(BRASA, 1, [
        { nombre: "Pollo", numero: 8, unidad: "BASE", insumo: POLLO },
        { nombre: "Aceite", numero: 200, unidad: "CHICA", insumo: ACEITE },
      ]),
    ).toBe("Para hacer 1 unidad de Pollo a la brasa usás 8 unidades de Pollo (64 presas) y 200 ml de Aceite.");
  });

  it("escrito en porciones no repite las porciones; sin lo que sale o sin renglones, nada", () => {
    expect(textoParaHacer(BRASA, 30, [{ nombre: "Pollo", numero: 240, unidad: "PORCION", insumo: POLLO }])).toBe(
      "Para hacer 30 unidades de Pollo a la brasa usás 240 presas de Pollo.",
    );
    expect(textoParaHacer(BRASA, null, [{ nombre: "Pollo", numero: 8, unidad: "BASE", insumo: POLLO }])).toBeNull();
    expect(textoParaHacer(BRASA, 1, [{ nombre: "Pollo", numero: null, unidad: "BASE", insumo: POLLO }])).toBeNull();
  });
});

describe("entra más de lo que sale", () => {
  it("con el número que va", () => {
    expect(
      textoEntraDeMas({
        insumo: "Pollo",
        preparado: BRASA,
        aviso: { entran: 64, salen: 8, sugerido: 1, porUnidad: 1 },
        unidad: "BASE",
        medible: POLLO,
      }),
    ).toBe("Ojo: de Pollo entran 64 presas y de Pollo a la brasa salen 8. Si es 1 unidad de Pollo por cada unidad de Pollo a la brasa, poné 1.");
  });

  it("sin un número prolijo, que revise", () => {
    expect(
      textoEntraDeMas({
        insumo: "Pollo",
        preparado: BRASA,
        aviso: { entran: 8, salen: 3, sugerido: null, porUnidad: null },
        unidad: "BASE",
        medible: POLLO,
      }),
    ).toBe("Ojo: de Pollo entran 8 presas y de Pollo a la brasa salen 3. Revisá la cantidad de Pollo.");
  });
});

describe("lo que no alcanza al preparar", () => {
  const FALTA = { nombre: "Pollo", usa: 80, hay: 19, quedan: -61, unidad: "Unidad" };

  it("en el recuadro y en la pregunta", () => {
    expect(textoNoAlcanzaInsumo(FALTA)).toBe("No alcanza: Pollo — vas a usar 80 unidades y hay 19 (faltan 61).");
    expect(textoQuedaEnNegativo(FALTA)).toBe("Pollo: vas a usar 80 unidades y hay 19. Si guardás, queda en −61.");
    expect(textoNoAlcanzaInsumo({ nombre: "Sal", usa: 1.5, hay: 0.5, quedan: -1, unidad: "Kilogramo" })).toBe(
      "No alcanza: Sal — vas a usar 1,5 kg y hay 0,5 kg (faltan 1 kg).",
    );
  });

  it("la receta a revisar, por cada unidad del preparado", () => {
    expect(textoRevisaLaReceta([{ preparado: BRASA, insumo: "Pollo", unidad: "Unidad", porUnidad: 8 }])).toBe(
      "Si el número te parece raro, revisá la receta: para 1 unidad de Pollo a la brasa pide 8 unidades de Pollo.",
    );
    expect(textoRevisaLaReceta([])).toBeNull();
  });
});

describe("lo que vuelve al anular", () => {
  it("lo que vuelve a tu stock y lo que se saca", () => {
    expect(
      preguntaAnularProduccion({
        usados: [{ insumoId: 5, nombre: "Pollo", unidad: "Unidad", cantidad: 80 }],
        lineas: [{ preparadoId: 8, nombre: "Pollo a la brasa", unidad: "Unidad", cantidad: 10 }],
      }),
    ).toBe("¿Anular esta producción? Vuelven a tu stock 80 unidades de Pollo y se sacan 10 Pollo a la brasa.");
  });

  it("el verbo concuerda con lo que se lee: una sola cosa de 1, en singular (3-dic)", () => {
    const usado = (cantidad: number, nombre = "Pollo", unidad = "Unidad") => ({ insumoId: 5, nombre, unidad, cantidad });
    const hecho = (cantidad: number, nombre = "Pollo a la brasa") => ({ preparadoId: 8, nombre, unidad: "Unidad", cantidad });
    expect(preguntaAnularProduccion({ usados: [usado(1)], lineas: [hecho(1)] })).toBe(
      "¿Anular esta producción? Vuelve a tu stock 1 unidad de Pollo y se saca 1 Pollo a la brasa.",
    );
    // Cada verbo con lo suyo: vuelve uno, se sacan varios (y al revés).
    expect(preguntaAnularProduccion({ usados: [usado(1)], lineas: [hecho(8)] })).toBe(
      "¿Anular esta producción? Vuelve a tu stock 1 unidad de Pollo y se sacan 8 Pollo a la brasa.",
    );
    expect(preguntaAnularProduccion({ usados: [usado(8)], lineas: [hecho(1)] })).toBe(
      "¿Anular esta producción? Vuelven a tu stock 8 unidades de Pollo y se saca 1 Pollo a la brasa.",
    );
    // Dos cosas de 1 cada una ya son plural; un kilo, singular; 1,5 kg, plural.
    expect(preguntaAnularProduccion({ usados: [usado(1), usado(1, "Sal", "Kilogramo")], lineas: [hecho(1)] })).toBe(
      "¿Anular esta producción? Vuelven a tu stock 1 unidad de Pollo y 1 kg de Sal, y se saca 1 Pollo a la brasa.",
    );
    expect(preguntaAnularProduccion({ usados: [usado(1.5, "Sal", "Kilogramo")], lineas: [hecho(1)] })).toBe(
      "¿Anular esta producción? Vuelven a tu stock 1,5 kg de Sal y se saca 1 Pollo a la brasa.",
    );
    // Sin nada que vuelva, «Se saca» arriba con mayúscula.
    expect(preguntaAnularProduccion({ usados: [], lineas: [hecho(1)] })).toBe("¿Anular esta producción? Se saca 1 Pollo a la brasa.");
  });
});
