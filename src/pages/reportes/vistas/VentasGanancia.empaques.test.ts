import { describe, expect, it } from "vitest";
import type { ReporteCierreGanancia } from "../../../types";
import { armarGananciaTurno, documentoVentasGanancia, textoCostoEmpaques } from "./VentasGanancia.datos";

/**
 * Los empaques para llevar ya no son un bloque de la ganancia del turno (8-dic).
 * Kevin: "todo debe estar dentro de cada eco, medio, cuarto, entero"; el bloque
 * aparte confundía al negocio. El backend suma el costo de los empaques en la
 * fila de SU plato y acá la fila se pinta tal cual viene.
 */
describe("la ganancia de un turno con platos para llevar", () => {
  it("la fila del plato trae su costo tal cual, sin bloque de empaques en la vista ni en el PDF", () => {
    // 4 platos a 9,83 + 2 para llevar a 0,57 de empaques, ya dentro del costo del plato.
    const g: ReporteCierreGanancia = {
      unidades: 4,
      total: 72,
      lineas: 1,
      costo: 40.46,
      ganancia: 31.54,
      categorias: [
        {
          nombre: "POLLOS",
          unidades: 4,
          total: 72,
          costo: 40.46,
          ganancia: 31.54,
          items: [{ productoId: 1, nombre: "Medio", cantidad: 4, precio: 18, total: 72, costo: 40.46, ganancia: 31.54 }],
        },
      ],
    };
    const v = armarGananciaTurno(g);
    expect(v).not.toHaveProperty("empaques");
    expect(v.categorias[0].productos[0].costo).toBe(40.46);
    const doc = documentoVentasGanancia(v, { subtitulo: "Turno" });
    expect(doc.grupos.map((x) => x.titulo)).toEqual(["POLLOS"]);
  });

  it("con costoEmpaques el plato dice cuánto de su costo fue de empaques, en pantalla y en el PDF", () => {
    const g: ReporteCierreGanancia = {
      unidades: 2,
      total: 36,
      lineas: 1,
      costo: 22.8,
      ganancia: 13.2,
      categorias: [
        {
          nombre: "POLLOS",
          unidades: 2,
          total: 36,
          costo: 22.8,
          ganancia: 13.2,
          items: [{ productoId: 1, nombre: "Medio", cantidad: 2, precio: 18, total: 36, costo: 22.8, ganancia: 13.2, costoEmpaques: 2.9 }],
        },
      ],
    };
    const p = armarGananciaTurno(g).categorias[0].productos[0];
    expect(textoCostoEmpaques(p)).toMatch(/^Incluye Bs 2[.,]90 de empaques para llevar$/);
    const doc = documentoVentasGanancia(armarGananciaTurno(g), { subtitulo: "Turno" });
    expect(doc.grupos[0].filas[0].detalle).toContain("de empaques para llevar");
  });

  it("sin costoEmpaques (o en 0) no hay frase", () => {
    const p = { nombre: "Medio", unidades: 1, total: 18, costo: 10, ganancia: 8 };
    expect(textoCostoEmpaques(p)).toBeNull();
    expect(textoCostoEmpaques({ ...p, costoEmpaques: 0 })).toBeNull();
  });
});
