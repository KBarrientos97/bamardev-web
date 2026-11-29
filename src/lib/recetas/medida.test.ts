import { describe, expect, it } from "vitest";
import {
  MAX_CANTIDAD_RENGLON,
  aBase,
  cambiarDeUnidad,
  cantidadEnUnidad,
  cantidadValida,
  convertir,
  deBase,
  medidaDeTexto,
  nombreDeLaUnidad,
  pasoDe,
  porcionesValidas,
  unPasoMas,
  unPasoMenos,
  unidadInicial,
  unidadParaMostrar,
  unidadesDe,
  unidadesParaElegir,
} from "./medida";

/**
 * En qué se mide un renglón de receta y cómo se pasa de una unidad a otra
 * (CONTRATO-produccion-mermas §2.3, 29-nov): porciones del insumo o una
 * cantidad exacta, que viaja en la unidad base con 3 decimales.
 */

// Con 1 kilo de arroz se sirven 12 platos; 20 litros de aceite rinden 500
// porciones (40 ml); un plátano, 2 porciones; un pollo, 8 presas.
const ARROZ = { unidad: "Kilogramo", rindeCantidad: 1, rindePorciones: 12, porcionNombre: "plato" };
const ACEITE = { unidad: "Litro", rindeCantidad: 20, rindePorciones: 500, porcionNombre: "porción" };
const PLATANO = { unidad: "Unidad", rindeCantidad: 1, rindePorciones: 2, porcionNombre: "porción" };
const POLLO = { unidad: "Unidad", rindeCantidad: 1, rindePorciones: 8, porcionNombre: "presa" };
// Sin rinde: la sal y el aceite de fritura se pesan, los huevos se cuentan.
const SAL = { unidad: "Kilogramo", rindeCantidad: null, rindePorciones: null, porcionNombre: null };
const LECHE = { unidad: "Litro" };
const HUEVO = { unidad: "Unidad" };
const BOLSA = { unidad: "Bolsa" };

describe("en qué se puede escribir un renglón", () => {
  it("en porciones si tiene rinde; gramos y kg (o ml y litros) si va en kilos (o litros); siempre en su unidad", () => {
    expect(unidadesDe(ARROZ)).toEqual(["PORCION", "CHICA", "BASE"]);
    expect(unidadesDe(ACEITE)).toEqual(["PORCION", "CHICA", "BASE"]);
    expect(unidadesDe(PLATANO)).toEqual(["PORCION", "BASE"]);
    expect(unidadesDe(SAL)).toEqual(["CHICA", "BASE"]);
    expect(unidadesDe(LECHE)).toEqual(["CHICA", "BASE"]);
    expect(unidadesDe(HUEVO)).toEqual(["BASE"]);
    expect(unidadesDe(BOLSA)).toEqual(["BASE"]);
    expect(unidadesDe({})).toEqual(["BASE"]);
  });

  it("lo que dice el backend de su rinde manda", () => {
    expect(unidadesDe({ ...ARROZ, configurado: false })).toEqual(["CHICA", "BASE"]);
    expect(unidadesDe({ unidad: "Unidad", configurado: true })).toEqual(["PORCION", "BASE"]);
  });

  it("el selector ofrece siempre la que ya tiene el renglón, en su lugar", () => {
    // La sal perdió su rinde con el renglón en porciones: se sigue viendo hasta cambiarla.
    expect(unidadesParaElegir(SAL, "PORCION")).toEqual(["PORCION", "CHICA", "BASE"]);
    expect(unidadesParaElegir(ARROZ, "CHICA")).toEqual(["PORCION", "CHICA", "BASE"]);
    expect(unidadesParaElegir(ARROZ, "PORCION", ["PORCION"])).toEqual(["PORCION"]);
    expect(unidadesParaElegir(ARROZ, "BASE", ["PORCION"])).toEqual(["PORCION", "BASE"]);
  });

  it("un insumo nuevo entra por porciones si tiene rinde; si no, en su unidad exacta más chica", () => {
    expect(unidadInicial(ARROZ)).toBe("PORCION");
    expect(unidadInicial(POLLO)).toBe("PORCION");
    expect(unidadInicial(SAL)).toBe("CHICA");
    expect(unidadInicial(LECHE)).toBe("CHICA");
    expect(unidadInicial(HUEVO)).toBe("BASE");
    expect(unidadInicial(BOLSA)).toBe("BASE");
  });

  it("cómo se llama cada unidad en el selector", () => {
    expect(nombreDeLaUnidad("PORCION", ARROZ)).toBe("platos");
    expect(nombreDeLaUnidad("PORCION", POLLO)).toBe("presas");
    expect(nombreDeLaUnidad("PORCION", ACEITE)).toBe("porciones");
    expect(nombreDeLaUnidad("PORCION", { porcionNombre: "  " })).toBe("porciones");
    expect(nombreDeLaUnidad("CHICA", ARROZ)).toBe("gramos");
    expect(nombreDeLaUnidad("BASE", ARROZ)).toBe("kg");
    expect(nombreDeLaUnidad("CHICA", ACEITE)).toBe("ml");
    expect(nombreDeLaUnidad("BASE", ACEITE)).toBe("litros");
    expect(nombreDeLaUnidad("BASE", HUEVO)).toBe("unidades");
    expect(nombreDeLaUnidad("BASE", BOLSA)).toBe("bolsas");
    expect(nombreDeLaUnidad("BASE", {})).toBe("unidades");
  });
});

describe("pasar de una unidad a otra", () => {
  it("a la unidad base, sin redondear: gramos ÷ 1000; porciones × lo que gasta una porción", () => {
    expect(aBase(250, "CHICA", ARROZ)).toBe(0.25);
    expect(aBase(40, "CHICA", ACEITE)).toBe(0.04);
    expect(aBase(1.5, "BASE", ARROZ)).toBe(1.5);
    expect(aBase(3, "PORCION", ARROZ)).toBeCloseTo(0.25, 12);
    expect(aBase(2, "PORCION", POLLO)).toBe(0.25);
    expect(aBase(1, "PORCION", SAL)).toBeNull();
  });

  it("desde la unidad base, a 3 decimales", () => {
    expect(deBase(0.25, "CHICA", ARROZ)).toBe(250);
    expect(deBase(0.083, "CHICA", ARROZ)).toBe(83);
    expect(deBase(0.25, "BASE", ARROZ)).toBe(0.25);
    expect(deBase(0.25, "PORCION", ARROZ)).toBe(3);
    expect(deBase(0.083, "PORCION", ARROZ)).toBe(0.996);
    expect(deBase(0.25, "PORCION", SAL)).toBeNull();
  });

  it("el ejemplo del contrato: 3 platos ↔ 250 g", () => {
    expect(convertir(3, "PORCION", "CHICA", ARROZ)).toBe(250);
    expect(convertir(250, "CHICA", "PORCION", ARROZ)).toBe(3);
    expect(convertir(3, "PORCION", "BASE", ARROZ)).toBe(0.25);
    expect(convertir(250, "CHICA", "BASE", ARROZ)).toBe(0.25);
    expect(convertir(0.25, "BASE", "CHICA", ARROZ)).toBe(250);
    // Una porción de aceite son 40 ml justos.
    expect(convertir(1, "PORCION", "CHICA", ACEITE)).toBe(40);
    expect(convertir(2, "PORCION", "CHICA", ACEITE)).toBe(80);
  });

  it("a 3 decimales en la base: 1 plato son 83 g, y 83 g son 0,996 platos", () => {
    expect(convertir(1, "PORCION", "CHICA", ARROZ)).toBe(83);
    expect(convertir(1, "PORCION", "BASE", ARROZ)).toBe(0.083);
    expect(convertir(83, "CHICA", "PORCION", ARROZ)).toBe(0.996);
    // 3 kilos rinden 7: una porción es 0,428571… kg, se guarda 0,429.
    expect(convertir(1, "PORCION", "CHICA", { unidad: "Kilogramo", rindeCantidad: 3, rindePorciones: 7, porcionNombre: "porción" })).toBe(429);
  });

  it("en la misma unidad, el número tal cual; en porciones sin rinde, nada", () => {
    expect(convertir(1.2345, "BASE", "BASE", ARROZ)).toBe(1.2345);
    expect(convertir(3, "PORCION", "CHICA", SAL)).toBeNull();
    expect(convertir(300, "CHICA", "PORCION", SAL)).toBeNull();
  });

  it("un renglón guardado por cantidad se reabre en gramos si es menos de un kilo; si no, en kilos", () => {
    expect(unidadParaMostrar(0.15, ARROZ)).toBe("CHICA");
    expect(unidadParaMostrar(0.999, ARROZ)).toBe("CHICA");
    expect(unidadParaMostrar(1, ARROZ)).toBe("BASE");
    expect(unidadParaMostrar(1.5, ARROZ)).toBe("BASE");
    expect(unidadParaMostrar(0.04, ACEITE)).toBe("CHICA");
    // Lo que va en unidades no tiene unidad chica.
    expect(unidadParaMostrar(0.5, HUEVO)).toBe("BASE");
    expect(unidadParaMostrar(0.5, BOLSA)).toBe("BASE");
  });
});

describe("menos y más", () => {
  it("de a 10 en gramos y mililitros; en lo demás, de a 1", () => {
    expect(pasoDe("CHICA")).toBe(10);
    expect(pasoDe("BASE")).toBe(1);
    expect(pasoDe("PORCION")).toBe(1);
  });

  it("en porciones, el medio paso de siempre: de 1 a 0,5 y ahí se apaga; de menos de 1 (o vacío), a 1", () => {
    expect(unPasoMenos(2, "PORCION")).toBe(1);
    expect(unPasoMenos(1.5, "PORCION")).toBe(0.5);
    expect(unPasoMenos(1, "PORCION")).toBe(0.5);
    expect(unPasoMenos(0.5, "PORCION")).toBeNull();
    expect(unPasoMenos(0.25, "PORCION")).toBeNull();
    expect(unPasoMenos(null, "PORCION")).toBeNull();
    expect(unPasoMas(null, "PORCION")).toBe(1);
    expect(unPasoMas(0.5, "PORCION")).toBe(1);
    expect(unPasoMas(1, "PORCION")).toBe(2);
    expect(unPasoMas(2.25, "PORCION")).toBe(3.25);
    // No pasa de 1000 porciones.
    expect(unPasoMas(999, "PORCION")).toBe(1000);
    expect(unPasoMas(1000, "PORCION")).toBeNull();
  });

  it("en gramos, de a 10 mientras quede algo; vacío sube a 10", () => {
    expect(unPasoMenos(250, "CHICA")).toBe(240);
    expect(unPasoMenos(15, "CHICA")).toBe(5);
    expect(unPasoMenos(10, "CHICA")).toBeNull();
    expect(unPasoMenos(5, "CHICA")).toBeNull();
    expect(unPasoMas(null, "CHICA")).toBe(10);
    expect(unPasoMas(0, "CHICA")).toBe(10);
    expect(unPasoMas(5, "CHICA")).toBe(15);
    expect(unPasoMas(250, "CHICA")).toBe(260);
  });

  it("en kilos o unidades, de a 1; no pasa de 100.000 en la base", () => {
    expect(unPasoMenos(2.5, "BASE")).toBe(1.5);
    expect(unPasoMenos(1, "BASE")).toBeNull();
    expect(unPasoMas(0.25, "BASE")).toBe(1.25);
    expect(unPasoMas(null, "BASE")).toBe(1);
    expect(unPasoMas(MAX_CANTIDAD_RENGLON, "BASE")).toBeNull();
    expect(unPasoMas(MAX_CANTIDAD_RENGLON * 1000, "CHICA")).toBeNull();
  });
});

describe("leer lo escrito", () => {
  it("las porciones, como siempre (también desde la planilla)", () => {
    expect(porcionesValidas("1,5")).toBe(1.5);
    expect(porcionesValidas("1000")).toBe(1000);
    expect(porcionesValidas("1001")).toBeNull();
    expect(porcionesValidas("0,0005")).toBeNull();
  });

  it("una cantidad exacta, en la base: más de 0, en gramos enteros, hasta 100.000 y con 3 decimales", () => {
    expect(cantidadValida("250", "CHICA")).toBe(0.25);
    expect(cantidadValida(" 5 ", "CHICA")).toBe(0.005);
    expect(cantidadValida("1", "CHICA")).toBe(0.001);
    // Medio gramo no se guarda: la base va con 3 decimales.
    expect(cantidadValida("2,5", "CHICA")).toBeNull();
    expect(cantidadValida("0", "CHICA")).toBeNull();
    expect(cantidadValida("-10", "CHICA")).toBeNull();
    expect(cantidadValida("", "CHICA")).toBeNull();
    expect(cantidadValida("diez", "CHICA")).toBeNull();
    expect(cantidadValida("1,5", "BASE")).toBe(1.5);
    expect(cantidadValida("0,125", "BASE")).toBe(0.125);
    expect(cantidadValida("0,1255", "BASE")).toBeNull();
    expect(cantidadValida("100000", "BASE")).toBe(MAX_CANTIDAD_RENGLON);
    expect(cantidadValida("100001", "BASE")).toBeNull();
    expect(cantidadValida("100000000", "CHICA")).toBe(MAX_CANTIDAD_RENGLON);
  });

  it("en porciones, la cantidad sale del rinde (lo que pide la merma de «3 presas»)", () => {
    expect(cantidadValida("3", "PORCION", ARROZ)).toBe(0.25);
    expect(cantidadValida("1", "PORCION", ARROZ)).toBe(0.083);
    expect(cantidadValida("3", "PORCION", POLLO)).toBe(0.375);
    expect(cantidadValida("3", "PORCION", SAL)).toBeNull();
    expect(cantidadValida("1001", "PORCION", ARROZ)).toBeNull();
  });

  it("como se guarda en un renglón: porciones o cantidad, nunca las dos", () => {
    expect(medidaDeTexto("3", "PORCION")).toEqual({ porciones: 3 });
    expect(medidaDeTexto("250", "CHICA")).toEqual({ cantidad: 0.25 });
    expect(medidaDeTexto("1,2", "BASE")).toEqual({ cantidad: 1.2 });
    expect(medidaDeTexto("0", "PORCION")).toBeNull();
    expect(medidaDeTexto("", "CHICA")).toBeNull();
  });
});

describe("un número con su unidad", () => {
  it("para las frases: g, kg, ml, L, unidades, la porción en singular o plural, otra unidad", () => {
    expect(cantidadEnUnidad(250, "CHICA", ARROZ)).toBe("250 g");
    expect(cantidadEnUnidad(1500, "CHICA", ARROZ)).toBe("1.500 g");
    expect(cantidadEnUnidad(0.25, "BASE", ARROZ)).toBe("0,25 kg");
    expect(cantidadEnUnidad(40, "CHICA", ACEITE)).toBe("40 ml");
    expect(cantidadEnUnidad(1.5, "BASE", ACEITE)).toBe("1,5 L");
    expect(cantidadEnUnidad(2, "BASE", HUEVO)).toBe("2 unidades");
    expect(cantidadEnUnidad(1, "BASE", HUEVO)).toBe("1 unidad");
    expect(cantidadEnUnidad(3, "PORCION", ARROZ)).toBe("3 platos");
    expect(cantidadEnUnidad(1, "PORCION", ARROZ)).toBe("1 plato");
    expect(cantidadEnUnidad(0.5, "PORCION", ACEITE)).toBe("0,5 porciones");
    expect(cantidadEnUnidad(3, "BASE", BOLSA)).toBe("3 bolsas");
    expect(cantidadEnUnidad(1, "BASE", BOLSA)).toBe("1 bolsa");
  });
});

describe("cambiar la unidad de lo escrito", () => {
  it("convierte, no borra: 3 platos son 250 g", () => {
    expect(cambiarDeUnidad("3", "PORCION", "CHICA", ARROZ)).toEqual({
      texto: "250",
      recuerdo: { PORCION: "3", CHICA: "250" },
    });
    expect(cambiarDeUnidad("250", "CHICA", "BASE", ARROZ).texto).toBe("0.25");
  });

  it("al volver sin tocar el número, vuelve lo que se escribió (1 plato → 83 g → 1 plato)", () => {
    const aGramos = cambiarDeUnidad("1", "PORCION", "CHICA", ARROZ);
    expect(aGramos.texto).toBe("83");
    expect(cambiarDeUnidad("83", "CHICA", "PORCION", ARROZ, aGramos.recuerdo).texto).toBe("1");
    // Sin el recuerdo, la cuenta: 83 g son 0,996 platos.
    expect(cambiarDeUnidad("83", "CHICA", "PORCION", ARROZ).texto).toBe("0.996");
    // También pasando por los kilos.
    const aKilos = cambiarDeUnidad("83", "CHICA", "BASE", ARROZ, aGramos.recuerdo);
    expect(aKilos.texto).toBe("0.083");
    expect(cambiarDeUnidad("0.083", "BASE", "PORCION", ARROZ, aKilos.recuerdo).texto).toBe("1");
  });

  it("si se tocó el número, el recuerdo ya no vale: se convierte lo nuevo", () => {
    const aGramos = cambiarDeUnidad("1", "PORCION", "CHICA", ARROZ);
    expect(cambiarDeUnidad("100", "CHICA", "PORCION", ARROZ, aGramos.recuerdo)).toEqual({
      texto: "1.2",
      recuerdo: { CHICA: "100", PORCION: "1.2" },
    });
  });

  it("vacío queda vacío; lo que no es un número queda como está; una porción sin rinde no tiene equivalente", () => {
    expect(cambiarDeUnidad("", "PORCION", "CHICA", ARROZ).texto).toBe("");
    expect(cambiarDeUnidad("  ", "CHICA", "BASE", ARROZ).texto).toBe("");
    expect(cambiarDeUnidad("dos", "PORCION", "CHICA", ARROZ).texto).toBe("dos");
    expect(cambiarDeUnidad("3", "PORCION", "CHICA", SAL).texto).toBe("");
  });
});
