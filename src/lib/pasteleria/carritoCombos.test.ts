import { describe, expect, it } from "vitest";
import type { Producto } from "../../types";
import { controlaStock, paraVender } from "../../pages/pos/useCarrito";
import { agregarProducto, CARRITO_VACIO, conCantidad, consumoDe, disponibles, revisar, topeDeLinea } from "./carrito";

const producto = (p: Partial<Producto> & Pick<Producto, "id" | "nombre">): Producto =>
  ({ tipoProducto: "ALMACENABLE", precio: 5, stockTotal: 0, habilitado: true, categoria: null, componentes: [], ...p }) as Producto;

/** 10 empanadas sueltas y el combo «3x» que las descuenta (alcanzan 3 combos). */
const empanada = producto({ id: 1, nombre: "Empanada", stockTotal: 10 });
const rosquita = producto({ id: 2, nombre: "Rosquita", stockTotal: 8 });
const combo3 = producto({
  id: 10,
  nombre: "Empanada 3x",
  tipoProducto: "SERVICIO",
  descuentaComponentes: true,
  stockTotal: 3,
  componentes: [{ ingredienteId: 1, cantidad: 3, stock: 10 }],
});
const comboMixto = producto({
  id: 11,
  nombre: "Empanada y rosquita",
  tipoProducto: "SERVICIO",
  descuentaComponentes: true,
  stockTotal: 4,
  componentes: [
    { ingredienteId: 1, cantidad: 2, stock: 10 },
    { ingredienteId: 2, cantidad: 2, stock: 8 },
  ],
});
const catalogo = [empanada, rosquita, combo3, comboMixto];

describe("el combo que descuenta lo que lleva", () => {
  it("se agota y se cuenta como un artículo con stock", () => {
    expect(controlaStock(combo3)).toBe(true);
    expect(paraVender(combo3)).toBe(3);
    // Sin la marca, un elaborado sigue sin tope.
    expect(controlaStock({ tipoProducto: "SERVICIO" })).toBe(false);
    // Y el negocio que vende sin stock no agota ni el combo.
    expect(controlaStock({ ...combo3, vendeSinStock: true })).toBe(false);
  });

  it("2 combos 3x en el carrito dejan 4 sueltas y 1 combo más", () => {
    // Bug que ataja: el carrito contaba la empanada suelta y la del combo por
    // separado y dejaba armar una venta que el servidor rechazaba al cobrar.
    let c = agregarProducto(CARRITO_VACIO, combo3, 2);
    expect(consumoDe(c, 1)).toBe(6);
    expect(disponibles(c, empanada)).toBe(4);
    expect(disponibles(c, combo3)).toBe(1);
    c = agregarProducto(c, empanada, 9);
    expect(c.lineas.find((l) => l.productoId === 1)?.cantidad).toBe(4);
  });

  it("1 combo y 1 suelta dejan 0 combos (el servidor lo cuenta igual)", () => {
    let c = agregarProducto(CARRITO_VACIO, empanada, 8);
    expect(disponibles(c, combo3)).toBe(0);
    c = agregarProducto(c, combo3, 1);
    expect(c.lineas).toHaveLength(1);
  });

  it("un combo con dos componentes se acota por el que primero se acaba", () => {
    const c = agregarProducto(CARRITO_VACIO, rosquita, 5);
    // Rosquitas: 3 libres / 2 = 1; empanadas: 10 / 2 = 5.
    expect(disponibles(c, comboMixto)).toBe(1);
  });

  it("un componente sin stock calculado no pone tope por ese componente", () => {
    const sinDato = producto({ ...combo3, id: 12, componentes: [{ ingredienteId: 1, cantidad: 3, stock: null }] });
    const c = agregarProducto(CARRITO_VACIO, empanada, 10);
    // Queda el tope del propio combo (stockTotal 3), no un 0 inventado.
    expect(disponibles(c, sinDato)).toBe(3);
  });

  it("el tope de una línea descuenta lo que gastan las OTRAS, no la suya", () => {
    let c = agregarProducto(CARRITO_VACIO, combo3, 2);
    c = agregarProducto(c, empanada, 4);
    const sueltaClave = c.lineas.find((l) => l.productoId === 1)!.clave;
    const comboClave = c.lineas.find((l) => l.productoId === 10)!.clave;
    expect(topeDeLinea(c, sueltaClave, empanada)).toBe(4);
    expect(topeDeLinea(c, comboClave, combo3)).toBe(2);
    // Subir el combo a 3 pasaría de las 10: el tope lo frena en 2.
    expect(conCantidad(c, comboClave, 3, topeDeLinea(c, comboClave, combo3)).lineas.find((l) => l.productoId === 10)?.cantidad).toBe(2);
  });

  it("revisar recorta en orden de carrito: se respetan las primeras líneas", () => {
    // Antes alcanzaban 10 empanadas; el catálogo nuevo trae 7.
    let c = agregarProducto(CARRITO_VACIO, combo3, 2);
    c = agregarProducto(c, empanada, 4);
    const menos = producto({ ...empanada, stockTotal: 7 });
    const comboMenos = producto({ ...combo3, stockTotal: 2, componentes: [{ ingredienteId: 1, cantidad: 3, stock: 7 }] });
    const r = revisar(c, [menos, comboMenos], false);
    const cant = (id: number) => r.carrito.lineas.find((l) => l.productoId === id)?.cantidad;
    expect(cant(10)).toBe(2); // 6 empanadas, entran
    expect(cant(1)).toBe(1); // las sueltas se achican a lo que queda
    expect(r.cambiadas).toContain("Empanada");
  });

  it("revisar saca la línea que ya no entra y sin cambios devuelve el mismo carrito", () => {
    const c = agregarProducto(agregarProducto(CARRITO_VACIO, combo3, 1), empanada, 7);
    expect(revisar(c, catalogo, false).carrito).toBe(c);
    const sinEmpanadas = producto({ ...empanada, stockTotal: 2 });
    const comboChico = producto({ ...combo3, stockTotal: 0, componentes: [{ ingredienteId: 1, cantidad: 3, stock: 2 }] });
    const r = revisar(c, [sinEmpanadas, comboChico], false);
    expect(r.quitadas).toEqual(["Empanada 3x"]);
    expect(r.carrito.lineas.map((l) => l.cantidad)).toEqual([2]);
  });

  it("si la receta del combo cambió, la línea toma la de hoy", () => {
    const c = agregarProducto(CARRITO_VACIO, combo3, 1);
    const nueva = producto({ ...combo3, componentes: [{ ingredienteId: 1, cantidad: 4, stock: 10 }] });
    const r = revisar(c, [empanada, nueva], false);
    expect(r.carrito.lineas[0].consume).toEqual([{ productoId: 1, porUnidad: 4 }]);
  });
});
