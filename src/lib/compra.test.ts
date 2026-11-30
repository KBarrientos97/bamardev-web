import { describe, expect, it } from "vitest";
import {
  FORMA_BASE,
  compraGuardada,
  compraInicial,
  cuentaDeCompraEnEdicion,
  elegirForma,
  esDeFicha,
  formasDeLinea,
  renglonDeCompra,
  type CompraEnEdicion,
} from "./compra";
import type { DetalleMovimiento } from "../types";

const QUINTAL = { nombre: "Quintal", contenido: 46 };

function compra(extra: Partial<CompraEnEdicion> = {}): CompraEnEdicion {
  return { cantidad: "1", forma: FORMA_BASE, trae: "", costo: "9", total: "", precio: "unitario", ...extra };
}

function guardada(extra: Partial<DetalleMovimiento> = {}): DetalleMovimiento {
  return { id: 1, productoId: 1, producto: "Arroz", cantidad: 1, costo: 276, descripcion: null, ...extra };
}

describe("las opciones de «Viene en»", () => {
  it("según la unidad del artículo", () => {
    expect(formasDeLinea("Unidad").map((f) => f.etiqueta)).toEqual(["Unidad", "Paquete", "Caja"]);
    expect(formasDeLinea("Kilogramo").map((f) => f.etiqueta)).toEqual(["Kilogramo", "Quintal", "Arroba", "Bolsa"]);
    expect(formasDeLinea("Litro").map((f) => f.etiqueta)).toEqual(["Litro", "Bidón"]);
  });

  it("el quintal y la arroba ya saben cuánto traen; la bolsa y el paquete no", () => {
    const kilos = formasDeLinea("Kilogramo");
    expect(kilos.find((f) => f.valor === "Quintal")?.contenido).toBe(46);
    expect(kilos.find((f) => f.valor === "Arroba")?.contenido).toBe(11.5);
    expect(kilos.find((f) => f.valor === "Bolsa")?.contenido).toBeNull();
    expect(formasDeLinea("Unidad").find((f) => f.valor === "Paquete")?.contenido).toBeNull();
  });

  it("la de la ficha va primero, con lo que trae según la ficha y sin repetirse", () => {
    const formas = formasDeLinea("Kilogramo", { nombre: "Quintal", contenido: 115 });
    expect(formas.map((f) => f.etiqueta)).toEqual(["Quintal", "Kilogramo", "Arroba", "Bolsa"]);
    expect(formas[0].contenido).toBe(115);
    expect(esDeFicha("Quintal", { nombre: "Quintal", contenido: 115 })).toBe(true);
    expect(esDeFicha("Arroba", { nombre: "Quintal", contenido: 115 })).toBe(false);
  });

  it("una ficha por kilo o por unidad es la unidad misma: no suma opción", () => {
    expect(formasDeLinea("Unidad", { nombre: "Unidad", contenido: 1 }).map((f) => f.etiqueta)).toEqual([
      "Unidad",
      "Paquete",
      "Caja",
    ]);
    expect(esDeFicha("Unidad", { nombre: "Unidad", contenido: 1 })).toBe(false);
  });

  it("el bulto de una línea guardada se puede volver a elegir", () => {
    expect(formasDeLinea("Litro", undefined, "Turril").map((f) => f.etiqueta)).toContain("Turril");
  });
});

describe("la cuenta", () => {
  it("un paquete de 6 a Bs 80: entran 6 y cada una sale 13,33, pero la plata son 80", () => {
    const c = compra({ forma: "Paquete", trae: "6", total: "80", precio: "total" });
    expect(cuentaDeCompraEnEdicion(c)).toEqual({ entra: 6, total: 80, unitario: 13.33 });
    expect(renglonDeCompra(c, "Soda")).toEqual({
      cantidad: 6,
      costo: 13.33,
      totalPagado: 80,
      presentacion: "Paquete",
      cantidadPresentacion: 1,
    });
  });

  it("por costo viaja lo de siempre", () => {
    const c = compra({ cantidad: "4", costo: "9" });
    expect(cuentaDeCompraEnEdicion(c)).toEqual({ entra: 4, total: 36, unitario: 9 });
    expect(renglonDeCompra(c, "Soda")).toEqual({ cantidad: 4, costo: 9 });
  });

  it("por total, sin bulto: sale el costo de cada una", () => {
    const c = compra({ cantidad: "6", total: "80", precio: "total" });
    expect(renglonDeCompra(c, "Soda")).toEqual({ cantidad: 6, costo: 13.33, totalPagado: 80 });
  });

  it("dice qué falta", () => {
    expect(renglonDeCompra(compra({ cantidad: "" }), "Soda")).toBe('La cantidad de "Soda" tiene que ser mayor a cero.');
    expect(renglonDeCompra(compra({ forma: "Paquete", total: "80", precio: "total" }), "Soda")).toBe(
      'Escribí cuánto trae cada paquete de "Soda".',
    );
    expect(renglonDeCompra(compra({ forma: "Paquete", trae: "6", precio: "total" }), "Soda")).toBe(
      'Escribí cuánto pagaste por "Soda".',
    );
    expect(renglonDeCompra(compra({ costo: "-1" }), "Soda")).toBe('El costo de "Soda" tiene que ser un número válido.');
  });
});

describe("al elegir el artículo y al cambiar «Viene en»", () => {
  it("con ficha arranca en su bulto y con el total vacío", () => {
    expect(compraInicial("1", 6, QUINTAL)).toMatchObject({ forma: "Quintal", trae: "46", total: "", precio: "total" });
    expect(compraInicial("1", 9)).toMatchObject({ forma: FORMA_BASE, costo: "9", precio: "unitario" });
  });

  it("el último costo no se vuelve el total de un paquete", () => {
    const paquete = formasDeLinea("Unidad").find((f) => f.valor === "Paquete")!;
    expect(elegirForma(compra({ costo: "13" }), paquete)).toMatchObject({ forma: "Paquete", total: "", precio: "total" });
  });

  it("un total ya escrito se queda", () => {
    const quintal = formasDeLinea("Kilogramo").find((f) => f.valor === "Quintal")!;
    const cambio = elegirForma(compra({ total: "276", precio: "total" }), quintal);
    expect(cambio).toMatchObject({ forma: "Quintal", trae: "46", total: "276" });
  });

  it("de vuelta a la unidad con un total escrito, el total se queda", () => {
    const unidad = formasDeLinea("Unidad")[0];
    const cambio = elegirForma(compra({ forma: "Paquete", trae: "6", total: "80", precio: "total" }), unidad);
    expect(cambio).toMatchObject({ forma: FORMA_BASE, trae: "", total: "80", precio: "total" });
  });

  it("de vuelta a la unidad sin haber escrito un total, vuelve a mandar el costo", () => {
    const [unidad, paquete] = formasDeLinea("Unidad");
    const inicial = compra({ costo: "13" });
    const enPaquete = { ...inicial, ...elegirForma(inicial, paquete) };
    const vuelta = { ...enPaquete, ...elegirForma(enPaquete, unidad) };
    expect(renglonDeCompra(vuelta, "Soda")).toEqual({ cantidad: 1, costo: 13 });
  });
});

describe("editar una línea guardada", () => {
  it("la de un bulto vuelve como se cargó", () => {
    const c = compraGuardada(
      guardada({ cantidad: 92, costo: 6.3, presentacion: "Quintal", cantidadPresentacion: 2, totalPagado: 580 }),
      QUINTAL,
    );
    expect(c).toMatchObject({ cantidad: "2", forma: "Quintal", trae: "46", total: "580", precio: "total" });
  });

  it("el «1 × 276» de un insumo con ficha se muestra por total, para pasarlo a quintal", () => {
    const c = compraGuardada(guardada(), QUINTAL);
    expect(c).toMatchObject({ cantidad: "1", forma: FORMA_BASE, total: "276", precio: "total" });
    const quintal = formasDeLinea("Kilogramo", QUINTAL)[0];
    const arreglada = { ...c, ...elegirForma(c, quintal, QUINTAL) };
    expect(renglonDeCompra(arreglada, "Arroz")).toEqual({
      cantidad: 46,
      costo: 6,
      totalPagado: 276,
      presentacion: "Quintal",
      cantidadPresentacion: 1,
    });
  });

  it("la de un producto sigue por costo", () => {
    expect(compraGuardada(guardada({ cantidad: 3, costo: 9 }))).toMatchObject({ costo: "9", precio: "unitario" });
  });
});
