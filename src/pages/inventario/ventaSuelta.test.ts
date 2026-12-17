import { describe, expect, it } from "vitest";
import type { Producto } from "../../types";
import {
  armarVentaSuelta,
  atajosDePrecio,
  compararConCaja,
  contenidoValido,
  estadoInicial,
  gananciaDelSuelto,
  nombrePorDefecto,
  precioParejo,
  textoDeStockSuelto,
  type EstadoVentaSuelta,
} from "./ventaSuelta";

const vacio: EstadoVentaSuelta = { activo: false, contenido: "", precio: "", nombre: "", nombreTocado: false };
const caja = (suelto?: Producto["suelto"]) => ({ nombre: "CIGARRO BOHEN SANDÍA", suelto });

describe("ventaSuelta · el ejemplo de Kevin (caja Bs 25, trae 20, suelto a Bs 2)", () => {
  it("sugiere 25 ÷ 20 = Bs 1,25 y los dos múltiplos de 0,50 que le siguen", () => {
    expect(precioParejo(25, 20)).toBe(1.25);
    expect(atajosDePrecio(25, 20)).toEqual([1.25, 1.5, 2]);
  });

  it("poniéndole 2: las 20 sueltas juntas suman Bs 40, Bs 15 más que la caja", () => {
    expect(compararConCaja(25, 20, 2)).toEqual({ total: 40, diferencia: 15, tipo: "mas" });
  });

  it("con costo de la caja a 18,50: te cuesta 0,93 cada una y ganás 1,07 (la resta cierra con lo que se lee)", () => {
    expect(gananciaDelSuelto(18.5, 20, 2)).toEqual({ costoUnidad: 0.93, gananciaUnidad: 1.07, pierde: false });
  });
});

describe("ventaSuelta · bordes de las cuentas", () => {
  it("el parejo redondea el centavo hacia arriba y nunca regala la fracción", () => {
    expect(precioParejo(10, 3)).toBe(3.34); // 3,3333…
    expect(atajosDePrecio(10, 3)).toEqual([3.34, 3.5, 4]);
    expect(precioParejo(25.1, 20)).toBe(1.26); // 1,255
  });

  it("si el parejo ya es múltiplo de 0,50, los atajos siguen de largo", () => {
    expect(atajosDePrecio(30, 20)).toEqual([1.5, 2, 2.5]);
  });

  it("sin precio o con menos de 2 unidades no hay sugerencia ni atajos", () => {
    expect(precioParejo(0, 20)).toBeNull();
    expect(precioParejo(25, 1)).toBeNull();
    expect(atajosDePrecio(25, 0)).toEqual([]);
  });

  it("un precio bajo el de la caja dice cuánto menos, y el justo dice «igual»", () => {
    expect(compararConCaja(25, 20, 1)).toEqual({ total: 20, diferencia: 5, tipo: "menos" });
    expect(compararConCaja(25, 20, 1.25)).toEqual({ total: 25, diferencia: 0, tipo: "igual" });
    expect(compararConCaja(25, 20, 0)).toBeNull();
  });

  it("sin costo, o con costo 0, no hay ganancia que decir (no es «gana todo»)", () => {
    expect(gananciaDelSuelto(null, 20, 2)).toBeNull();
    expect(gananciaDelSuelto(undefined, 20, 2)).toBeNull();
    expect(gananciaDelSuelto(0, 20, 2)).toBeNull();
  });

  it("un precio bajo el costo es pérdida, con el número en negativo", () => {
    expect(gananciaDelSuelto(18.5, 20, 0.5)).toEqual({ costoUnidad: 0.93, gananciaUnidad: -0.43, pierde: true });
  });

  it("el costo con seis decimales (18,5 ÷ 20 = 0,925) se lee a centavos, medio hacia arriba", () => {
    expect(gananciaDelSuelto(18.5, 20, 1)?.costoUnidad).toBe(0.93);
  });

  it("la cantidad es un entero de 2 a 10.000", () => {
    expect(contenidoValido("20")).toBe(20);
    expect(contenidoValido(" 2 ")).toBe(2);
    expect(contenidoValido("10000")).toBe(10000);
    for (const malo of ["", "1", "0", "20,5", "2.5", "abc", "-3", "10001"]) expect(contenidoValido(malo)).toBeNull();
  });
});

describe("ventaSuelta · lo que viaja en `ventaSuelta`", () => {
  it("una caja sin suelto y el interruptor apagado no manda nada", () => {
    expect(armarVentaSuelta(vacio, caja())).toEqual({ input: undefined });
  });

  it("prendido con cantidad y precio manda activo, contenido y precio (sin nombre si no lo tocó)", () => {
    const r = armarVentaSuelta({ ...vacio, activo: true, contenido: "20", precio: "2" }, caja());
    expect(r).toEqual({ input: { activo: true, contenido: 20, precio: 2 } });
  });

  it("el precio con coma («1,5») se lee como en Bolivia", () => {
    const r = armarVentaSuelta({ ...vacio, activo: true, contenido: "20", precio: "1,5" }, caja());
    expect(r).toEqual({ input: { activo: true, contenido: 20, precio: 1.5 } });
  });

  it("el nombre sólo viaja si la persona lo tocó", () => {
    const r = armarVentaSuelta(
      { ...vacio, activo: true, contenido: "20", precio: "2", nombre: " Bohen unidad ", nombreTocado: true },
      caja(),
    );
    expect(r).toEqual({ input: { activo: true, contenido: 20, precio: 2, nombre: "Bohen unidad" } });
  });

  it("prendido sin cantidad o sin precio, o con valores raros, dice qué falta", () => {
    const pide = (e: Partial<EstadoVentaSuelta>) => armarVentaSuelta({ ...vacio, activo: true, ...e }, caja());
    expect(pide({ precio: "2" })).toMatchObject({ error: expect.stringContaining("cuántas unidades trae") });
    expect(pide({ contenido: "1", precio: "2" })).toMatchObject({ error: expect.any(String) });
    expect(pide({ contenido: "20,5", precio: "2" })).toMatchObject({ error: expect.any(String) });
    expect(pide({ contenido: "20" })).toMatchObject({ error: "Poné el precio de cada unidad suelta." });
    expect(pide({ contenido: "20", precio: "0" })).toMatchObject({ error: expect.stringContaining("mayor a 0") });
    expect(pide({ contenido: "20", precio: "abc" })).toMatchObject({ error: expect.any(String) });
  });

  it("un suelto que ya existe y no se tocó no manda nada", () => {
    const existente = { id: 9, nombre: nombrePorDefecto("CIGARRO BOHEN SANDÍA"), precio: 2, contenido: 20, activo: true };
    const original = caja(existente);
    expect(armarVentaSuelta(estadoInicial(original), original)).toEqual({ input: undefined });
  });

  it("cambiarle el precio al que ya existe manda todo de nuevo, con el nombre propio si lo tenía", () => {
    const existente = { id: 9, nombre: "Bohen unidad", precio: 2, contenido: 20, activo: true };
    const original = caja(existente);
    const e = { ...estadoInicial(original), precio: "2,5" };
    expect(armarVentaSuelta(e, original)).toEqual({ input: { activo: true, contenido: 20, precio: 2.5, nombre: "Bohen unidad" },
    });
  });

  it("apagar uno prendido manda activo: false; lo que ya estaba apagado queda sin tocar", () => {
    const prendido = caja({ id: 9, nombre: "x (suelto)", precio: 2, contenido: 20, activo: true });
    expect(armarVentaSuelta({ ...estadoInicial(prendido), activo: false }, prendido)).toEqual({ input: { activo: false },
    });
    const apagado = caja({ id: 9, nombre: "x (suelto)", precio: 2, contenido: 20, activo: false });
    expect(armarVentaSuelta(estadoInicial(apagado), apagado)).toEqual({ input: undefined });
  });

  it("uno apagado recuerda la cantidad y el precio cargados, para prenderlo sin reescribir", () => {
    const apagado = caja({ id: 9, nombre: "CIGARRO BOHEN SANDÍA (suelto)", precio: 2, contenido: 20, activo: false });
    expect(estadoInicial(apagado)).toMatchObject({ activo: false, contenido: "20", precio: "2", nombreTocado: false });
    const r = armarVentaSuelta({ ...estadoInicial(apagado), activo: true }, apagado);
    expect(r).toEqual({ input: { activo: true, contenido: 20, precio: 2 } });
  });

  it("sin precio a la vista (precio null del servidor) el estado arranca sin precio", () => {
    const sinPrecio = caja({ id: 9, nombre: "x", precio: null, contenido: 20, activo: true });
    expect(estadoInicial(sinPrecio).precio).toBe("");
  });
});

describe("ventaSuelta · el stock de un suelto", () => {
  it("dice «3 cajas + 19 sueltos», con singular y sin «0 cajas +»", () => {
    expect(textoDeStockSuelto({ cajas: 3, sueltas: 19 })).toBe("3 cajas + 19 sueltos");
    expect(textoDeStockSuelto({ cajas: 1, sueltas: 1 })).toBe("1 caja + 1 suelto");
    expect(textoDeStockSuelto({ cajas: 0, sueltas: 19 })).toBe("19 sueltos");
    expect(textoDeStockSuelto({ cajas: 2, sueltas: 0 })).toBe("2 cajas");
    expect(textoDeStockSuelto({ cajas: 0, sueltas: 0 })).toBe("0 sueltos");
    // En negativo (se vendió de más con el negocio sin control de stock) no se inventan números negativos.
    expect(textoDeStockSuelto({ cajas: 0, sueltas: -3 })).toBe("0 sueltos");
  });
});
