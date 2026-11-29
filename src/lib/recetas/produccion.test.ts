import { describe, expect, it } from "vitest";
import type { ArticuloMovimiento } from "../../types";
import {
  articulosDelMovimiento,
  consumosDePreparacion,
  costoDePreparacion,
  rangoDelPeriodo,
  tieneReceta,
  usadosPorInsumo,
  vasAUsar,
} from "./produccion";
import type { LineaPreparado, ListaPreparados, Preparado } from "./tiposProduccion";

/**
 * Las cuentas de una producción (CONTRATO-produccion-mermas §3.4): las MISMAS
 * del backend (`src/produccion/produccion.ts`), para que «Vas a usar» diga lo
 * que después se descuenta.
 */

function linea(insumoId: number, nombre: string, unidad: string, medida: Partial<LineaPreparado>): LineaPreparado {
  return {
    insumoId,
    nombre,
    unidad,
    sePrepara: false,
    porciones: null,
    cantidad: null,
    porcionNombre: null,
    rindeCantidad: null,
    rindePorciones: null,
    costoBase: null,
    costo: null,
    ...medida,
  };
}

function preparado(id: number, nombre: string, rinde: number | null, lineas: LineaPreparado[], extra: Partial<Preparado> = {}): Preparado {
  return {
    id,
    nombre,
    categoriaId: 1,
    unidad: "Unidad",
    stock: 0,
    porcionNombre: null,
    rindeCantidad: null,
    rindePorciones: null,
    porciones: null,
    seCuenta: true,
    partes: null,
    rinde,
    costo: null,
    enPlatos: 0,
    sinCosto: [],
    lineas,
    ...extra,
  };
}

// El caso del pollo: se compra UN «Pollo» (Bs 26) y se prepara para broaster
// y para brasa, cada uno con 1 pollo y 20 g de sal (Bs 20 el kilo).
const POLLO = (cantidad: number) => linea(5, "Pollo", "Unidad", { cantidad, costoBase: 26 });
const SAL = (cantidad: number) => linea(9, "Sal", "Kilogramo", { cantidad, costoBase: 20 });
const BROASTER = preparado(8, "Pollo broaster", 1, [POLLO(1), SAL(0.02)]);
const BRASA = preparado(10, "Pollo brasa", 1, [POLLO(1), SAL(0.02)]);

describe("lo que gasta una producción", () => {
  it("el caso del pollo: 30 broaster y 20 brasa usan 50 pollos y 1 kg de sal", () => {
    const lineas = [
      { preparado: BROASTER, cantidad: 30 },
      { preparado: BRASA, cantidad: 20 },
    ];
    expect(consumosDePreparacion(lineas)).toEqual([
      { insumoId: 5, cantidad: 30, costoBase: 26 },
      { insumoId: 9, cantidad: 0.6, costoBase: 20 },
      { insumoId: 5, cantidad: 20, costoBase: 26 },
      { insumoId: 9, cantidad: 0.4, costoBase: 20 },
    ]);
    expect(usadosPorInsumo(consumosDePreparacion(lineas))).toEqual([
      { insumoId: 5, cantidad: 50 },
      { insumoId: 9, cantidad: 1 },
    ]);
    // 50 × 26 + 1 × 20: el ejemplo del contrato.
    expect(costoDePreparacion(consumosDePreparacion(lineas))).toEqual({ costo: 1320, sinCosto: [] });
  });

  it("la receta es para lo que sale: la de 30 silpanchos, preparada para 10, usa un tercio", () => {
    const silpancho = preparado(20, "Silpancho", 30, [
      linea(1, "Carne", "Kilogramo", { cantidad: 3 }),
      linea(2, "Huevo", "Unidad", { cantidad: 10 }),
    ]);
    expect(consumosDePreparacion([{ preparado: silpancho, cantidad: 30 }]).map((c) => c.cantidad)).toEqual([3, 10]);
    // 10 × 10 ÷ 30 = 3,333…: a 3 decimales.
    expect(consumosDePreparacion([{ preparado: silpancho, cantidad: 10 }]).map((c) => c.cantidad)).toEqual([1, 3.333]);
  });

  it("un renglón por porciones usa porciones × lo que gasta una porción", () => {
    // La llajua de 2 litros lleva 4 porciones de tomate (1 kg rinde 8): 0,5 kg; para 1 litro, 0,25 kg.
    const llajua = preparado(30, "Llajua", 2, [
      linea(3, "Tomate", "Kilogramo", { porciones: 4, rindeCantidad: 1, rindePorciones: 8, porcionNombre: "porción" }),
    ]);
    expect(consumosDePreparacion([{ preparado: llajua, cantidad: 1 }])).toEqual([{ insumoId: 3, cantidad: 0.25, costoBase: null }]);
  });

  it("a 3 decimales con medio hacia arriba, como el backend (0,1665 es 0,167)", () => {
    const p = preparado(40, "Aderezo", 1000, [linea(9, "Sal", "Kilogramo", { cantidad: 0.333 })]);
    // 0,333 × 500 ÷ 1000 = 0,1665
    expect(consumosDePreparacion([{ preparado: p, cantidad: 500 }])[0].cantidad).toBe(0.167);
  });

  it("sin receta, sin cantidad, sin el rinde de una porción o lo que redondea a 0: no deja fila", () => {
    expect(consumosDePreparacion([{ preparado: preparado(1, "Sin receta", null, [POLLO(1)]), cantidad: 5 }])).toEqual([]);
    expect(consumosDePreparacion([{ preparado: BROASTER, cantidad: 0 }])).toEqual([]);
    const sinRinde = preparado(2, "Raro", 1, [linea(3, "Tomate", "Kilogramo", { porciones: 2 })]);
    expect(consumosDePreparacion([{ preparado: sinRinde, cantidad: 1 }])).toEqual([]);
    const pizca = preparado(3, "Pizca", 1000, [linea(9, "Sal", "Kilogramo", { cantidad: 0.001 })]);
    expect(consumosDePreparacion([{ preparado: pizca, cantidad: 1 }])).toEqual([]);
  });

  it("lo que no tiene costo no suma y se dice aparte", () => {
    const conAjo = preparado(8, "Pollo broaster", 1, [POLLO(1), linea(11, "Ajo", "Kilogramo", { cantidad: 0.01 })]);
    expect(costoDePreparacion(consumosDePreparacion([{ preparado: conAjo, cantidad: 10 }]))).toEqual({ costo: 260, sinCosto: [11] });
  });
});

describe("«Vas a usar»: cuánto hay y cuánto queda", () => {
  const lista: Pick<ListaPreparados, "preparados" | "insumos"> = {
    preparados: [BROASTER, BRASA],
    insumos: [
      { id: 5, nombre: "Pollo", unidad: "Unidad", stock: 50 },
      { id: 9, nombre: "Sal", unidad: "Kilogramo", stock: 0.5 },
    ],
  };

  it("una fila por insumo, en el orden de las recetas, con lo que queda (negativo si falta)", () => {
    expect(
      vasAUsar(
        [
          { preparado: BROASTER, cantidad: 30 },
          { preparado: BRASA, cantidad: 20 },
        ],
        lista,
      ),
    ).toEqual([
      { insumoId: 5, nombre: "Pollo", unidad: "Unidad", usa: 50, hay: 50, quedan: 0 },
      { insumoId: 9, nombre: "Sal", unidad: "Kilogramo", usa: 1, hay: 0.5, quedan: -0.5 },
    ]);
  });

  it("un preparado dentro de otro: su stock sale de la lista de preparados", () => {
    const combo = preparado(50, "Combo", 1, [linea(8, "Pollo broaster", "Unidad", { cantidad: 2, sePrepara: true })]);
    const conStock = { ...lista, preparados: [{ ...BROASTER, stock: 30 }, BRASA, combo] };
    expect(vasAUsar([{ preparado: combo, cantidad: 3 }], conStock)).toEqual([
      { insumoId: 8, nombre: "Pollo broaster", unidad: "Unidad", usa: 6, hay: 30, quedan: 24 },
    ]);
  });

  it("si no se sabe cuánto hay, no se inventa", () => {
    expect(vasAUsar([{ preparado: BROASTER, cantidad: 1 }], { preparados: [], insumos: [] })[0]).toMatchObject({ hay: null, quedan: null });
  });

  it("se puede preparar lo que tiene su receta: lo que sale y al menos un renglón", () => {
    expect(tieneReceta(BROASTER)).toBe(true);
    expect(tieneReceta(preparado(1, "Nuevo", null, []))).toBe(false);
    expect(tieneReceta(preparado(1, "Sin renglones", 10, []))).toBe(false);
  });
});

describe("el período de «Lo que se preparó»", () => {
  it("hoy; hoy y los 6 días anteriores; del 1 del mes a hoy (los dos días incluidos)", () => {
    expect(rangoDelPeriodo("HOY", "2026-11-29")).toEqual({ desde: "2026-11-29", hasta: "2026-11-29" });
    expect(rangoDelPeriodo("SEMANA", "2026-11-29")).toEqual({ desde: "2026-11-23", hasta: "2026-11-29" });
    expect(rangoDelPeriodo("MES", "2026-11-29")).toEqual({ desde: "2026-11-01", hasta: "2026-11-29" });
    // Cruzando el mes.
    expect(rangoDelPeriodo("SEMANA", "2026-03-03")).toEqual({ desde: "2026-02-25", hasta: "2026-03-03" });
  });
});

describe("el buscador de un movimiento", () => {
  const articulo = (id: number, sePrepara?: boolean) => ({ id, sePrepara }) as Pick<ArticuloMovimiento, "id" | "sePrepara">;
  const TODOS = [articulo(1), articulo(2, true), articulo(3, false)];

  it("una entrada no ofrece los preparados (no se compran); lo demás, todo", () => {
    expect(articulosDelMovimiento(TODOS, "ENTRADA").map((a) => a.id)).toEqual([1, 3]);
    for (const tipo of ["SALIDA", "AJUSTE", "TRANSFERENCIA"]) {
      expect(articulosDelMovimiento(TODOS, tipo).map((a) => a.id)).toEqual([1, 2, 3]);
    }
  });

  it("con la producción apagada no viene `sePrepara`: la lista de siempre, la misma", () => {
    const deSiempre = [articulo(1), articulo(3)];
    expect(articulosDelMovimiento(deSiempre, "ENTRADA")).toBe(deSiempre);
    expect(articulosDelMovimiento(TODOS, "SALIDA")).toBe(TODOS);
  });
});
