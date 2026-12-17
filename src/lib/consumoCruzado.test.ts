import { describe, expect, it } from "vitest";
import type { Producto } from "../types";
import { descontarVendido, devolverAlCatalogo, entranMas, hayConsumoCruzado, indexar, type LineaDeConsumo } from "./consumoCruzado";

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

/** Cigarros: la caja (id 1) trae 20; el suelto (id 2) tiene 19 sueltas + 3 cajas = 79 para vender. */
function cigarros(cajas = 3, sueltas = 19) {
  const caja = prod(1, "BOHEN", cajas, { suelto: { id: 2, nombre: "BOHEN (suelto)", precio: 2, contenido: 20, activo: true } });
  const suelto = prod(2, "BOHEN (suelto)", sueltas + cajas * 20, {
    sueltoDe: { id: 1, nombre: "BOHEN", contenido: 20, cajas, sueltas },
  });
  return [caja, suelto];
}
const linea = (producto: Producto, cantidad: number): LineaDeConsumo => ({ producto, cantidad });

describe("consumoCruzado · cuándo actúa", () => {
  it("un catálogo común (sin sueltos ni combos que descuentan) no activa nada", () => {
    expect(hayConsumoCruzado([prod(1, "A", 5), prod(2, "B", 0, { tipoProducto: "COMPUESTO" })])).toBe(false);
    expect(hayConsumoCruzado([])).toBe(false);
  });
  it("una caja con suelto, un suelto o un combo que descuenta lo activan", () => {
    expect(hayConsumoCruzado(cigarros())).toBe(true);
    expect(hayConsumoCruzado([prod(3, "C", 0, { tipoProducto: "SERVICIO", descuentaComponentes: true, componentes: [{ ingredienteId: 1, cantidad: 2 }] })])).toBe(true);
  });
});

describe("consumoCruzado · la caja y su suelto salen del mismo stock", () => {
  it("con 1 caja y 0 sueltas no se puede cargar 1 caja + 1 suelto", () => {
    const [caja, suelto] = cigarros(1, 0);
    const idx = indexar([caja, suelto]);
    // Solos: 1 caja entra; 20 sueltos entran.
    expect(entranMas(idx, [], caja)).toBe(1);
    expect(entranMas(idx, [], suelto)).toBe(20);
    // Con la caja en el carrito, el suelto ya no tiene de dónde.
    expect(entranMas(idx, [linea(caja, 1)], suelto)).toBe(0);
    // Con 1 suelto en el carrito (abre la única caja), la caja ya no entra.
    expect(entranMas(idx, [linea(suelto, 1)], caja)).toBe(0);
    expect(entranMas(idx, [linea(suelto, 1)], suelto)).toBe(19);
  });

  it("3 cajas + 19 sueltas: se pueden vender 79 sueltos o 3 cajas, y mezclar sin pasarse", () => {
    const [caja, suelto] = cigarros();
    const idx = indexar([caja, suelto]);
    expect(entranMas(idx, [], suelto)).toBe(79);
    expect(entranMas(idx, [], caja)).toBe(3);
    // 2 cajas se llevan 40: quedan 39 sueltos y 1 caja.
    expect(entranMas(idx, [linea(caja, 2)], suelto)).toBe(39);
    expect(entranMas(idx, [linea(caja, 2)], caja)).toBe(1);
    // 50 sueltos abren 2 cajas más (19 + 40 = 59): queda una caja, y 79 − 50 = 29 sueltos.
    expect(entranMas(idx, [linea(suelto, 50)], suelto)).toBe(29);
    expect(entranMas(idx, [linea(suelto, 50)], caja)).toBe(1); // pozo 79 − 50 = 29 → 1 caja de 20
    expect(entranMas(idx, [linea(suelto, 60)], caja)).toBe(0); // pozo 19: ya no hay una caja entera
  });

  it("la línea que se está cambiando no cuenta contra sí misma (`excepto`)", () => {
    const [caja, suelto] = cigarros();
    const idx = indexar([caja, suelto]);
    const mia = linea(suelto, 10);
    expect(entranMas(idx, [mia], suelto, mia)).toBe(79);
    expect(entranMas(idx, [mia], suelto)).toBe(69);
  });

  it("si el suelto está apagado o no está en el catálogo, la caja se cuenta sola", () => {
    const [caja] = cigarros(3, 19);
    expect(entranMas(indexar([caja]), [], caja)).toBe(3);
  });

  it("sin stock que controlar (el negocio vende sin stock) no hay tope", () => {
    const [caja, suelto] = cigarros(0, 0);
    const libre = { ...suelto, vendeSinStock: true };
    expect(entranMas(indexar([caja, libre]), [], libre)).toBe(Number.POSITIVE_INFINITY);
  });
});

describe("consumoCruzado · combos que descuentan lo que llevan", () => {
  const paceña = prod(1, "PACEÑA", 3);
  const combo = prod(9, "2 x PACEÑA", 1, {
    tipoProducto: "SERVICIO",
    descuentaComponentes: true,
    componentes: [{ ingredienteId: 1, cantidad: 2, stock: 3 }],
  });

  it("con 3 Paceñas: 1 combo de 2 y 1 suelta; la segunda suelta no entra", () => {
    const idx = indexar([paceña, combo]);
    expect(entranMas(idx, [], combo)).toBe(1);
    expect(entranMas(idx, [linea(combo, 1)], paceña)).toBe(1);
    expect(entranMas(idx, [linea(combo, 1), linea(paceña, 1)], paceña)).toBe(0);
    expect(entranMas(idx, [linea(paceña, 2)], combo)).toBe(0);
    expect(entranMas(idx, [linea(paceña, 1)], combo)).toBe(1);
  });

  it("un combo con la caja y un suelto suma lo que le saca al mismo pozo", () => {
    const [caja, suelto] = cigarros(1, 0); // pozo de 20
    const c = prod(9, "caja + suelto", 0, {
      tipoProducto: "SERVICIO",
      descuentaComponentes: true,
      componentes: [{ ingredienteId: 1, cantidad: 1 }, { ingredienteId: 2, cantidad: 1 }],
    });
    // La caja se lleva 20 y el suelto 1: son 21 de un pozo de 20.
    expect(entranMas(indexar([caja, suelto, c]), [], c)).toBe(0);
  });

  it("el stock del componente que no está en el catálogo sale de lo que dice el combo; sin dato, sin tope", () => {
    const solo = { ...combo, componentes: [{ ingredienteId: 77, cantidad: 2, stock: 5 }] };
    expect(entranMas(indexar([solo]), [], solo)).toBe(2);
    const sinDato = { ...combo, componentes: [{ ingredienteId: 77, cantidad: 2, stock: null }] };
    expect(entranMas(indexar([sinDato]), [], sinDato)).toBe(Number.POSITIVE_INFINITY);
  });

  it("un combo que vende sin stock no tiene tope", () => {
    const libre = { ...combo, vendeSinStock: true };
    expect(entranMas(indexar([paceña, libre]), [], libre)).toBe(Number.POSITIVE_INFINITY);
  });
});

describe("consumoCruzado · un artículo común sigue la regla de siempre", () => {
  it("con stock 2,5 todavía entra un tercero (mientras haya algo), como `topeStock`", () => {
    const kilo = prod(5, "Queso", 2.5);
    const idx = indexar([kilo, ...cigarros()]);
    expect(entranMas(idx, [linea(kilo, 2)], kilo)).toBe(1);
    expect(entranMas(idx, [linea(kilo, 3)], kilo)).toBe(0);
  });
  it("un elaborado (sin stock) nunca se agota", () => {
    const plato = prod(6, "Plato", 0, { tipoProducto: "SERVICIO" });
    expect(entranMas(indexar([plato]), [], plato)).toBe(Number.POSITIVE_INFINITY);
  });
});

describe("consumoCruzado · la copia sin internet", () => {
  it("vender 1 suelto con 19 sueltas: baja una; no abre caja", () => {
    const r = descontarVendido(cigarros(), new Map([[2, 1]]));
    const [caja, suelto] = r;
    expect(suelto.sueltoDe).toMatchObject({ cajas: 3, sueltas: 18 });
    expect(suelto.stockTotal).toBe(78);
    expect(caja.stockTotal).toBe(3);
  });

  it("vender 20 sueltos con 19 sueltas: abre una caja (2 cajas + 19 sueltas), y la caja baja", () => {
    const [caja, suelto] = descontarVendido(cigarros(), new Map([[2, 20]]));
    expect(suelto.sueltoDe).toMatchObject({ cajas: 2, sueltas: 19 });
    expect(suelto.stockTotal).toBe(59);
    expect(caja.stockTotal).toBe(2);
  });

  it("vender 1 caja: la caja baja y también lo que se podía vender suelto", () => {
    const [caja, suelto] = descontarVendido(cigarros(), new Map([[1, 1]]));
    expect(caja.stockTotal).toBe(2);
    expect(suelto.sueltoDe).toMatchObject({ cajas: 2, sueltas: 19 });
    expect(suelto.stockTotal).toBe(59);
  });

  it("si no alcanzan ni abriendo todas las cajas, queda en cero y no negativo", () => {
    const [caja, suelto] = descontarVendido(cigarros(1, 0), new Map([[2, 30]]));
    expect(suelto.stockTotal).toBe(0);
    expect(caja.stockTotal).toBe(0);
  });

  it("vender un combo baja lo que lleva y los combos dicen cuántos alcanzan", () => {
    const paceña = prod(1, "PACEÑA", 7);
    const combo = prod(9, "2 x PACEÑA", 3, {
      tipoProducto: "SERVICIO",
      descuentaComponentes: true,
      componentes: [{ ingredienteId: 1, cantidad: 2, stock: 7 }],
    });
    const [p, c] = descontarVendido([paceña, combo], new Map([[9, 2]]));
    expect(p.stockTotal).toBe(3);
    expect(c.stockTotal).toBe(1);
    expect(c.componentes[0].stock).toBe(3);
  });

  it("vender una Paceña suelta también achica los combos", () => {
    const paceña = prod(1, "PACEÑA", 4);
    const combo = prod(9, "2 x PACEÑA", 2, { tipoProducto: "SERVICIO", descuentaComponentes: true, componentes: [{ ingredienteId: 1, cantidad: 2 }] });
    const [, c] = descontarVendido([paceña, combo], new Map([[1, 1]]));
    expect(c.stockTotal).toBe(1);
  });

  it("no toca el catálogo original (devuelve copias) ni el stock del elaborado", () => {
    const original = cigarros();
    descontarVendido(original, new Map([[2, 5]]));
    expect(original[1].stockTotal).toBe(79);
    const plato = prod(6, "Plato", 0, { tipoProducto: "SERVICIO" });
    expect(descontarVendido([plato], new Map([[6, 2]]))[0].stockTotal).toBe(0);
  });

  it("devolver al estante es lo contrario: vendido y devuelto vuelve a lo de antes", () => {
    const antes = cigarros();
    const vendido = new Map([[1, 1], [2, 5]]);
    const despues = devolverAlCatalogo(descontarVendido(antes, vendido), vendido);
    expect(despues.map((p) => p.stockTotal)).toEqual(antes.map((p) => p.stockTotal));
    expect(despues[1].sueltoDe).toMatchObject({ cajas: 3, sueltas: 19 });
  });
});
