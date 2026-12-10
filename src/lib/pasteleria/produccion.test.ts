import { describe, expect, it } from "vitest";
import { esProduccion } from "../../pages/inventario/Productos";
import {
  admiteDecimales,
  agruparPorCategoria,
  avisoDeCarga,
  cuerpoDeCarga,
  diaAnterior,
  filtrarArticulos,
  idsMarcados,
  leerFila,
  resumirLoEscrito,
  textoDeLoEscrito,
  textoDeStock,
  type CandidatoProduccion,
} from "./produccion";

describe("lo escrito en una fila", () => {
  it("vacío no es cero: la fila se ignora", () => {
    expect(leerFila("")).toEqual({ tipo: "vacio" });
    expect(leerFila("   ")).toEqual({ tipo: "vacio" });
  });

  it("acepta coma o punto", () => {
    expect(leerFila("2,5")).toEqual({ tipo: "ok", cantidad: 2.5 });
    expect(leerFila("10")).toEqual({ tipo: "ok", cantidad: 10 });
  });

  it("cero, negativos, letras, más de 3 decimales y más de 9999 se rechazan como el servidor", () => {
    for (const malo of ["0", "-3", "abc", "1,2345", "10000", "."])
      expect(leerFila(malo).tipo, malo).toBe("error");
    expect(leerFila("9999").tipo).toBe("ok");
    expect(leerFila("0,001").tipo).toBe("ok");
  });
});

describe("el resumen de la barra de abajo", () => {
  it("cuenta productos y unidades de lo válido", () => {
    const r = resumirLoEscrito({ 1: "10", 2: "5", 3: "10", 4: "" });
    expect(r).toEqual({ productos: 3, unidades: 25, conErrores: false });
    expect(textoDeLoEscrito(r)).toBe("3 productos · 25 u.");
  });

  it("uno solo va en singular", () => {
    expect(textoDeLoEscrito({ productos: 1, unidades: 5 })).toBe("1 producto · 5 u.");
  });

  it("marca los errores sin contarlos", () => {
    expect(resumirLoEscrito({ 1: "10", 2: "x" })).toEqual({ productos: 1, unidades: 10, conErrores: true });
  });

  it("no arrastra el ruido de decimales al sumar", () => {
    expect(resumirLoEscrito({ 1: "0,1", 2: "0,2" }).unidades).toBe(0.3);
  });

  it("el aviso de guardado dice cuánto y de cuántos", () => {
    expect(avisoDeCarga(25, 3)).toBe("Listo: se sumaron 25 u. de 3 productos.");
  });
});

describe("el cuerpo del POST", () => {
  it("lleva sólo las filas válidas, la clave y, si hay, el local y la nota", () => {
    expect(cuerpoDeCarga("abc", { 407: "10", 410: "", 411: "x" }, { sucursalId: 15, nota: " Tanda de la tarde " })).toEqual({
      clienteRequestId: "abc",
      sucursalId: 15,
      nota: "Tanda de la tarde",
      lineas: [{ productoId: 407, cantidad: 10 }],
    });
  });

  it("sin local ni nota no manda esos campos", () => {
    expect(cuerpoDeCarga("abc", { 1: "2" }, { sucursalId: null, nota: "  " })).toEqual({
      clienteRequestId: "abc",
      lineas: [{ productoId: 1, cantidad: 2 }],
    });
  });
});

describe("el buscador", () => {
  const lista = [
    { nombre: "Alfajor", categoria: { id: 1, nombre: "Vitrina" } },
    { nombre: "Cuñapé", categoria: { id: 2, nombre: "Postres" } },
    { nombre: "Pan", categoria: null },
  ];

  it("no distingue tildes ni mayúsculas, por nombre o por categoría", () => {
    expect(filtrarArticulos(lista, "CUÑAPE").map((a) => a.nombre)).toEqual(["Cuñapé"]);
    expect(filtrarArticulos(lista, "cuñape").map((a) => a.nombre)).toEqual(["Cuñapé"]);
    expect(filtrarArticulos(lista, "vitr").map((a) => a.nombre)).toEqual(["Alfajor"]);
    expect(filtrarArticulos(lista, "")).toHaveLength(3);
  });

  it("agrupa por categoría en el orden que trae el servidor y deja «sin categoría» como viene", () => {
    const g = agruparPorCategoria(lista);
    expect(g.map((x) => x.nombre)).toEqual(["Vitrina", "Postres", "Sin categoría"]);
  });
});

describe("cuánto hay", () => {
  it("cero es «Agotado» y negativo se dice con su signo", () => {
    expect(textoDeStock(5)).toEqual({ texto: "Hay 5", tono: "normal" });
    expect(textoDeStock(0)).toEqual({ texto: "Agotado", tono: "agotado" });
    expect(textoDeStock(0.0004).tono).toBe("agotado");
    expect(textoDeStock(-2)).toEqual({ texto: "Hay −2", tono: "negativo" });
  });

  it("kg y litros admiten decimales; la unidad, no", () => {
    expect(admiteDecimales({ nombre: "Kilogramo", abreviatura: "kg" })).toBe(true);
    expect(admiteDecimales({ nombre: "Litro", abreviatura: "L" })).toBe(true);
    expect(admiteDecimales({ nombre: "Unidad", abreviatura: "und" })).toBe(false);
    expect(admiteDecimales(null)).toBe(false);
  });
});

describe("elegir artículos", () => {
  it("el PUT lleva el conjunto completo que queda marcado, en el orden de la lista", () => {
    const c = (id: number, produccion: boolean): CandidatoProduccion => ({
      id,
      nombre: `A${id}`,
      icono: null,
      categoria: null,
      produccion,
      stock: 0,
    });
    expect(idsMarcados([c(1, true), c(2, false), c(3, false)], new Set([3, 1]))).toEqual([1, 3]);
    expect(idsMarcados([c(1, true)], new Set())).toEqual([]);
  });
});

describe("el día anterior", () => {
  it("cruza el mes y el año", () => {
    expect(diaAnterior("2026-12-10")).toBe("2026-12-09");
    expect(diaAnterior("2027-01-01")).toBe("2026-12-31");
    expect(diaAnterior("2026-03-01")).toBe("2026-02-28");
  });
});

describe("la etiqueta «Producción» de Artículos", () => {
  it("sólo en la pastelería, y sólo sobre un producto con stock marcado", () => {
    const marcado = { tipoProducto: "ALMACENABLE" as const, produccionPropia: true };
    expect(esProduccion(marcado, "PASTELERIA")).toBe(true);
    // En otro rubro la marca se ignora.
    expect(esProduccion(marcado, "RESTAURANTE")).toBe(false);
    expect(esProduccion({ tipoProducto: "ALMACENABLE" }, "PASTELERIA")).toBe(false);
    expect(esProduccion({ tipoProducto: "SERVICIO", produccionPropia: true }, "PASTELERIA")).toBe(false);
  });
});
