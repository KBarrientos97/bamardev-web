import { describe, expect, it } from "vitest";
import {
  MOTIVOS_MERMA,
  MOTIVOS_MERMA_ELEGIBLES,
  UNIDAD_INICIAL_MERMA,
  costoDeMerma,
  medidaDeMerma,
  motivoQueMas,
  nombreDelMotivo,
  quedaDespues,
  sePuedeGuardar,
} from "./mermas";

/**
 * Las cuentas de una merma (CONTRATO-produccion-mermas §4.1 y §4.2): las del
 * backend (`src/mermas/merma.ts`), para que lo que se ve antes de guardar sea lo
 * que después se descuenta.
 */

const PAPA = { unidad: "Kilogramo", rindeCantidad: null, rindePorciones: null, porcionNombre: null };
const ACEITE = { unidad: "Litro", rindeCantidad: null, rindePorciones: null, porcionNombre: null };
/** Un pollo que rinde 8 presas. */
const POLLO = { unidad: "Unidad", rindeCantidad: 1, rindePorciones: 8, porcionNombre: "presa" };

describe("los motivos", () => {
  it("los seis, en el orden de los chips, con lo que dice cada uno", () => {
    expect(MOTIVOS_MERMA).toEqual([
      ["VENCIDO", "Se venció"],
      ["DANADO", "Se dañó"],
      ["PREPARACION", "Se desperdició al preparar"],
      ["ACCIDENTE", "Se cayó o se quemó"],
      ["PERSONAL", "Comida del personal"],
      ["OTRO", "Otro"],
    ]);
    expect(nombreDelMotivo("DANADO")).toBe("Se dañó");
    // Una merma vieja con ese motivo se sigue viendo con su texto aunque ya no se ofrezca.
    expect(nombreDelMotivo("PERSONAL")).toBe("Comida del personal");
    // Uno que esta pantalla no conoce (un backend más nuevo), tal cual.
    expect(nombreDelMotivo("ROBO")).toBe("ROBO");
  });

  it("«Comida del personal» ya no se ofrece como motivo (Kevin, 10-dic) pero el backend lo sigue aceptando", () => {
    expect(MOTIVOS_MERMA_ELEGIBLES.map(([m]) => m)).toEqual(["VENCIDO", "DANADO", "PREPARACION", "ACCIDENTE", "OTRO"]);
    expect(MOTIVOS_MERMA.some(([m]) => m === "PERSONAL")).toBe(true);
  });

  it("«Lo que más» es el primero del resumen, que ya viene ordenado", () => {
    expect(
      motivoQueMas({
        porMotivo: [
          { motivo: "VENCIDO", veces: 2, costo: 40 },
          { motivo: "PERSONAL", veces: 3, costo: 25.5 },
        ],
      }),
    ).toBe("Se venció");
    expect(motivoQueMas({ porMotivo: [] })).toBeNull();
  });
});

describe("lo que viaja", () => {
  it("arranca en la unidad de su stock", () => {
    expect(UNIDAD_INICIAL_MERMA).toBe("BASE");
  });

  it("en la unidad del stock, en gramos o en mililitros: la cantidad en la base", () => {
    expect(medidaDeMerma("2", "BASE", PAPA)).toEqual({ cantidad: 2, porciones: null });
    expect(medidaDeMerma("1.5", "BASE", PAPA)).toEqual({ cantidad: 1.5, porciones: null });
    expect(medidaDeMerma("300", "CHICA", PAPA)).toEqual({ cantidad: 0.3, porciones: null });
    expect(medidaDeMerma("250", "CHICA", ACEITE)).toEqual({ cantidad: 0.25, porciones: null });
    expect(medidaDeMerma("2", "BASE", POLLO)).toEqual({ cantidad: 2, porciones: null });
  });

  it("en porciones: la cantidad en la base y, además, las porciones («3 presas»)", () => {
    expect(medidaDeMerma("3", "PORCION", POLLO)).toEqual({ cantidad: 0.375, porciones: 3 });
    expect(medidaDeMerma("8", "PORCION", POLLO)).toEqual({ cantidad: 1, porciones: 8 });
    // Sin rinde no hay porciones.
    expect(medidaDeMerma("3", "PORCION", PAPA)).toBeNull();
  });

  it("lo que no vale: vacío, cero, negativo, más de 3 decimales, gramos con decimales, más de 100.000", () => {
    expect(medidaDeMerma("", "BASE", PAPA)).toBeNull();
    expect(medidaDeMerma("0", "BASE", PAPA)).toBeNull();
    expect(medidaDeMerma("-2", "BASE", PAPA)).toBeNull();
    expect(medidaDeMerma("0.0005", "BASE", PAPA)).toBeNull();
    expect(medidaDeMerma("0.5", "CHICA", PAPA)).toBeNull();
    expect(medidaDeMerma("100001", "BASE", PAPA)).toBeNull();
    expect(medidaDeMerma("abc", "BASE", PAPA)).toBeNull();
  });
});

describe("lo que queda y lo que se pierde", () => {
  it("lo que queda, a 3 decimales; puede quedar en negativo", () => {
    expect(quedaDespues(19.5, 2)).toBe(17.5);
    expect(quedaDespues(1.5, 2)).toBe(-0.5);
    expect(quedaDespues(0.3, 0.1)).toBe(0.2);
    expect(quedaDespues(12, 0.375)).toBe(11.625);
  });

  it("lo que se pierde: cantidad × costo de la unidad base, a centavos; sin costo, nada", () => {
    expect(costoDeMerma(2, 5.63)).toBe(11.26);
    expect(costoDeMerma(0.375, 26.4)).toBe(9.9);
    expect(costoDeMerma(0.3, 7.25)).toBe(2.18);
    expect(costoDeMerma(2, null)).toBeNull();
    expect(costoDeMerma(2, 0)).toBeNull();
  });
});

describe("¿se puede guardar?", () => {
  const LISTO = { productoId: 5, medida: { cantidad: 2 }, motivo: "VENCIDO" as const, nota: "" };

  it("con qué, cuánto y por qué", () => {
    expect(sePuedeGuardar(LISTO)).toBe(true);
    expect(sePuedeGuardar({ ...LISTO, productoId: null })).toBe(false);
    expect(sePuedeGuardar({ ...LISTO, medida: null })).toBe(false);
    expect(sePuedeGuardar({ ...LISTO, motivo: null })).toBe(false);
  });

  it("con «Otro», además contar qué pasó", () => {
    expect(sePuedeGuardar({ ...LISTO, motivo: "OTRO" })).toBe(false);
    expect(sePuedeGuardar({ ...LISTO, motivo: "OTRO", nota: "   " })).toBe(false);
    expect(sePuedeGuardar({ ...LISTO, motivo: "OTRO", nota: "Se lo llevó el gato" })).toBe(true);
  });
});
