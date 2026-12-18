import { describe, expect, it } from "vitest";
import { articulosDelMovimiento, vasAUsar } from "./produccion";
import type { APreparar } from "./produccion";
import type { LineaPreparado, ListaPreparados, Preparado } from "./tiposProduccion";

/** Un renglón de receta por cantidad, en la unidad base del insumo. */
function renglon(insumoId: number, nombre: string, cantidad: number): LineaPreparado {
  return {
    insumoId,
    nombre,
    unidad: "Kilogramo",
    sePrepara: false,
    porciones: null,
    cantidad,
    porcionNombre: null,
    rindeCantidad: null,
    rindePorciones: null,
    costoBase: null,
    costo: null,
  };
}

const BROASTER = {
  id: 1,
  rinde: 30,
  lineas: [renglon(10, "Pollo", 30), renglon(11, "Sal", 1.5), renglon(12, "Comino", 0.3)],
} as unknown as Pick<Preparado, "id" | "rinde" | "lineas">;

const A_PREPARAR: APreparar[] = [{ preparado: BROASTER, cantidad: 30 }];

describe("vasAUsar: lo que se cuenta y lo que se estima (17-dic)", () => {
  it("marca cada fila con el «lo cuento / lo estimo» de su insumo", () => {
    const lista: Pick<ListaPreparados, "preparados" | "insumos"> = {
      preparados: [],
      insumos: [
        { id: 10, nombre: "Pollo", unidad: "Kilogramo", stock: 5, seCuenta: true },
        { id: 11, nombre: "Sal", unidad: "Kilogramo", stock: 0, seCuenta: false },
        { id: 12, nombre: "Comino", unidad: "Kilogramo", stock: 0, seCuenta: false },
      ],
    };
    const filas = vasAUsar(A_PREPARAR, lista);
    expect(filas.map((f) => [f.nombre, f.seCuenta, f.quedan])).toEqual([
      ["Pollo", true, -25],
      ["Sal", false, -1.5],
      ["Comino", false, -0.3],
    ]);
  });

  it("con un backend que no manda seCuenta, todo se cuenta (como antes)", () => {
    const lista: Pick<ListaPreparados, "preparados" | "insumos"> = {
      preparados: [],
      insumos: [{ id: 10, nombre: "Pollo", unidad: "Kilogramo", stock: 40 }],
    };
    const filas = vasAUsar(A_PREPARAR, lista);
    expect(filas.every((f) => f.seCuenta)).toBe(true);
  });
});

describe("articulosDelMovimiento: «Sólo registro la compra» no sale (17-dic)", () => {
  const lista = [
    { id: 1, sePrepara: undefined, gastoAlComprar: undefined },
    { id: 2, sePrepara: undefined, gastoAlComprar: true },
    { id: 3, sePrepara: true, gastoAlComprar: undefined },
  ];

  it("en una SALIDA no se ofrece", () => {
    expect(articulosDelMovimiento(lista, "SALIDA").map((a) => a.id)).toEqual([1, 3]);
  });

  it("en una ENTRADA se ofrece (se compra) y sin preparados, como siempre", () => {
    expect(articulosDelMovimiento(lista, "ENTRADA").map((a) => a.id)).toEqual([1, 2]);
  });

  it("ajuste y transferencia, igual que antes; sin gastos la lista es la misma", () => {
    expect(articulosDelMovimiento(lista, "AJUSTE")).toBe(lista);
    const sin: { id: number; sePrepara?: boolean; gastoAlComprar?: boolean }[] = [{ id: 1 }];
    expect(articulosDelMovimiento(sin, "SALIDA")).toBe(sin);
  });
});
