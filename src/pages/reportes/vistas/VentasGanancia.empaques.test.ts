import { describe, expect, it } from "vitest";
import type { ReporteCierreGanancia } from "../../../types";
import {
  armarGananciaTurno,
  documentoVentasGanancia,
  NOTA_EMPAQUES_TURNO,
  NOTAS_GANANCIA_TURNO,
  notasEmpaquesDelTurno,
} from "./VentasGanancia.datos";

/**
 * Los empaques para llevar en la ganancia del turno (7-dic): las bolsas y
 * bandejas cuestan y no se cobran aparte, así que restan. Van en su bloque y
 * los totales vienen del backend ya con ellos.
 */

const base = (): ReporteCierreGanancia => ({
  unidades: 4,
  total: 72,
  lineas: 1,
  costo: 48,
  ganancia: 24,
  categorias: [
    {
      nombre: "POLLOS",
      unidades: 4,
      total: 72,
      costo: 48,
      ganancia: 24,
      items: [{ productoId: 1, nombre: "Broaster", cantidad: 4, precio: 18, total: 72, costo: 48, ganancia: 24 }],
    },
  ],
});

const conEmpaques = (): ReporteCierreGanancia => ({
  ...base(),
  empaques: {
    costo: 8.04,
    items: [
      { insumoId: 645, nombre: "Bandeja plastoformo", unidad: "Unidad", cantidad: 12, costo: 5.4 },
      { insumoId: 644, nombre: "Salsa ají", unidad: "Unidad", cantidad: 12, costo: 2.64 },
      { insumoId: 650, nombre: "Servilleta", unidad: "Unidad", cantidad: 30, costo: 0 },
    ],
  },
  // El backend ya los suma/resta en la raíz; las categorías quedan como estaban.
  costo: 56.04,
  ganancia: 15.96,
});

describe("los empaques en el cuadro de ganancia de un turno", () => {
  it("pasan al cuadro; los totales son los del backend, ya con ellos", () => {
    const v = armarGananciaTurno(conEmpaques());
    expect(v.empaques?.costo).toBe(8.04);
    expect(v.empaques?.items.map((i) => i.nombre)).toEqual(["Bandeja plastoformo", "Salsa ají", "Servilleta"]);
    expect(v).toMatchObject({ unidades: 4, total: 72, costo: 56.04, ganancia: 15.96 });
    // Las categorías y las unidades vendidas no cambian.
    expect(v.categorias[0]).toMatchObject({ unidades: 4, costo: 48, ganancia: 24 });
  });

  it("sin el campo (el backend de PROD) el cuadro es el de siempre, sin bloque", () => {
    const v = armarGananciaTurno(base());
    expect(v).not.toHaveProperty("empaques");
    expect(notasEmpaquesDelTurno(v)).toEqual([]);
  });

  it("con la lista vacía tampoco hay bloque", () => {
    const v = armarGananciaTurno({ ...base(), empaques: { costo: 0, items: [] } });
    expect(v).not.toHaveProperty("empaques");
    const doc = documentoVentasGanancia(v, { subtitulo: "Turno" });
    expect(doc.grupos.map((g) => g.titulo)).toEqual(["POLLOS"]);
  });

  it("el PDF lleva el grupo antes del TOTAL, con la ganancia en negativo", () => {
    const doc = documentoVentasGanancia(armarGananciaTurno(conEmpaques()), {
      subtitulo: "Turno",
      titulo: "Productos vendidos",
      notas: [...NOTAS_GANANCIA_TURNO, ...notasEmpaquesDelTurno(armarGananciaTurno(conEmpaques()))],
    });
    expect(doc.grupos.map((g) => g.titulo)).toEqual(["POLLOS", "Empaques para llevar"]);
    const g = doc.grupos[1];
    expect(g.celdas.map((c) => c.texto)).toEqual(["", "—", "Bs 8,04", "−Bs 8,04"]);
    expect(g.celdas[3]).toMatchObject({ tono: "negativo" });
    expect(g.filas.map((f) => f.nombre)).toEqual(["Bandeja plastoformo", "Salsa ají", "Servilleta"]);
    expect(g.filas[0].celdas[1].texto).toBe("—");
    expect(g.filas[0].celdas[3]).toMatchObject({ tono: "negativo" });
    // Sin costo cargado: se dice, y no resta nada.
    expect(g.filas[2].celdas[2]).toMatchObject({ texto: "Sin costo", tono: "apagado" });
    expect(g.filas[2].celdas[3].tono).not.toBe("negativo");
    // El TOTAL es el del backend, con los empaques.
    expect(doc.total.celdas[2].texto).toContain("56,04");
    expect(doc.total.celdas[3].texto).toContain("15,96");
    expect(doc.notas).toContain(NOTA_EMPAQUES_TURNO);
  });

  it("la nota sólo aparece con el bloque", () => {
    expect(notasEmpaquesDelTurno(armarGananciaTurno(conEmpaques()))).toEqual([NOTA_EMPAQUES_TURNO]);
    expect(NOTA_EMPAQUES_TURNO).toContain("restan de la ganancia");
  });
});
