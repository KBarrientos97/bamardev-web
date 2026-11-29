import { beforeEach, describe, expect, it, vi } from "vitest";
import type { InsumoReceta, LineaRecetaPlato, RecetaPlato } from "../../../lib/recetas/tipos";

/**
 * Apagar la receta de un plato que pasa a otro tipo en Artículos: guarda los
 * renglones que siguen sirviendo, cada uno con su medida (29-nov: `porciones`
 * o `cantidad`, nunca las dos).
 */

vi.mock("../../../lib/recetas/api", () => ({
  apiRecetas: { receta: vi.fn(), insumos: vi.fn(), guardar: vi.fn() },
}));

import { apiRecetas } from "../../../lib/recetas/api";
import { apagarReceta } from "./apagarReceta";

const insumo = (id: number, nombre: string, configurado: boolean): InsumoReceta => ({
  id,
  nombre,
  unidad: "Kilogramo",
  porcionNombre: configurado ? "porción" : null,
  configurado,
  seCuenta: false,
  partes: null,
  costoPorcion: null,
});

const linea = (insumoId: number, medida: Pick<LineaRecetaPlato, "porciones" | "cantidad">): LineaRecetaPlato => ({
  insumoId,
  nombre: `Insumo ${insumoId}`,
  grupo: "FIJO",
  puro: false,
  porcionNombre: null,
  partes: null,
  seCuenta: false,
  costoPorcion: null,
  costo: null,
  ...medida,
});

const RECETA: RecetaPlato = {
  platoId: 12,
  nombre: "Pique",
  precio: 40,
  conReceta: true,
  lineas: [
    // Arroz por porciones, comino por cantidad (sin rinde), una yuca que perdió su rinde y una papa dada de baja.
    linea(2, { porciones: 1, cantidad: null }),
    linea(7, { porciones: null, cantidad: 0.005 }),
    linea(6, { porciones: 2, cantidad: null }),
    linea(3, { porciones: null, cantidad: 0.2 }),
  ],
  costo: 10,
  costoMinimo: 10,
  costoMaximo: 10,
  alcanza: null,
  limite: null,
  sinCosto: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(apiRecetas.receta).mockResolvedValue(RECETA);
  vi.mocked(apiRecetas.insumos).mockResolvedValue([insumo(2, "Arroz", true), insumo(7, "Comino", false), insumo(6, "Yuca", false)]);
});

describe("apagarReceta", () => {
  it("guarda sin receta lo que sirve: por porciones con rinde, por cantidad con que siga vigente", async () => {
    await apagarReceta(12);
    expect(apiRecetas.guardar).toHaveBeenCalledWith(12, {
      conReceta: false,
      lineas: [
        { insumoId: 2, porciones: 1, grupo: "FIJO", puro: false },
        { insumoId: 7, cantidad: 0.005, grupo: "FIJO", puro: false },
      ],
    });
    const [comino] = vi.mocked(apiRecetas.guardar).mock.calls[0][1].lineas.slice(1);
    expect(comino).not.toHaveProperty("porciones");
  });
});
