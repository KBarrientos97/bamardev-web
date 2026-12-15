import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import type { Producto } from "../../types";
import { catalogoParaModificar } from "./cambioDeVenta";
import { useCarrito } from "./useCarrito";
import type { Venta } from "../../types";

function prod(id: number, nombre: string, stockTotal: number, over: Partial<Producto> = {}): Producto {
  return {
    id,
    nombre,
    descripcion: null,
    codBarra: null,
    tipoProducto: "ALMACENABLE",
    precio: 10,
    costo: 5,
    stockMinimo: 0,
    habilitado: true,
    icono: null,
    categoria: null,
    unidadMedida: null,
    stockTotal,
    componentes: [],
    principioActivo: null,
    concentracion: null,
    formaFarmaceutica: null,
    laboratorio: null,
    registroSanitario: null,
    condicionVenta: "LIBRE",
    manejaLote: false,
    controlado: false,
    ...over,
  } as Producto;
}

/** La caja (id 1, trae 20) y su suelto (id 2): `cajas` cajas y `sueltas` sueltas. */
function cigarros(cajas: number, sueltas: number): Producto[] {
  return [
    prod(1, "BOHEN", cajas, { suelto: { id: 2, nombre: "BOHEN (suelto)", precio: 2, contenido: 20, activo: true } }),
    prod(2, "BOHEN (suelto)", sueltas + cajas * 20, { sueltoDe: { id: 1, nombre: "BOHEN", contenido: 20, cajas, sueltas } }),
  ];
}

describe("useCarrito · stock compartido entre la caja y su suelto", () => {
  beforeEach(() => sessionStorage.clear());

  it("con 1 caja y 0 sueltas no deja cargar 1 caja + 1 suelto (el toque se ignora)", () => {
    const [caja, suelto] = cigarros(1, 0);
    const { result } = renderHook(() => useCarrito("LOCAL", [caja, suelto]));
    act(() => result.current.agregar(caja));
    act(() => result.current.agregar(suelto));
    expect(result.current.lineas.map((l) => [l.producto.id, l.cantidad])).toEqual([[1, 1]]);
    expect(result.current.sinLugarPara?.(suelto)).toBe(true);
    expect(result.current.sinLugarPara?.(caja)).toBe(true);
  });

  it("al subir la cantidad del suelto se frena donde empieza a comerse la caja que ya está cargada", () => {
    const [caja, suelto] = cigarros(3, 19); // 79 sueltos para vender
    const { result } = renderHook(() => useCarrito("LOCAL", [caja, suelto]));
    act(() => result.current.agregar(caja)); // 1 caja se lleva 20 → quedan 59
    act(() => result.current.agregar(suelto));
    act(() => result.current.setCantidad(2, 100));
    expect(result.current.lineas.find((l) => l.producto.id === 2)?.cantidad).toBe(59);
    expect(result.current.sinLugarPara?.(suelto)).toBe(true);
    // Tampoco otra caja: aunque queden 2 enteras, el pozo (79 − 20 − 59) quedó vacío.
    expect(result.current.sinLugarPara?.(caja)).toBe(true);
  });

  it("vender el 20.º suelto abre caja: con 19 sueltas y 3 cajas entran 79", () => {
    const [caja, suelto] = cigarros(3, 19);
    const { result } = renderHook(() => useCarrito("LOCAL", [caja, suelto]));
    act(() => result.current.agregar(suelto));
    act(() => result.current.setCantidad(2, 79));
    expect(result.current.lineas[0].cantidad).toBe(79);
    act(() => result.current.agregar(suelto));
    expect(result.current.lineas[0].cantidad).toBe(79);
  });

  it("con 3 Paceñas, 1 combo de 2 y 1 suelta entran; la segunda suelta no", () => {
    const paceña = prod(1, "PACEÑA", 3);
    const combo = prod(9, "2 x PACEÑA", 1, {
      tipoProducto: "SERVICIO",
      descuentaComponentes: true,
      componentes: [{ ingredienteId: 1, cantidad: 2, stock: 3 }],
    });
    const { result } = renderHook(() => useCarrito("LOCAL", [paceña, combo]));
    act(() => result.current.agregar(combo));
    act(() => result.current.agregar(paceña));
    act(() => result.current.agregar(paceña));
    expect(result.current.lineas.map((l) => [l.producto.id, l.cantidad])).toEqual([[9, 1], [1, 1]]);
    act(() => result.current.agregar(combo));
    expect(result.current.lineas[0].cantidad).toBe(1);
  });

  it("si el negocio vende sin stock, no hay tope", () => {
    const [caja, suelto] = cigarros(0, 0).map((p) => ({ ...p, vendeSinStock: true }));
    const { result } = renderHook(() => useCarrito("LOCAL", [caja, suelto]));
    act(() => result.current.agregar(caja));
    act(() => result.current.agregar(suelto));
    act(() => result.current.setCantidad(2, 50));
    expect(result.current.lineas.map((l) => l.cantidad)).toEqual([1, 50]);
  });
});

describe("useCarrito · sin sueltos ni combos que descuentan es el de siempre", () => {
  beforeEach(() => sessionStorage.clear());

  it("no expone `sinLugarPara` y el tope es el del stock de cada artículo", () => {
    const a = prod(1, "Gaseosa", 2);
    const b = prod(2, "Agua", 1);
    const { result } = renderHook(() => useCarrito("LOCAL", [a, b]));
    expect(result.current.sinLugarPara).toBeUndefined();
    for (let i = 0; i < 5; i++) act(() => result.current.agregar(a));
    act(() => result.current.agregar(b));
    expect(result.current.lineas.map((l) => l.cantidad)).toEqual([2, 1]);
    act(() => result.current.setCantidad(1, 9));
    expect(result.current.lineas[0].cantidad).toBe(2);
  });
});

describe("modificar una venta con sueltos y combos", () => {
  it("lo que la venta ya llevaba no le resta al tope: una caja y 5 sueltos siguen entrando", () => {
    const [caja, suelto] = cigarros(2, 14); // ya sin la caja ni los 5 sueltos de la venta
    const venta = {
      detalles: [
        { productoId: 1, producto: "BOHEN", cantidad: 1, precio: 25 },
        { productoId: 2, producto: "BOHEN (suelto)", cantidad: 5, precio: 2 },
      ],
    } as unknown as Venta;
    const [c, s] = catalogoParaModificar([caja, suelto], venta);
    expect(c.stockTotal).toBe(3);
    expect(s.stockTotal).toBe(79);
    const { result } = renderHook(() => useCarrito("LOCAL", [c, s], true, { inicial: [] }));
    act(() => result.current.agregar(c));
    act(() => result.current.agregar(s));
    act(() => result.current.setCantidad(2, 59)); // 79 − 20 de la caja
    expect(result.current.lineas.map((l) => l.cantidad)).toEqual([1, 59]);
  });

  it("un combo vendido devuelve lo que llevaba a cada componente", () => {
    const paceña = prod(1, "PACEÑA", 1);
    const combo = prod(9, "2 x PACEÑA", 0, {
      tipoProducto: "SERVICIO",
      descuentaComponentes: true,
      componentes: [{ ingredienteId: 1, cantidad: 2, stock: 1 }],
    });
    const venta = { detalles: [{ productoId: 9, producto: "2 x PACEÑA", cantidad: 1, precio: 45 }] } as unknown as Venta;
    const [p, c] = catalogoParaModificar([paceña, combo], venta);
    expect(p.stockTotal).toBe(3);
    expect(c.stockTotal).toBe(1);
  });
});
