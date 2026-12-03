import { describe, expect, it } from "vitest";
import type { LineaPreparado } from "../../../lib/recetas/tiposProduccion";
import {
  enSuUnidad,
  resumenRecetaPreparado,
  textoCantidadDe,
  textoCostoIncompleto,
  textoCostoPreparado,
  textoCuestaPreparar,
  textoEnPlatos,
  textoHay,
  textoHayCorto,
  textoHayYQueda,
  textoListo,
  textoLoPreparado,
  textoNoAlcanza,
  textoRenglon,
  textoUsa,
  textoUsados,
} from "./textos";

/** Las frases de «Producción» (CONTRATO-produccion-mermas §3.5): lo que lee el dueño. */

const renglon = (extra: Partial<LineaPreparado>): LineaPreparado => ({
  insumoId: 1,
  nombre: "Pollo",
  unidad: "Unidad",
  sePrepara: false,
  porciones: null,
  cantidad: null,
  porcionNombre: null,
  rindeCantidad: null,
  rindePorciones: null,
  costoBase: null,
  costo: null,
  ...extra,
});

describe("lo que hay", () => {
  it("con su unidad: «30 unidades», «2,5 kilos», «1 litro», «3 bolsas»", () => {
    expect(enSuUnidad(30, "Unidad")).toBe("30 unidades");
    expect(enSuUnidad(1, "Unidad")).toBe("1 unidad");
    expect(enSuUnidad(2.5, "Kilogramo")).toBe("2,5 kilos");
    expect(enSuUnidad(1, "Litro")).toBe("1 litro");
    expect(enSuUnidad(3, "Bolsa")).toBe("3 bolsas");
  });

  it("«Hay 30 unidades · 240 presas», o «Debería haber…» si se estima", () => {
    const pollo = { stock: 30, unidad: "Unidad", porciones: 240, porcionNombre: "presa", seCuenta: true };
    expect(textoHay(pollo)).toBe("Hay 30 unidades · 240 presas");
    expect(textoHay({ ...pollo, seCuenta: false })).toBe("Debería haber 30 unidades · 240 presas");
    // Sin rinde, sólo lo que hay; si la porción es la misma unidad, no se repite.
    expect(textoHay({ ...pollo, porciones: null, porcionNombre: null })).toBe("Hay 30 unidades");
    expect(textoHay({ ...pollo, porciones: 30, porcionNombre: "unidad" })).toBe("Hay 30 unidades");
    expect(textoHay({ stock: 2.5, unidad: "Litro", porciones: null, porcionNombre: null, seCuenta: false })).toBe(
      "Debería haber 2,5 litros",
    );
    expect(textoHay({ ...pollo, stock: -3, porciones: -24 })).toBe("Hay -3 unidades · -24 presas");
  });

  it("al lado del nombre, en el modal: «hay 12», «hay 2,5 kg»", () => {
    expect(textoHayCorto(12, "Unidad")).toBe("hay 12");
    expect(textoHayCorto(2.5, "Kilogramo")).toBe("hay 2,5 kg");
  });
});

describe("la receta de un preparado en una línea", () => {
  it("lo que se cuenta, con el nombre pegado; lo que va a granel, con su unidad", () => {
    expect(textoCantidadDe(30, "Pollo broaster", "Unidad")).toBe("30 Pollo broaster");
    expect(textoCantidadDe(0.02, "Sal", "Kilogramo")).toBe("20 g de Sal");
    expect(textoCantidadDe(1.5, "Arroz", "Kilogramo")).toBe("1,5 kg de Arroz");
    expect(textoCantidadDe(0.5, "Salsa", "Litro")).toBe("500 ml de Salsa");
    expect(textoCantidadDe(3, "Harina", "Bolsa")).toBe("3 bolsas de Harina");
  });

  it("un renglón por porciones: «2 porciones de Tomate»", () => {
    expect(textoRenglon(renglon({ nombre: "Tomate", unidad: "Kilogramo", porciones: 2, porcionNombre: "porción" }))).toBe(
      "2 porciones de Tomate",
    );
  });

  it("«Para 1 unidad: 1 Pollo y 20 g de Sal»; con lo que sale 30, «Para 30 unidades: 30 Pollo y 600 g de Sal»", () => {
    const sal = (cantidad: number) => renglon({ insumoId: 9, nombre: "Sal", unidad: "Kilogramo", cantidad });
    expect(resumenRecetaPreparado({ rinde: 1, unidad: "Unidad", lineas: [renglon({ cantidad: 1 }), sal(0.02)] })).toBe(
      "Para 1 unidad: 1 Pollo y 20 g de Sal",
    );
    expect(resumenRecetaPreparado({ rinde: 30, unidad: "Unidad", lineas: [renglon({ cantidad: 30 }), sal(0.6)] })).toBe(
      "Para 30 unidades: 30 Pollo y 600 g de Sal",
    );
    expect(resumenRecetaPreparado({ rinde: null, unidad: "Unidad", lineas: [] })).toBeNull();
  });

  it("lo que cuesta: «Cada unidad Bs 26,40 · cada presa Bs 3,30»; sin costo, nada", () => {
    const pollo = { costo: 26.4, unidad: "Unidad", rindeCantidad: 1, rindePorciones: 8, porcionNombre: "presa" };
    expect(textoCostoPreparado(pollo)).toBe("Cada unidad Bs 26,40 · cada presa Bs 3,30");
    expect(textoCostoPreparado({ ...pollo, rindePorciones: null })).toBe("Cada unidad Bs 26,40");
    expect(textoCostoPreparado({ ...pollo, unidad: "Kilogramo", rindeCantidad: null })).toBe("Cada kilo Bs 26,40");
    expect(textoCostoPreparado({ ...pollo, costo: null })).toBeNull();
    expect(textoCostoPreparado({ ...pollo, costo: 0 })).toBeNull();
  });

  it("con el costo de seis decimales (3-dic) se lee a centavos: 792 ÷ 7 = 113,142857", () => {
    const pollo = { costo: 113.142857, unidad: "Unidad", rindeCantidad: 1, rindePorciones: 8, porcionNombre: "presa" };
    // Cada presa: 113,142857 ÷ 8 = 14,142857…
    expect(textoCostoPreparado(pollo)).toBe("Cada unidad Bs 113,14 · cada presa Bs 14,14");
    expect(textoCostoPreparado({ ...pollo, costo: 0.033333, rindePorciones: null })).toBe("Cada unidad Bs 0,03");
  });

  it("cuántos platos lo usan", () => {
    expect(textoEnPlatos(4)).toBe("Lo usan 4 platos");
    expect(textoEnPlatos(1)).toBe("Lo usa 1 plato");
    expect(textoEnPlatos(0)).toBe("Todavía no está en ningún plato");
  });
});

describe("lo que se preparó", () => {
  const lineas = [
    { preparadoId: 8, nombre: "Pollo broaster", unidad: "Unidad", cantidad: 30 },
    { preparadoId: 10, nombre: "Pollo brasa", unidad: "Unidad", cantidad: 20 },
  ];

  it("«30 Pollo broaster · 20 Pollo brasa» y el aviso «Listo: 30 Pollo broaster y 20 Pollo brasa.»", () => {
    expect(textoLoPreparado(lineas)).toBe("30 Pollo broaster · 20 Pollo brasa");
    expect(textoListo(lineas)).toBe("Listo: 30 Pollo broaster y 20 Pollo brasa.");
  });

  it("«Usó 50 unidades de Pollo y 1 kg de Sal»", () => {
    expect(
      textoUsados([
        { insumoId: 5, nombre: "Pollo", unidad: "Unidad", cantidad: 50 },
        { insumoId: 9, nombre: "Sal", unidad: "Kilogramo", cantidad: 1 },
      ]),
    ).toBe("Usó 50 unidades de Pollo y 1 kg de Sal");
    expect(textoUsados([{ insumoId: 9, nombre: "Sal", unidad: "Kilogramo", cantidad: 0.6 }])).toBe("Usó 600 g de Sal");
    expect(textoUsados([])).toBe("");
  });
});

describe("«Vas a usar»", () => {
  it("cuánto usa y cuánto queda, o cuánto falta", () => {
    expect(textoUsa({ usa: 50, unidad: "Unidad" })).toBe("50 unidades");
    expect(textoUsa({ usa: 0.6, unidad: "Kilogramo" })).toBe("600 g");
    expect(textoHayYQueda({ hay: 50, quedan: 0, unidad: "Unidad" })).toBe("hay 50 · quedan 0");
    expect(textoHayYQueda({ hay: 40, quedan: -10, unidad: "Unidad" })).toBe("hay 40 · faltan 10");
    expect(textoHayYQueda({ hay: 19.5, quedan: 18.9, unidad: "Kilogramo" })).toBe("hay 19,5 kg · quedan 18,9 kg");
    expect(textoHayYQueda({ hay: null, quedan: null, unidad: "Unidad" })).toBe("");
  });

  it("si algo no alcanza, se puede guardar igual; y lo que cuesta", () => {
    expect(textoNoAlcanza(["Pollo"])).toBe(
      "Según el sistema no te alcanza el stock de Pollo. Podés guardar igual: su stock queda en negativo hasta que registres la compra o un conteo.",
    );
    expect(textoNoAlcanza(["Pollo", "Sal"])).toMatch(/^Según el sistema no te alcanza el stock de Pollo y Sal\./);
    expect(textoCuestaPreparar(1320)).toBe("Preparar esto te cuesta Bs 1.320,00.");
    expect(textoCostoIncompleto(["Sal"])).toBe("Costo incompleto: Sal todavía no tiene ninguna compra.");
    expect(textoCostoIncompleto(["Sal", "Ajo"])).toBe("Costo incompleto: Sal y Ajo todavía no tienen ninguna compra.");
  });
});
