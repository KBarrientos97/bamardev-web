import { describe, expect, it } from "vitest";
import { avisosPorUrgencia, cantidadCorta, textoPlato, textoPorque, textoQueda } from "./reponer";
import type { RenglonReponer } from "./tipos";

/**
 * «Para reponer» en el tablero (CONTRATO-dia-a-dia-tablero-movil-2dic §5.3):
 * las tres listas del backend en una sola, por urgencia, y cada renglón dicho
 * con palabras.
 */

function renglon(id: number, nombre: string, extra: Partial<RenglonReponer> = {}): RenglonReponer {
  return {
    id,
    nombre,
    unidad: "Unidad",
    stock: 0,
    minimo: 0,
    consumoDiario: null,
    diasQueAlcanza: null,
    motivo: "SIN_STOCK",
    porcionNombre: null,
    porciones: null,
    ...extra,
  };
}

describe("«Para reponer»", () => {
  it("por urgencia: sin stock, los platos que no alcanzan, lo que no llega a mañana y lo que está bajo el mínimo", () => {
    const avisos = avisosPorUrgencia({
      insumos: [
        renglon(1, "Pollo", { stock: 0.625, minimo: 5, motivo: "BAJO_MINIMO" }),
        renglon(2, "Arroz", { unidad: "Kilogramo", stock: 3, consumoDiario: 4, motivo: "SE_ACABA" }),
        renglon(3, "Aceite", { unidad: "Litro", stock: 0, motivo: "SIN_STOCK" }),
      ],
      preparados: [renglon(4, "Pollo a la brasa", { stock: 0, motivo: "SIN_STOCK", tieneReceta: true })],
      platos: [{ id: 12, nombre: "Brasa entero", limite: "Pollo a la brasa" }],
    });
    expect(avisos.map((a) => a.clave)).toEqual(["insumo-3", "preparado-4", "plato-12", "insumo-2", "insumo-1"]);
  });

  it("lo que queda: «Sin stock», «Quedan 0,6 unidades (5 presas)», «Queda 1 kilo»", () => {
    expect(textoQueda(renglon(1, "Pollo", { stock: 0 }))).toBe("Sin stock");
    expect(textoQueda(renglon(1, "Pollo", { stock: -2 }))).toBe("Sin stock");
    expect(textoQueda(renglon(1, "Pollo", { stock: 0.625, porcionNombre: "presa", porciones: 5 }))).toBe(
      "Quedan 0,6 unidades (5 presas)",
    );
    expect(textoQueda(renglon(2, "Arroz", { unidad: "Kilogramo", stock: 1 }))).toBe("Queda 1 kilo");
    expect(textoQueda(renglon(2, "Pollo", { stock: 0.125, porcionNombre: "presa", porciones: 1 }))).toBe(
      "Quedan 0,1 unidades (1 presa)",
    );
    // Con un decimal no se vería nada: con los que hagan falta.
    expect(cantidadCorta(0.04)).toBe("0,04");
    expect(textoQueda(renglon(3, "Sal", { unidad: "Bolsa", stock: 2.5 }))).toBe("Quedan 2,5 bolsas");
  });

  it("por qué: «No llega a mañana», «Mínimo 5 unidades»; sin stock no hace falta decir más", () => {
    expect(textoPorque(renglon(2, "Arroz", { motivo: "SE_ACABA" }))).toBe("No llega a mañana");
    expect(textoPorque(renglon(1, "Pollo", { motivo: "BAJO_MINIMO", minimo: 5 }))).toBe("Mínimo 5 unidades");
    expect(textoPorque(renglon(1, "Aceite", { motivo: "BAJO_MINIMO", minimo: 1, unidad: "Litro" }))).toBe("Mínimo 1 litro");
    expect(textoPorque(renglon(3, "Aceite", { motivo: "SIN_STOCK" }))).toBeNull();
  });

  it("un plato que no alcanza dice lo que le falta", () => {
    expect(textoPlato({ nombre: "Brasa entero", limite: "Pollo a la brasa" })).toBe(
      "No alcanza para: Brasa entero (falta Pollo a la brasa)",
    );
    expect(textoPlato({ nombre: "Brasa entero", limite: null })).toBe("No alcanza para: Brasa entero");
  });
});
