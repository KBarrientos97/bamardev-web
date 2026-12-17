import { describe, expect, it } from "vitest";
import type { Producto } from "../../types";
import {
  atajosDePrecioCombo,
  cuantosAlcanzan,
  cuentaDeUnCombo,
  cuentaDelCombo,
  gananciaUnitaria,
  nombreSugerido,
  resultadoDelPrecio,
  type LineaDeCombo,
} from "./cuentasCombo";

const paceña = (cantidad: number, costo: number | null | undefined = 14.29): LineaDeCombo => ({
  ingredienteId: 1,
  nombre: "PACEÑA BOTELLA 710ML",
  cantidad,
  precio: 25,
  costo,
});

describe("cuentasCombo · el ejemplo de Kevin (2 Paceñas a Bs 45)", () => {
  const cuenta = cuentaDelCombo([paceña(2)], true);

  it("por separado 50 · te cuesta 28,58", () => {
    expect(cuenta).toEqual({ porSeparado: 50, costo: 28.58, sinCosto: [] });
  });

  it("a Bs 45: ganás 16,42 (36 %), el cliente ahorra 5 (10 %) y vendidas sueltas ganarías 21,42", () => {
    const r = resultadoDelPrecio(cuenta, 45);
    expect(r.ganancia).toBe(16.42);
    expect(r.margen).toBeCloseTo(16.42 / 45, 10);
    expect(Math.round((r.margen ?? 0) * 100)).toBe(36);
    expect(r.ahorro).toBe(5);
    expect(r.ahorroPct).toBeCloseTo(0.1, 10);
    expect(r.gananciaPorSeparado).toBe(21.42);
    expect(r).toMatchObject({ pierde: false, masCaro: false, incompleto: false });
  });

  it("los atajos: −5 % Bs 48, −10 % Bs 45 (ganás 16,42), −15 % Bs 43", () => {
    expect(atajosDePrecioCombo(cuenta)).toEqual([
      { pct: 5, precio: 48, ganancia: 19.42 },
      { pct: 10, precio: 45, ganancia: 16.42 },
      { pct: 15, precio: 43, ganancia: 14.42 },
    ]);
  });
});

describe("cuentasCombo · bordes", () => {
  it("el costo con seis decimales se suma en enteros: 3 × 0,925 es 2,78 (medio hacia arriba), no 2,7750000000000004", () => {
    const c = cuentaDelCombo([{ ...paceña(3, 0.925), precio: 2 }], true);
    expect(c.costo).toBe(2.78);
  });

  it("sin costos a la vista (sin costos.ver) no hay costo ni ganancia, sólo por separado y ahorro", () => {
    const c = cuentaDelCombo([paceña(2, undefined)], false);
    expect(c).toEqual({ porSeparado: 50, costo: null, sinCosto: [] });
    const r = resultadoDelPrecio(c, 45);
    expect(r).toMatchObject({ ahorro: 5, ganancia: null, margen: null, gananciaPorSeparado: null, pierde: false, incompleto: false });
    expect(atajosDePrecioCombo(c).map((a) => a.ganancia)).toEqual([null, null, null]);
  });

  it("algo sin costo cargado: se avisa cuál y la ganancia queda «hasta» (incompleto)", () => {
    const c = cuentaDelCombo([paceña(1), { ...paceña(1, 0), ingredienteId: 2, nombre: "MANÍ" }], true);
    expect(c.sinCosto).toEqual(["MANÍ"]);
    expect(c.costo).toBe(14.29);
    expect(resultadoDelPrecio(c, 40).incompleto).toBe(true);
  });

  it("todo sin costo: costo 0, sin margen (no es «100 %»)", () => {
    const c = cuentaDelCombo([paceña(2, null)], true);
    expect(c.costo).toBe(0);
    expect(resultadoDelPrecio(c, 45).margen).toBeNull();
  });

  it("un precio bajo el costo pierde, con la pérdida en negativo", () => {
    const r = resultadoDelPrecio(cuentaDelCombo([paceña(2)], true), 20);
    expect(r.ganancia).toBe(-8.58);
    expect(r.pierde).toBe(true);
  });

  it("un precio sobre «por separado» sale más caro: el ahorro es negativo", () => {
    const r = resultadoDelPrecio(cuentaDelCombo([paceña(2)], true), 55);
    expect(r).toMatchObject({ ahorro: -5, masCaro: true });
  });

  it("precio 0: pierde todo el costo y no hay margen", () => {
    const r = resultadoDelPrecio(cuentaDelCombo([paceña(2)], true), 0);
    expect(r.ganancia).toBe(-28.58);
    expect(r.margen).toBeNull();
  });

  it("una cantidad rara (0, 1,5, negativa) no suma ni al precio ni al costo", () => {
    for (const cantidad of [0, 1.5, -2, Number.NaN]) {
      expect(cuentaDelCombo([paceña(cantidad)], true)).toMatchObject({ porSeparado: 0, costo: 0 });
    }
  });

  it("sin nada elegido no hay atajos, y por separado en 0 no inventa un ahorro porcentual", () => {
    const vacia = cuentaDelCombo([], true);
    expect(atajosDePrecioCombo(vacia)).toEqual([]);
    expect(resultadoDelPrecio(vacia, 10).ahorroPct).toBeNull();
  });

  it("con por separado menor a 20 los atajos van de a 0,50", () => {
    const c = cuentaDelCombo([{ ...paceña(1), precio: 12 }], false); // 12: 11,40 · 10,80 · 10,20
    expect(atajosDePrecioCombo(c).map((a) => a.precio)).toEqual([11.5, 11, 10]);
  });

  it("los atajos descartan repetidos, el mismo precio de «por separado» y los que no cubren el costo", () => {
    // 2 × 1,50 = 3: −5 % redondea a 3 (no descuenta); −10 % y −15 % caen los dos en 2,50 (queda el primero).
    const margen = cuentaDelCombo([{ ...paceña(2), precio: 1.5, costo: 0.5 }], true);
    expect(atajosDePrecioCombo(margen)).toEqual([{ pct: 10, precio: 2.5, ganancia: 1.5 }]);
    // Con un costo de 1,40 por unidad (2,80 el combo), 2,50 ya no lo cubre: ningún atajo.
    const caro = cuentaDelCombo([{ ...paceña(2), precio: 1.5, costo: 1.4 }], true);
    expect(atajosDePrecioCombo(caro)).toEqual([]);
  });
});

describe("cuentasCombo · cuántos alcanzan, nombre y ganancia unitaria", () => {
  const prod = (id: number, stockTotal: number, over: Partial<Producto> = {}) =>
    ({ id, nombre: `P${id}`, tipoProducto: "ALMACENABLE", stockTotal, componentes: [], ...over }) as Producto;

  it("con 40 Paceñas y 2 por combo, alcanzan 20", () => {
    expect(cuantosAlcanzan([{ ingredienteId: 1, cantidad: 2 }], [prod(1, 40)])).toBe(20);
    expect(cuantosAlcanzan([{ ingredienteId: 1, cantidad: 2 }], [prod(1, 39)])).toBe(19);
  });

  it("manda el que primero se acaba", () => {
    const lineas = [
      { ingredienteId: 1, cantidad: 2 },
      { ingredienteId: 2, cantidad: 1 },
    ];
    expect(cuantosAlcanzan(lineas, [prod(1, 40), prod(2, 3)])).toBe(3);
  });

  it("una caja y su suelto en el mismo combo comparten las mismas unidades", () => {
    const suelto = prod(2, 20, { sueltoDe: { id: 1, nombre: "caja", contenido: 20, cajas: 1, sueltas: 0 } });
    const caja = prod(1, 1, { suelto: { id: 2, nombre: "suelto", contenido: 20, activo: true } });
    // 1 caja (20 unidades) + 1 suelto: la caja se lleva las 20; no queda para el suelto.
    expect(cuantosAlcanzan([{ ingredienteId: 1, cantidad: 1 }, { ingredienteId: 2, cantidad: 1 }], [caja, suelto])).toBe(0);
  });

  it("sin stock que controlar (vende sin stock) no hay tope; sin nada elegido tampoco", () => {
    expect(cuantosAlcanzan([{ ingredienteId: 1, cantidad: 1 }], [prod(1, 0, { vendeSinStock: true })])).toBeNull();
    expect(cuantosAlcanzan([], [])).toBeNull();
  });

  it("el nombre: uno solo «2 x A»; varios «A + 2 x B»", () => {
    expect(nombreSugerido([{ nombre: "PACEÑA BOTELLA 710ML", cantidad: 2 }])).toBe("2 x PACEÑA BOTELLA 710ML");
    expect(nombreSugerido([{ nombre: "A", cantidad: 1 }, { nombre: "B", cantidad: 2 }])).toBe("A + 2 x B");
    expect(nombreSugerido([])).toBe("");
  });

  it("la ganancia unitaria de la lista: «ganás Bs 10,71 c/u»; sin costo o sin precio, nada", () => {
    expect(gananciaUnitaria({ precio: 25, costo: 14.29 })).toBe(10.71);
    expect(gananciaUnitaria({ precio: 25, costo: 0 })).toBeNull();
    expect(gananciaUnitaria({ precio: null as unknown as number, costo: 5 })).toBeNull();
    expect(gananciaUnitaria({ precio: 25, costo: undefined as unknown as number })).toBeNull();
  });
});

describe("cuentasCombo · el detalle de un combo ya guardado", () => {
  const catalogo = [{ id: 1, precio: 25 }, { id: 2, precio: null as unknown as number }];
  const combo = (componentes: { ingredienteId: number; cantidad: number }[], precio: number | null, costo: number | null | undefined) =>
    ({ componentes, precio, costo }) as unknown as Producto;

  it("2 Paceñas a 45 con costo 28,58: por separado 50 y ganás 16,42", () => {
    expect(cuentaDeUnCombo(combo([{ ingredienteId: 1, cantidad: 2 }], 45, 28.58), catalogo)).toEqual({ porSeparado: 50, ganancia: 16.42 });
  });
  it("si falta un precio (o el artículo ya no está) no hay «por separado»", () => {
    expect(cuentaDeUnCombo(combo([{ ingredienteId: 2, cantidad: 1 }], 45, 28.58), catalogo).porSeparado).toBeNull();
    expect(cuentaDeUnCombo(combo([{ ingredienteId: 9, cantidad: 1 }], 45, 28.58), catalogo).porSeparado).toBeNull();
    expect(cuentaDeUnCombo(combo([], 45, 10), catalogo).porSeparado).toBeNull();
  });
  it("sin costo (o sin costos.ver, que lo quita) no hay ganancia", () => {
    for (const costo of [0, null, undefined])
      expect(cuentaDeUnCombo(combo([{ ingredienteId: 1, cantidad: 2 }], 45, costo), catalogo).ganancia).toBeNull();
  });
  it("con el precio oculto no hay ganancia", () => {
    expect(cuentaDeUnCombo(combo([{ ingredienteId: 1, cantidad: 2 }], null, 28.58), catalogo).ganancia).toBeNull();
  });
});
