import { describe, expect, it } from "vitest";
import type { Merma } from "../../../lib/mermas/tipos";
import {
  PREGUNTA_ANULAR_MERMA,
  textoCantidadMerma,
  textoHayDe,
  textoListoMerma,
  textoPerdes,
  textoSeDescuenta,
} from "./textos";

/** Las frases de «Mermas» (CONTRATO-produccion-mermas §4.2): lo que lee el dueño. */

const PAPA = { nombre: "Papa", stock: 19.5, unidad: "Kilogramo", porcionNombre: null, rindeCantidad: null, rindePorciones: null };
/** 12 pollos de 8 presas: 96 presas. */
const POLLO = { nombre: "Pollo broaster", stock: 12, unidad: "Unidad", porcionNombre: "presa", rindeCantidad: 1, rindePorciones: 8 };

function merma(extra: Partial<Merma>): Merma {
  return {
    id: 1,
    fecha: "2026-11-29T14:00:00.000Z",
    producto: { id: 5, nombre: "Papa", unidad: "Kilogramo" },
    cantidad: 2,
    porciones: null,
    porcionNombre: null,
    motivo: "VENCIDO",
    nota: null,
    almacen: { id: 1, nombre: "Principal" },
    usuario: "Dueño",
    costo: 11.26,
    anulada: false,
    ...extra,
  };
}

describe("lo que hay", () => {
  it("«Papa · hay 19,5 kg», en la unidad de su stock", () => {
    expect(textoHayDe(PAPA)).toBe("Papa · hay 19,5 kg");
    expect(textoHayDe(POLLO)).toBe("Pollo broaster · hay 12 unidades");
    expect(textoHayDe({ nombre: "Aceite", stock: 2.5, unidad: "Litro" })).toBe("Aceite · hay 2,5 L");
    expect(textoHayDe({ ...POLLO, stock: -3 })).toBe("Pollo broaster · hay −3 unidades");
  });
});

describe("el resumen vivo", () => {
  it("«Se descuentan 2 kg de Papa. Quedan 17,5 kg.»", () => {
    expect(textoSeDescuenta({ producto: PAPA, escrito: 2, unidad: "BASE", cantidad: 2 })).toEqual({
      texto: "Se descuentan 2 kg de Papa. Quedan 17,5 kg.",
      negativo: false,
    });
  });

  it("en gramos se dice en gramos; lo que queda, en la unidad del stock", () => {
    expect(textoSeDescuenta({ producto: PAPA, escrito: 300, unidad: "CHICA", cantidad: 0.3 }).texto).toBe(
      "Se descuentan 300 g de Papa. Quedan 19,2 kg.",
    );
  });

  it("uno solo, en singular", () => {
    expect(textoSeDescuenta({ producto: PAPA, escrito: 1, unidad: "BASE", cantidad: 1 }).texto).toBe(
      "Se descuenta 1 kg de Papa. Quedan 18,5 kg.",
    );
    expect(textoSeDescuenta({ producto: { ...PAPA, stock: 2 }, escrito: 1, unidad: "BASE", cantidad: 1 }).texto).toBe(
      "Se descuenta 1 kg de Papa. Queda 1 kg.",
    );
  });

  it("si queda en negativo, en ámbar: «Queda en −0,5 kg: revisá el stock con un conteo.»", () => {
    expect(textoSeDescuenta({ producto: PAPA, escrito: 20, unidad: "BASE", cantidad: 20 })).toEqual({
      texto: "Se descuentan 20 kg de Papa. Queda en −0,5 kg: revisá el stock con un conteo.",
      negativo: true,
    });
  });

  it("en porciones, lo que queda también en porciones", () => {
    expect(textoSeDescuenta({ producto: POLLO, escrito: 3, unidad: "PORCION", cantidad: 0.375 }).texto).toBe(
      "Se descuentan 3 presas de Pollo broaster. Quedan 93 presas.",
    );
    expect(
      textoSeDescuenta({ producto: { ...POLLO, stock: 0.25 }, escrito: 1, unidad: "PORCION", cantidad: 0.125 }).texto,
    ).toBe("Se descuenta 1 presa de Pollo broaster. Queda 1 presa.");
    expect(
      textoSeDescuenta({ producto: { ...POLLO, stock: 0 }, escrito: 3, unidad: "PORCION", cantidad: 0.375 }).texto,
    ).toBe("Se descuentan 3 presas de Pollo broaster. Queda en −3 presas: revisá el stock con un conteo.");
  });

  it("lo que se pierde: «Perdés Bs 11,26.»", () => {
    expect(textoPerdes(11.26)).toBe("Perdés Bs 11,26.");
  });
});

describe("cada merma en la lista", () => {
  it("«2 kg», «300 g», «500 ml», «2 unidades»; en porciones, «3 presas»", () => {
    expect(textoCantidadMerma(merma({}))).toBe("2 kg");
    expect(textoCantidadMerma(merma({ cantidad: 0.3 }))).toBe("300 g");
    expect(textoCantidadMerma(merma({ cantidad: 0.5, producto: { id: 6, nombre: "Aceite", unidad: "Litro" } }))).toBe("500 ml");
    expect(textoCantidadMerma(merma({ cantidad: 2, producto: { id: 7, nombre: "Pan", unidad: "Unidad" } }))).toBe(
      "2 unidades",
    );
    expect(
      textoCantidadMerma(merma({ cantidad: 0.375, porciones: 3, porcionNombre: "presa", producto: { id: 8, nombre: "Pollo broaster", unidad: "Unidad" } })),
    ).toBe("3 presas");
    // Sin el nombre de la porción, «porciones».
    expect(textoCantidadMerma(merma({ cantidad: 0.5, porciones: 2, porcionNombre: null }))).toBe("2 porciones");
  });

  it("el aviso al guardar: «Listo: se descontaron 2 kg de Papa.»", () => {
    expect(textoListoMerma(merma({}))).toBe("Listo: se descontaron 2 kg de Papa.");
    expect(textoListoMerma(merma({ cantidad: 1 }))).toBe("Listo: se descontó 1 kg de Papa.");
    expect(
      textoListoMerma(merma({ cantidad: 0.125, porciones: 1, porcionNombre: "presa", producto: { id: 8, nombre: "Pollo broaster", unidad: "Unidad" } })),
    ).toBe("Listo: se descontó 1 presa de Pollo broaster.");
  });

  it("lo que pregunta «Anular»", () => {
    expect(PREGUNTA_ANULAR_MERMA).toBe("¿Anular esta merma? Lo perdido vuelve al stock.");
  });
});
