import { describe, expect, it } from "vitest";
import { puedeVer, type ContextoPermisos } from "../permisos";
import type { ProductoTraspaso } from "./apiTraspasos";
import { acotar, conCantidad, conUnidad, productosALaVista, puntasIniciales, resumenElegido, sePuedeReponer } from "./traspasos";

const prod = (id: number, nombre: string, extra: Partial<ProductoTraspaso> = {}): ProductoTraspaso => ({
  id,
  nombre,
  codBarra: null,
  icono: null,
  esInsumo: false,
  categoria: null,
  unidad: "Unidad",
  stockOrigen: 10,
  stockDestino: 5,
  minimo: 0,
  falta: false,
  sugerido: 0,
  ...extra,
});

describe("traspasos: cuánto se puede mandar", () => {
  it("no pasa de lo que hay ni baja de cero", () => {
    expect(acotar(3, 10, true)).toBe(3);
    expect(acotar(12, 10, true)).toBe(10);
    expect(acotar(-1, 10, true)).toBe(0);
    expect(acotar(Number.NaN, 10, true)).toBe(0);
    expect(acotar(2, -4, true)).toBe(0);
  });

  it("sin control de stock no hay tope", () => {
    expect(acotar(12, 0, false)).toBe(12);
  });

  it("no arrastra decimales de más", () => {
    expect(acotar(0.1 + 0.2, 5, true)).toBe(0.3);
  });

  it("en cero el producto sale de la lista", () => {
    expect(conCantidad({ 1: 2, 5: 1 }, 1, 0)).toEqual({ 5: 1 });
    expect(conCantidad({}, 7, 3)).toEqual({ 7: 3 });
  });
});

describe("traspasos: qué se muestra", () => {
  const lista = [
    prod(1, "Champú", { falta: true, stockDestino: 0 }),
    prod(2, "Correa"),
    prod(3, "Talco", { falta: true, stockOrigen: 0 }),
    prod(4, "Acondicionador", { categoria: "Baño", codBarra: "777" }),
  ];
  const ver = (p: Partial<Parameters<typeof productosALaVista>[1]>) =>
    productosALaVista(lista, { filtro: "todos", texto: "", cantidades: {}, controlaStock: true, ...p }).map((x) => x.id);

  it("«le falta» trae sólo lo que hay de dónde sacar", () => {
    expect(ver({ filtro: "faltan" })).toEqual([1]);
    expect(sePuedeReponer(lista[2], false)).toBe(true);
  });

  it("lo ya elegido sigue a la vista aunque allá no falte", () => {
    expect(ver({ filtro: "faltan", cantidades: { 2: 1 } })).toEqual([1, 2]);
  });

  it("en «todos» lo que no hay acá va al final", () => {
    expect(ver({})).toEqual([1, 2, 4, 3]);
  });

  it("busca en todos, sin tildes, por nombre, categoría o código", () => {
    expect(ver({ filtro: "faltan", texto: "champu" })).toEqual([1]);
    expect(ver({ filtro: "faltan", texto: "bano" })).toEqual([4]);
    expect(ver({ filtro: "faltan", texto: "777" })).toEqual([4]);
  });
});

describe("traspasos: de dónde y a dónde", () => {
  const s = (ids: number[], origenFijo: number | null = null) => ({
    origenFijo,
    sucursales: ids.map((id) => ({ id, nombre: `S${id}`, esPrincipal: id === 2 })),
  });

  it("con dos sucursales ya están puestas las dos", () => {
    expect(puntasIniciales(s([1, 2]))).toEqual({ origenId: 2, destinoId: 1 });
    expect(puntasIniciales(s([1, 2], 1))).toEqual({ origenId: 1, destinoId: 2 });
  });

  it("con más, el destino se elige", () => {
    expect(puntasIniciales(s([1, 2, 3]))).toEqual({ origenId: 2, destinoId: null });
  });
});

describe("traspasos: textos", () => {
  it("el resumen y las unidades se leen bien", () => {
    expect(resumenElegido({ 1: 2 })).toEqual({ productos: 1, texto: "1 producto · 2 en total" });
    expect(resumenElegido({ 1: 2, 2: 1.5 }).texto).toBe("2 productos · 3,5 en total");
    expect(conUnidad(1, "Unidad")).toBe("1 unidad");
    expect(conUnidad(3, "Unidad")).toBe("3 unidades");
    expect(conUnidad(2.5, "Litro")).toBe("2,5 litro");
    expect(conUnidad(4, null)).toBe("4");
  });
});

describe("traspasos: quién ve la pantalla", () => {
  const ctx = (extra: Partial<ContextoPermisos> = {}): ContextoPermisos => ({
    permisos: ["inventario.traspasar"],
    features: ["inventario"],
    rubro: "MASCOTAS",
    sucursalesActivas: 2,
    ...extra,
  });

  it("quien tiene el permiso, en un rubro con agenda y con a dónde mandar", () => {
    expect(puedeVer(ctx(), "traspasos")).toBe(true);
    // Un local con su depósito.
    expect(puedeVer(ctx({ sucursalesActivas: 1, features: ["inventario", "multi_almacen"] }), "traspasos")).toBe(true);
  });

  it("con un solo local, sin el permiso o en otro rubro no aparece", () => {
    expect(puedeVer(ctx({ sucursalesActivas: 1 }), "traspasos")).toBe(false);
    expect(puedeVer(ctx({ sucursalesActivas: undefined }), "traspasos")).toBe(false);
    expect(puedeVer(ctx({ rubro: "RESTAURANTE" }), "traspasos")).toBe(false);
    expect(puedeVer(ctx({ features: ["pos"] }), "traspasos")).toBe(false);
    expect(puedeVer(ctx({ permisos: ["inventario.mover"] }), "traspasos")).toBe(false);
  });
});
