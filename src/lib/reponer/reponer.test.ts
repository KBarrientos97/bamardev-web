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

  it("bajo el mínimo, el número que se lee nunca dice lo mismo que el mínimo: se suman decimales (3-dic)", () => {
    const bajo = (unidad: string, stock: number, minimo: number) =>
      [textoQueda(renglon(1, "X", { unidad, stock, minimo, motivo: "BAJO_MINIMO" })), textoPorque(renglon(1, "X", { unidad, minimo, motivo: "BAJO_MINIMO" }))].join(" · ");
    // Con un decimal se leía «Queda 1 litro · Mínimo 1 litro».
    expect(bajo("Litro", 0.95, 1)).toBe("Quedan 0,95 litros · Mínimo 1 litro");
    expect(bajo("Kilogramo", 4.96, 5)).toBe("Quedan 4,96 kilos · Mínimo 5 kilos");
    expect(bajo("Kilogramo", 4.999, 5)).toBe("Quedan 4,999 kilos · Mínimo 5 kilos");
    // Lo que ya se lee menor sigue con un decimal.
    expect(bajo("Litro", 0.6, 1)).toBe("Quedan 0,6 litros · Mínimo 1 litro");
    expect(bajo("Kilogramo", 4.46, 4.5)).toBe("Quedan 4,46 kilos · Mínimo 4,5 kilos");
    // Justo en el mínimo (el backend avisa con «igual o menos») se lee igual: no es contradicción.
    expect(bajo("Litro", 1, 1)).toBe("Queda 1 litro · Mínimo 1 litro");
    // Sin el mínimo de por medio, un decimal como siempre.
    expect(textoQueda(renglon(2, "Arroz", { unidad: "Kilogramo", stock: 0.95, consumoDiario: 4, motivo: "SE_ACABA" }))).toBe("Queda 1 kilo");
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

describe("«Para reponer» en el bulto con que se compra (7-dic)", () => {
  const paquete = { compraUnidad: "Paquete", compraContenido: 100 };

  it("lo que queda dice el bulto y, entre paréntesis, lo de siempre", () => {
    expect(textoQueda(renglon(1, "Bolsas", { stock: 100, ...paquete }))).toBe("Queda 1 paquete (100 unidades)");
    expect(textoQueda(renglon(1, "Bolsas", { stock: 130, ...paquete }))).toBe("Quedan 1,3 paquetes (130 unidades)");
    expect(textoQueda(renglon(1, "Bandejas", { stock: 200, compraUnidad: "Jaba", compraContenido: 400 }))).toBe(
      "Queda menos de 1 jaba (200 unidades)",
    );
  });

  it("las porciones, si las había, van adentro del paréntesis", () => {
    expect(textoQueda(renglon(1, "Pollo", { stock: 100, porcionNombre: "presa", porciones: 5, ...paquete }))).toBe(
      "Queda 1 paquete (100 unidades, 5 presas)",
    );
  });

  it("sin unidad de compra, con un bulto de 1 o sin stock, la frase es EXACTAMENTE la de antes", () => {
    expect(textoQueda(renglon(1, "Bolsas", { stock: 100 }))).toBe("Quedan 100 unidades");
    expect(textoQueda(renglon(1, "Bolsas", { stock: 100, compraUnidad: null, compraContenido: null }))).toBe("Quedan 100 unidades");
    expect(textoQueda(renglon(1, "Arroz", { unidad: "Kilogramo", stock: 1, compraUnidad: "Kilo", compraContenido: 1 }))).toBe("Queda 1 kilo");
    expect(textoQueda(renglon(1, "Bolsas", { stock: 0, ...paquete }))).toBe("Sin stock");
  });

  it("el mínimo se dice en bultos sólo si llega a uno entero", () => {
    const bajo = { motivo: "BAJO_MINIMO", ...paquete };
    expect(textoPorque(renglon(1, "Bolsas", { minimo: 100, ...bajo }))).toBe("Mínimo 1 paquete (100 unidades)");
    expect(textoPorque(renglon(1, "Bolsas", { minimo: 250, ...bajo }))).toBe("Mínimo 2,5 paquetes (250 unidades)");
    // Menos de un bulto: como siempre.
    expect(textoPorque(renglon(1, "Bolsas", { minimo: 50, ...bajo }))).toBe("Mínimo 50 unidades");
    // Sin forma de compra: como siempre.
    expect(textoPorque(renglon(1, "Bolsas", { minimo: 100, motivo: "BAJO_MINIMO" }))).toBe("Mínimo 100 unidades");
    expect(textoPorque(renglon(1, "Bolsas", { motivo: "SE_ACABA", ...paquete }))).toBe("No llega a mañana");
  });
});
