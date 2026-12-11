import { describe, expect, it } from "vitest";
import type { Producto } from "../../types";
import { aplicarTipo, candidatosDeCombo, cantidadEnteraValida, esComboQueDescuenta, valorDelTipo } from "./comboDescuenta";

const p = (id: number, extra: Partial<Producto> = {}) =>
  ({ id, nombre: `P${id}`, tipoProducto: "ALMACENABLE", habilitado: true, categoria: null, ...extra }) as Producto;

describe("el combo que descuenta lo que lleva", () => {
  it("sólo es combo en la pastelería y siendo SERVICIO con la marca", () => {
    const c = { tipoProducto: "SERVICIO", descuentaComponentes: true } as const;
    expect(esComboQueDescuenta(c, "PASTELERIA")).toBe(true);
    // Fuera de la pastelería la marca se ignora: el artículo es un Elaborado más.
    expect(esComboQueDescuenta(c, "RESTAURANTE")).toBe(false);
    expect(esComboQueDescuenta({ tipoProducto: "SERVICIO" }, "PASTELERIA")).toBe(false);
    expect(esComboQueDescuenta({ tipoProducto: "COMPUESTO", descuentaComponentes: true }, "PASTELERIA")).toBe(false);
  });

  it("elegir «Combo» guarda un SERVICIO con la marca, y los demás tipos la apagan", () => {
    expect(aplicarTipo("COMBO_DESCUENTA")).toEqual({ tipo: "SERVICIO", conReceta: false, produccion: false, comboDescuenta: true });
    expect(aplicarTipo("PRODUCCION").comboDescuenta).toBe(false);
    expect(aplicarTipo("SERVICIO").comboDescuenta).toBe(false);
    expect(aplicarTipo("COMPUESTO")).toMatchObject({ tipo: "COMPUESTO", comboDescuenta: false });
  });

  it("el selector vuelve a mostrar el valor que se eligió", () => {
    for (const v of ["COMBO_DESCUENTA", "PRODUCCION", "RECETA", "SERVICIO", "ALMACENABLE", "COMPUESTO"])
      expect(valorDelTipo(aplicarTipo(v))).toBe(v);
  });

  it("los candidatos son artículos con stock: sin Elaborados, combos, insumos, bajas ni él mismo", () => {
    const lista = [
      p(1),
      p(2, { tipoProducto: "SERVICIO" }),
      p(3, { tipoProducto: "COMPUESTO" }),
      p(4, { categoria: { id: 90, nombre: "Insumos" } }),
      p(5, { habilitado: false }),
      p(6),
      p(7),
    ];
    const r = candidatosDeCombo(lista, [{ id: 90, esInsumo: true }], 6, [{ ingredienteId: 7 }]);
    expect(r.map((x) => x.id)).toEqual([1]);
  });

  it("la cantidad de un componente es entera y de 1 para arriba", () => {
    expect(cantidadEnteraValida(3)).toBe(true);
    expect(cantidadEnteraValida(0)).toBe(false);
    expect(cantidadEnteraValida(1.5)).toBe(false);
    expect(cantidadEnteraValida(Number.NaN)).toBe(false);
  });
});
