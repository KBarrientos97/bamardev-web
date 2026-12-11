import { describe, expect, it } from "vitest";
import type { Armado, Producto, RecetaPlatoPos } from "../../types";
import {
  abreLaHoja,
  admiteCoccion,
  admitePresa,
  ajustarCocciones,
  alternarGuarnicion,
  armadoDeMarcas,
  cambiarCoccion,
  piezasDeCoccion,
  textoDeCocciones,
  disponiblesDelPlato,
  elegirPuro,
  firmaDeArmado,
  marcasDelArmado,
  nombrePuro,
  normalizarArmado,
  opcionesDePresa,
  quedanPocosPlatos,
  recetaDelPlato,
  rotuloDeArmar,
  textoDeGuarnicion,
  textoDelArmado,
  textoDePiezas,
  textoVaCompleta,
  tieneQueElegir,
} from "./armado";

/**
 * El armado del plato con receta (CONTRATO-recetas-plato §4.1 y §4.2). Los
 * textos son los del contrato, letra por letra: el backend arma el mismo
 * `armadoTexto` y el recibo de la venta ya subida tiene que decir lo mismo que
 * el carrito y que el ticket de la cola sin señal.
 */

/** El cuarto de pollo: 2 presas del pollo en 8 y tres guarniciones que pueden ir «puro», más una que no. */
const cuarto: RecetaPlatoPos = {
  presas: 2,
  partes: "POLLO_8",
  guarnicion: [
    { insumoId: 7, nombre: "Arroz", puro: true },
    { insumoId: 8, nombre: "Papa", puro: true },
    { insumoId: 9, nombre: "Fideo", puro: true },
    { insumoId: 10, nombre: "Plátano", puro: false },
  ],
  alcanza: 120,
  // Un negocio con un solo pollo: nada de cocciones (y un backend viejo da lo mismo).
  coccion: null,
  otrasCocciones: [],
};
const economico: RecetaPlatoPos = { ...cuarto, presas: 1 };
const medio: RecetaPlatoPos = { ...cuarto, presas: 4 };
const entero: RecetaPlatoPos = { ...cuarto, presas: 8 };

describe("textoDePiezas · las presas, en el orden pecho, ala, pierna, contra", () => {
  it("las del cuarto: «Pecho y ala», «Pierna y contra», «Ala y contra», «2 piernas»", () => {
    expect(textoDePiezas({ piezas: { ala: 1, pecho: 1 } }, cuarto)).toBe("Pecho y ala");
    expect(textoDePiezas({ piezas: { pierna: 1, contra: 1 } }, cuarto)).toBe("Pierna y contra");
    expect(textoDePiezas({ piezas: { contra: 1, ala: 1 } }, cuarto)).toBe("Ala y contra");
    expect(textoDePiezas({ piezas: { pierna: 2 } }, cuarto)).toBe("2 piernas");
  });

  it("una sola presa: su nombre con mayúscula", () => {
    expect(textoDePiezas({ piezas: { pecho: 1 } }, economico)).toBe("Pecho");
    expect(textoDePiezas({ piezas: { contra: 1 } }, economico)).toBe("Contra");
  });

  it("tres o más: con comas y la última con «y»", () => {
    expect(textoDePiezas({ piezas: { ala: 2, pierna: 1, contra: 1 } }, medio)).toBe("2 alas, pierna y contra");
  });

  it("las de siempre repartidas parejo (medio, entero) no dicen nada", () => {
    expect(textoDePiezas({ piezas: { ala: 1, pecho: 1, pierna: 1, contra: 1 } }, medio)).toBeNull();
    expect(textoDePiezas({ piezas: { ala: 2, pecho: 2, pierna: 2, contra: 2 } }, entero)).toBeNull();
  });

  it("si no calzan con el plato (otra cantidad, no es el pollo en 8) no dicen nada: el backend las ignora", () => {
    expect(textoDePiezas({ piezas: { ala: 1, pecho: 1, pierna: 1 } }, cuarto)).toBeNull();
    expect(textoDePiezas({ piezas: { ala: 1, pecho: 1 } }, { ...cuarto, partes: null })).toBeNull();
    expect(textoDePiezas({ piezas: { ala: 1, pecho: 1 } }, null)).toBeNull();
    expect(textoDePiezas(undefined, cuarto)).toBeNull();
  });
});

describe("textoDeGuarnicion · lo que se quitó y el «puro»", () => {
  it("sólo lo quitado: «Sin fideo», «Sin arroz ni fideo», «Sin arroz, papa ni fideo»", () => {
    expect(textoDeGuarnicion({ sin: [9] }, cuarto)).toBe("Sin fideo");
    expect(textoDeGuarnicion({ sin: [9, 7] }, cuarto)).toBe("Sin arroz ni fideo");
    expect(textoDeGuarnicion({ sin: [7, 8, 9] }, cuarto)).toBe("Sin arroz, papa ni fideo");
  });

  it("«Pura» si el nombre termina en «a», «Puro» si no", () => {
    expect(textoDeGuarnicion({ puro: 8 }, cuarto)).toBe("Pura papa");
    expect(textoDeGuarnicion({ puro: 7 }, cuarto)).toBe("Puro arroz");
    expect(textoDeGuarnicion({ puro: 9 }, cuarto)).toBe("Puro fideo");
    expect(nombrePuro("Yuca")).toBe("Pura yuca");
  });

  it("con «puro» y además sin una que no puede ir puro: «Pura papa, sin plátano»", () => {
    expect(textoDeGuarnicion({ puro: 8, sin: [10] }, cuarto)).toBe("Pura papa, sin plátano");
    // Las otras que pueden ir puro ya salen por el «puro»: no se repiten.
    expect(textoDeGuarnicion({ puro: 8, sin: [7, 9, 10] }, cuarto)).toBe("Pura papa, sin plátano");
    expect(textoDeGuarnicion({ puro: 8, sin: [7, 9] }, cuarto)).toBe("Pura papa");
  });

  it("un «puro» que no se puede pedir así se ignora", () => {
    expect(textoDeGuarnicion({ puro: 10 }, cuarto)).toBeNull();
    expect(textoDeGuarnicion({ puro: 99 }, cuarto)).toBeNull();
    expect(textoDeGuarnicion({ sin: [99] }, cuarto)).toBeNull();
  });

  it("completa, nada; y la franja verde de la hoja la nombra entera", () => {
    expect(textoDeGuarnicion(undefined, cuarto)).toBeNull();
    expect(textoVaCompleta(cuarto)).toBe("Va completa: arroz, papa, fideo y plátano.");
    expect(textoVaCompleta({ ...cuarto, guarnicion: cuarto.guarnicion.slice(0, 1) })).toBe("Va completa: arroz.");
  });
});

describe("textoDelArmado · el `armadoTexto` de la línea", () => {
  it("las dos partes con « · »", () => {
    expect(textoDelArmado({ piezas: { pierna: 1, contra: 1 }, sin: [9] }, cuarto)).toBe("Pierna y contra · Sin fideo");
    expect(textoDelArmado({ piezas: { ala: 1, pecho: 1 }, puro: 8, sin: [10] }, cuarto)).toBe(
      "Pecho y ala · Pura papa, sin plátano",
    );
  });

  it("una sola, o ninguna (null)", () => {
    expect(textoDelArmado({ piezas: { pecho: 1, ala: 1 } }, cuarto)).toBe("Pecho y ala");
    expect(textoDelArmado({ sin: [9] }, cuarto)).toBe("Sin fideo");
    expect(textoDelArmado({}, cuarto)).toBeNull();
    expect(textoDelArmado(undefined, cuarto)).toBeNull();
  });
});

describe("normalizarArmado y firmaDeArmado", () => {
  it("vacío o con basura es el plato de siempre", () => {
    expect(normalizarArmado(undefined)).toBeUndefined();
    expect(normalizarArmado({})).toBeUndefined();
    expect(normalizarArmado({ piezas: { ala: 0 }, sin: [] })).toBeUndefined();
    expect(normalizarArmado("hola")).toBeUndefined();
    expect(normalizarArmado({ piezas: { ala: 1.5, cogote: 1, pecho: 9 }, sin: ["7", -1], puro: 0 })).toBeUndefined();
  });

  it("las presas en orden fijo, lo quitado sin repetir y ordenado, y el «puro» fuera de lo quitado", () => {
    expect(normalizarArmado({ piezas: { contra: 1, ala: 1, pecho: 0 }, sin: [9, 7, 9, 8], puro: 8 })).toEqual({
      piezas: { ala: 1, contra: 1 },
      sin: [7, 9],
      puro: 8,
    });
    expect(Object.keys(normalizarArmado({ piezas: { contra: 1, ala: 1 } })!.piezas!)).toEqual(["ala", "contra"]);
  });

  it("la firma no depende del orden en que se marcó", () => {
    const a = firmaDeArmado({ piezas: { pecho: 1, ala: 1 }, sin: [9, 7] });
    const b = firmaDeArmado({ piezas: { ala: 1, pecho: 1 }, sin: [7, 9] });
    expect(a).toBe(b);
    expect(a).not.toBe("");
    expect(firmaDeArmado({ piezas: { pierna: 1, contra: 1 } })).not.toBe(a);
    expect(firmaDeArmado(undefined)).toBe("");
    expect(firmaDeArmado({})).toBe("");
  });
});

describe("recetaDelPlato, la presa y «N disp.»", () => {
  const plato = (over: Partial<Producto>) => ({ conReceta: true, receta: cuarto, ...over }) as Producto;

  it("sólo el plato con receta que trae su receta", () => {
    expect(recetaDelPlato(plato({}))).toEqual(cuarto);
    expect(recetaDelPlato(plato({ conReceta: false }))).toBeNull();
    expect(recetaDelPlato(plato({ conReceta: undefined }))).toBeNull();
    expect(recetaDelPlato(plato({ receta: undefined }))).toBeNull();
    expect(recetaDelPlato(null)).toBeNull();
  });

  it("se queda con lo que sirve: números que llegan como texto, partes desconocidas, guarniciones rotas", () => {
    const cruda = {
      presas: "2.000",
      partes: "OTRA",
      guarnicion: [{ insumoId: 7, nombre: " Arroz " }, { insumoId: "8", nombre: "Papa" }, null],
      alcanza: "15",
    } as unknown as RecetaPlatoPos;
    expect(recetaDelPlato(plato({ receta: cruda }))).toEqual({
      presas: 2,
      partes: null,
      guarnicion: [{ insumoId: 7, nombre: "Arroz", puro: false }],
      alcanza: 15,
      coccion: null,
      otrasCocciones: [],
    });
  });

  it("«Al tocar un plato»: directo nunca abre; presa, sólo el pollo en 8 de 1 o 2 presas; hoja, todo plato con algo que marcar", () => {
    for (const r of [cuarto, economico, medio, null]) expect(abreLaHoja(r, "DIRECTO")).toBe(false);
    expect(abreLaHoja(cuarto, "PRESA")).toBe(true);
    expect(abreLaHoja(economico, "PRESA")).toBe(true);
    expect(abreLaHoja(medio, "PRESA")).toBe(false);
    expect(abreLaHoja({ ...cuarto, partes: null }, "PRESA")).toBe(false);
    expect(abreLaHoja(null, "PRESA")).toBe(false);
    // Con «presa y guarnición» también abre el que sólo tiene guarnición (la milanesa) o el que sólo tiene presa.
    expect(abreLaHoja(cuarto, "HOJA")).toBe(true);
    expect(abreLaHoja(medio, "HOJA")).toBe(true);
    expect(abreLaHoja({ ...cuarto, partes: null }, "HOJA")).toBe(true);
    expect(abreLaHoja({ ...cuarto, guarnicion: [] }, "HOJA")).toBe(true);
    expect(abreLaHoja({ ...medio, guarnicion: [] }, "HOJA")).toBe(false);
    expect(abreLaHoja(null, "HOJA")).toBe(false);
  });

  it("la presa se puede marcar en el pollo en 8 de 1 o 2 presas, esté como esté el ajuste", () => {
    expect(admitePresa(cuarto)).toBe(true);
    expect(admitePresa(economico)).toBe(true);
    expect(admitePresa(medio)).toBe(false);
    expect(admitePresa(entero)).toBe(false);
    expect(admitePresa({ ...cuarto, partes: null })).toBe(false);
    expect(admitePresa({ ...cuarto, presas: 0, partes: null })).toBe(false);
    expect(admitePresa(null)).toBe(false);
  });

  it("hay algo para marcar con guarnición o con presa; el ajuste ya no cuenta (1-dic)", () => {
    expect(tieneQueElegir(medio)).toBe(true);
    // El cuarto sin guarnición: la presa, aunque el local no la pregunte al tocar el plato.
    expect(tieneQueElegir({ ...cuarto, guarnicion: [] })).toBe(true);
    expect(tieneQueElegir({ ...medio, guarnicion: [] })).toBe(false);
    expect(tieneQueElegir({ ...cuarto, partes: null, guarnicion: [] })).toBe(false);
    expect(tieneQueElegir(null)).toBe(false);
  });

  it("el botón de la línea dice lo que abre: «Presa y guarnición», «Presa», «Guarnición» o nada", () => {
    expect(rotuloDeArmar(cuarto)).toBe("Presa y guarnición");
    expect(rotuloDeArmar(economico)).toBe("Presa y guarnición");
    expect(rotuloDeArmar({ ...cuarto, guarnicion: [] })).toBe("Presa");
    expect(rotuloDeArmar(medio)).toBe("Guarnición");
    expect(rotuloDeArmar({ ...medio, guarnicion: [] })).toBeNull();
    expect(rotuloDeArmar(null)).toBeNull();
  });

  it("«N disp.» siempre que algo se cuente (1-dic), y nunca por debajo de 0", () => {
    expect(disponiblesDelPlato({ ...cuarto, alcanza: 157 })).toBe(157);
    expect(disponiblesDelPlato(cuarto)).toBe(120);
    expect(disponiblesDelPlato({ ...cuarto, alcanza: 21 })).toBe(21);
    expect(disponiblesDelPlato({ ...cuarto, alcanza: 20 })).toBe(20);
    expect(disponiblesDelPlato({ ...cuarto, alcanza: 12.9 })).toBe(12);
    expect(disponiblesDelPlato({ ...cuarto, alcanza: 0 })).toBe(0);
    expect(disponiblesDelPlato({ ...cuarto, alcanza: -3 })).toBe(0);
    expect(disponiblesDelPlato({ ...cuarto, alcanza: null })).toBeNull();
    expect(disponiblesDelPlato(null)).toBeNull();
  });

  it("son pocos con 20 o menos: ahí va en ámbar", () => {
    expect(quedanPocosPlatos(0)).toBe(true);
    expect(quedanPocosPlatos(20)).toBe(true);
    expect(quedanPocosPlatos(21)).toBe(false);
    expect(quedanPocosPlatos(157)).toBe(false);
  });

  it("las presas de la hoja: cuatro con una, «Ala» y «Pierna» con dos, ninguna con más", () => {
    expect(opcionesDePresa(1).map((o) => o.nombre)).toEqual(["Ala", "Pecho", "Pierna", "Contra"]);
    expect(opcionesDePresa(2)).toEqual([
      { nombre: "Ala", detalle: "pecho y ala", piezas: { ala: 1, pecho: 1 } },
      { nombre: "Pierna", detalle: "pierna y contra", piezas: { pierna: 1, contra: 1 } },
    ]);
    expect(opcionesDePresa(4)).toEqual([]);
  });
});

describe("lo marcado en la hoja", () => {
  const vacia = marcasDelArmado(undefined, cuarto);
  const [arroz, papa, fideo, platano] = cuarto.guarnicion;

  it("arranca completa y sin presa", () => {
    expect(vacia).toEqual({ fuera: [], puro: null, piezas: null, cocciones: [] });
    expect(armadoDeMarcas(vacia, cuarto)).toBeUndefined();
  });

  it("quitar y volver a poner", () => {
    const sinFideo = alternarGuarnicion(vacia, fideo);
    expect(armadoDeMarcas(sinFideo, cuarto)).toEqual({ sin: [9] });
    expect(armadoDeMarcas(alternarGuarnicion(sinFideo, fideo), cuarto)).toBeUndefined();
  });

  it("«Pura papa» saca las otras que pueden ir puro; tocarla otra vez vuelve a completa", () => {
    const pura = elegirPuro(vacia, papa, cuarto);
    expect(pura.fuera.sort()).toEqual([7, 9]);
    // Viaja sólo el «puro»: las otras las saca el backend.
    expect(armadoDeMarcas(pura, cuarto)).toEqual({ puro: 8 });
    expect(armadoDeMarcas(alternarGuarnicion(pura, platano), cuarto)).toEqual({ sin: [10], puro: 8 });
    expect(elegirPuro(pura, papa, cuarto)).toEqual(vacia);
  });

  it("volver a poner una que podía ir puro saca el «puro»; quitar la que iba puro, también", () => {
    const pura = elegirPuro(vacia, papa, cuarto);
    expect(armadoDeMarcas(alternarGuarnicion(pura, arroz), cuarto)).toEqual({ sin: [9] });
    expect(armadoDeMarcas(alternarGuarnicion(pura, papa), cuarto)).toEqual({ sin: [7, 8, 9] });
  });

  it("la línea que se edita vuelve a la hoja como estaba", () => {
    const m = marcasDelArmado({ piezas: { pierna: 1, contra: 1 }, puro: 8, sin: [10] }, cuarto);
    expect(m.puro).toBe(8);
    expect(m.fuera.sort()).toEqual([10, 7, 9].sort());
    expect(m.piezas).toEqual({ pierna: 1, contra: 1 });
    expect(armadoDeMarcas(m, cuarto)).toEqual({ piezas: { pierna: 1, contra: 1 }, sin: [10], puro: 8 });
    // Lo que ya no está en la receta no vuelve.
    expect(marcasDelArmado({ sin: [99], puro: 98 }, cuarto)).toEqual(vacia);
  });
});

// ── Cocción por presa (CONTRATO-coccion-presas, pedido de Kevin, 10-dic) ─────

/**
 * El Broaster cuarto de la tabla del contrato §3: la presa sale de «Pollo
 * Broaster» (insumo 10) y la otra cocción del negocio es «Pollo Brasa» (20).
 * Guarnición Arroz 1, Fideo 2, Papa 3.
 */
const broaster = { insumoId: 10, nombre: "Pollo Broaster" };
const brasa = { insumoId: 20, nombre: "Pollo Brasa" };
const cuartoBroaster: RecetaPlatoPos = {
  presas: 2,
  partes: "POLLO_8",
  guarnicion: [
    { insumoId: 1, nombre: "Arroz", puro: true },
    { insumoId: 2, nombre: "Fideo", puro: true },
    { insumoId: 3, nombre: "Papa", puro: true },
  ],
  alcanza: 50,
  coccion: broaster,
  otrasCocciones: [brasa],
};
const economicoBroaster: RecetaPlatoPos = { ...cuartoBroaster, presas: 1 };
const medioBroaster: RecetaPlatoPos = { ...cuartoBroaster, presas: 4 };
const enteroBroaster: RecetaPlatoPos = { ...cuartoBroaster, presas: 8 };

describe("el texto con cocciones: la tabla del contrato (§3), letra por letra", () => {
  const PL = { pierna: 1, contra: 1 };
  const casos: [string, Armado | undefined, RecetaPlatoPos, string | null][] = [
    ["1", { piezas: PL, cocciones: [{ insumoId: 20, piezas: { contra: 1 } }] }, cuartoBroaster, "Pierna y contra · Pollo Brasa: contra"],
    ["2", { piezas: { ala: 1, pierna: 1 }, cocciones: [{ insumoId: 20, piezas: { ala: 1 } }] }, cuartoBroaster, "Ala y pierna · Pollo Brasa: ala"],
    [
      "3 (medio)",
      { piezas: { ala: 1, pecho: 1, pierna: 1, contra: 1 }, cocciones: [{ insumoId: 20, piezas: { pierna: 1, contra: 1 } }] },
      medioBroaster,
      "Pollo Brasa: pierna y contra",
    ],
    [
      "4 (entero)",
      { piezas: { ala: 2, pecho: 2, pierna: 2, contra: 2 }, cocciones: [{ insumoId: 20, piezas: { pierna: 2, contra: 2 } }] },
      enteroBroaster,
      "Pollo Brasa: 2 piernas y 2 contras",
    ],
    ["5 (todas a la brasa)", { piezas: PL, cocciones: [{ insumoId: 20, piezas: PL }] }, cuartoBroaster, "Pierna y contra · Pollo Brasa: pierna y contra"],
    // A propósito: una cocción que se pasa no se recorta a medias; todas afuera y el plato sale entero con su pollo.
    ["6 (se pasa)", { piezas: PL, cocciones: [{ insumoId: 20, piezas: { contra: 2 } }] }, cuartoBroaster, "Pierna y contra"],
    ["7 (sin presas)", { cocciones: [{ insumoId: 20, piezas: { contra: 1 } }] }, cuartoBroaster, null],
    ["8 (su propio pollo)", { piezas: PL, cocciones: [{ insumoId: 10, piezas: { contra: 1 } }] }, cuartoBroaster, "Pierna y contra"],
    ["9 (no es otra cocción)", { piezas: PL, cocciones: [{ insumoId: 99, piezas: { contra: 1 } }] }, cuartoBroaster, "Pierna y contra"],
    [
      "10 (con guarnición)",
      { piezas: PL, cocciones: [{ insumoId: 20, piezas: { contra: 1 } }], sin: [2] },
      cuartoBroaster,
      "Pierna y contra · Pollo Brasa: contra · Sin fideo",
    ],
    ["11 (económico)", { piezas: { ala: 1 }, cocciones: [{ insumoId: 20, piezas: { ala: 1 } }] }, economicoBroaster, "Ala · Pollo Brasa: ala"],
  ];
  for (const [n, armado, receta, texto] of casos) {
    it(`caso ${n}`, () => expect(textoDelArmado(armado, receta)).toBe(texto));
  }

  it("textoDeCocciones sólo dice las cocciones, con el nombre tal cual del insumo", () => {
    expect(textoDeCocciones({ piezas: PL, cocciones: [{ insumoId: 20, piezas: { contra: 1 } }] }, cuartoBroaster)).toBe("Pollo Brasa: contra");
    expect(textoDeCocciones({ piezas: PL }, cuartoBroaster)).toBeNull();
  });

  it("si una de las cocciones no es de las que el plato ofrece, no se dice ninguna", () => {
    // Igual que el backend (`armadoQueVale`), que en ese caso las saca TODAS del
    // armado: el carrito no puede decir «Pollo Brasa: contra» si el recibo no lo dice.
    const armado = {
      piezas: PL,
      cocciones: [
        { insumoId: 20, piezas: { contra: 1 } },
        { insumoId: 99, piezas: { pierna: 1 } },
      ],
    };
    expect(textoDeCocciones(armado, cuartoBroaster)).toBeNull();
    expect(textoDelArmado(armado, cuartoBroaster)).toBe("Pierna y contra");
  });
});

describe("normalizarArmado y la firma con cocciones", () => {
  const PL = { pierna: 1, contra: 1 };

  it("la basura se cae: no es array, insumo que no es entero, presas en 0 o en 9, sin presas", () => {
    expect(normalizarArmado({ piezas: PL, cocciones: "x" })!.cocciones).toBeUndefined();
    expect(normalizarArmado({ piezas: PL, cocciones: [{ insumoId: 2.5, piezas: { contra: 1 } }] })!.cocciones).toBeUndefined();
    expect(normalizarArmado({ piezas: PL, cocciones: [{ insumoId: 20, piezas: { contra: 0 } }] })!.cocciones).toBeUndefined();
    expect(normalizarArmado({ piezas: PL, cocciones: [{ insumoId: 20, piezas: { contra: 9 } }] })!.cocciones).toBeUndefined();
    expect(normalizarArmado({ piezas: PL, cocciones: [{ insumoId: 20 }] })!.cocciones).toBeUndefined();
    expect(normalizarArmado({ cocciones: [{ insumoId: 20, piezas: { contra: 1 } }] })).toBeUndefined();
  });

  it("el mismo insumo repetido se suma, van ordenadas por insumo y, si alguna presa se pasa, todas afuera", () => {
    const piezas = { ala: 1, pecho: 1, pierna: 1, contra: 1 };
    expect(
      normalizarArmado({
        piezas,
        cocciones: [
          { insumoId: 30, piezas: { ala: 1 } },
          { insumoId: 20, piezas: { contra: 1 } },
          { insumoId: 30, piezas: { pecho: 1 } },
        ],
      })!.cocciones,
    ).toEqual([
      { insumoId: 20, piezas: { contra: 1 } },
      { insumoId: 30, piezas: { ala: 1, pecho: 1 } },
    ]);
    expect(
      normalizarArmado({ piezas, cocciones: [{ insumoId: 20, piezas: { contra: 1 } }, { insumoId: 30, piezas: { contra: 1 } }] })!.cocciones,
    ).toBeUndefined();
  });

  it("hasta 4 cocciones, ordenadas por insumo", () => {
    const piezas = { ala: 2, pecho: 2, pierna: 2, contra: 2 };
    const cocciones = [60, 50, 40, 30, 20].map((insumoId) => ({ insumoId, piezas: { ala: 1 } }));
    const r = normalizarArmado({ piezas: { ala: 8 }, cocciones })!.cocciones!;
    expect(r.map((c) => c.insumoId)).toEqual([20, 30, 40, 50]);
    expect(normalizarArmado({ piezas, cocciones: [] })!.cocciones).toBeUndefined();
  });

  it("la firma suma una parte por cocción, después de las presas y antes de lo quitado", () => {
    expect(firmaDeArmado({ piezas: PL, cocciones: [{ insumoId: 20, piezas: { contra: 1 } }], sin: [5] })).toBe("p0.0.1.1/c20-0.0.0.1/s5");
    // Sin esto la contra a la brasa y la contra broaster serían la misma línea del carrito.
    expect(firmaDeArmado({ piezas: PL })).not.toBe(firmaDeArmado({ piezas: PL, cocciones: [{ insumoId: 20, piezas: { contra: 1 } }] }));
  });
});

describe("recetaDelPlato con cocciones", () => {
  const plato = (receta: unknown) => ({ conReceta: true, receta }) as unknown as Producto;

  it("lee la cocción y las otras; saca la propia y los repetidos", () => {
    const r = recetaDelPlato(
      plato({
        presas: 2,
        partes: "POLLO_8",
        guarnicion: [],
        alcanza: 1,
        coccion: broaster,
        otrasCocciones: [brasa, broaster, { ...brasa, nombre: "Otra vez" }, { insumoId: "x", nombre: "Roto" }, null],
      }),
    );
    expect(r?.coccion).toEqual(broaster);
    expect(r?.otrasCocciones).toEqual([brasa]);
  });

  it("un backend viejo no las manda: null y vacío", () => {
    const r = recetaDelPlato(plato({ presas: 2, partes: "POLLO_8", guarnicion: [], alcanza: 1 }));
    expect(r?.coccion).toBeNull();
    expect(r?.otrasCocciones).toEqual([]);
  });
});

describe("admiteCoccion, piezasDeCoccion y el rótulo", () => {
  it("1, 2, 4 y 8 presas sí; 3 no; sin otra cocción o sin cocción propia, no", () => {
    for (const n of [1, 2, 4, 8]) expect(admiteCoccion({ ...cuartoBroaster, presas: n })).toBe(true);
    expect(admiteCoccion({ ...cuartoBroaster, presas: 3 })).toBe(false);
    expect(admiteCoccion({ ...cuartoBroaster, presas: 0 })).toBe(false);
    expect(admiteCoccion({ ...cuartoBroaster, otrasCocciones: [] })).toBe(false);
    expect(admiteCoccion({ ...cuartoBroaster, coccion: null })).toBe(false);
    expect(admiteCoccion({ ...cuartoBroaster, partes: null })).toBe(false);
    expect(admiteCoccion(null)).toBe(false);
  });

  it("las presas de la cocción: las marcadas si suman, el reparto parejo en medio y entero, y si no, null", () => {
    expect(piezasDeCoccion({ pierna: 1, contra: 1 }, cuartoBroaster)).toEqual({ pierna: 1, contra: 1 });
    expect(piezasDeCoccion(null, cuartoBroaster)).toBeNull();
    expect(piezasDeCoccion({ pierna: 1 }, cuartoBroaster)).toBeNull();
    expect(piezasDeCoccion(null, medioBroaster)).toEqual({ ala: 1, pecho: 1, pierna: 1, contra: 1 });
    expect(piezasDeCoccion(null, enteroBroaster)).toEqual({ ala: 2, pecho: 2, pierna: 2, contra: 2 });
  });

  it("el medio con cocción tiene qué elegir y su botón dice «Presa y guarnición»; sin guarnición, «Presa»", () => {
    expect(tieneQueElegir(medioBroaster)).toBe(true);
    expect(rotuloDeArmar(medioBroaster)).toBe("Presa y guarnición");
    expect(rotuloDeArmar({ ...medioBroaster, guarnicion: [] })).toBe("Presa");
    expect(tieneQueElegir({ ...medioBroaster, guarnicion: [] })).toBe(true);
    // Sin otra cocción el medio sigue siendo lo de siempre.
    expect(tieneQueElegir({ ...medioBroaster, guarnicion: [], otrasCocciones: [] })).toBe(false);
    // Al tocar el plato en modo PRESA sólo preguntan 1 o 2 presas: el medio entra directo.
    expect(abreLaHoja(medioBroaster, "PRESA")).toBe(false);
    expect(abreLaHoja(medioBroaster, "HOJA")).toBe(true);
  });
});

describe("armadoDeMarcas, ajustarCocciones y cambiarCoccion con cocciones", () => {
  const sinMarcar = { fuera: [], puro: null, piezas: null, cocciones: [] };
  const conPierna = { ...sinMarcar, piezas: { pierna: 1, contra: 1 } };

  it("el cuarto con la contra a la brasa: presas explícitas y la cocción", () => {
    const m = { ...conPierna, cocciones: [{ insumoId: 20, piezas: { contra: 1 } }] };
    expect(armadoDeMarcas(m, cuartoBroaster)).toEqual({ piezas: { pierna: 1, contra: 1 }, cocciones: [{ insumoId: 20, piezas: { contra: 1 } }] });
  });

  it("el medio sin cocciones y con el reparto parejo NO manda presas (la misma firma que el plato sin tocar)", () => {
    expect(armadoDeMarcas(sinMarcar, medioBroaster)).toBeUndefined();
    const parejo = { ...sinMarcar, piezas: { ala: 1, pecho: 1, pierna: 1, contra: 1 } };
    expect(armadoDeMarcas(parejo, medioBroaster)).toBeUndefined();
  });

  it("el medio con cocciones manda el reparto parejo explícito", () => {
    const m = { ...sinMarcar, cocciones: [{ insumoId: 20, piezas: { pierna: 1, contra: 1 } }] };
    expect(armadoDeMarcas(m, medioBroaster)).toEqual({
      piezas: { ala: 1, pecho: 1, pierna: 1, contra: 1 },
      cocciones: [{ insumoId: 20, piezas: { pierna: 1, contra: 1 } }],
    });
  });

  it("sólo van las cocciones de las otras del plato y lo que cabe en las presas", () => {
    const m = {
      ...conPierna,
      cocciones: [
        { insumoId: 99, piezas: { contra: 1 } },
        { insumoId: 20, piezas: { contra: 3, ala: 1 } },
      ],
    };
    expect(armadoDeMarcas(m, cuartoBroaster)?.cocciones).toEqual([{ insumoId: 20, piezas: { contra: 1 } }]);
    // Un plato que no ofrece cocción las ignora todas.
    expect(armadoDeMarcas(m, cuarto)?.cocciones).toBeUndefined();
  });

  it("al cambiar la presa, lo que ya no entra se cae; sin presas, se vacían", () => {
    const m = { ...conPierna, cocciones: [{ insumoId: 20, piezas: { contra: 1 } }] };
    expect(ajustarCocciones({ ...m, piezas: { pierna: 1, ala: 1 } }, cuartoBroaster).cocciones).toEqual([]);
    expect(ajustarCocciones({ ...m, piezas: null }, cuartoBroaster).cocciones).toEqual([]);
    expect(ajustarCocciones(m, cuartoBroaster)).toBe(m);
  });

  it("cambiarCoccion suma y resta una presa, entre 0 y lo que queda de esa pieza", () => {
    let m = cambiarCoccion(conPierna, cuartoBroaster, 20, "contra", 1);
    expect(m.cocciones).toEqual([{ insumoId: 20, piezas: { contra: 1 } }]);
    // El plato lleva una sola contra: no hay segunda.
    expect(cambiarCoccion(m, cuartoBroaster, 20, "contra", 1)).toEqual(m);
    // Una pieza que el plato no lleva tampoco.
    expect(cambiarCoccion(m, cuartoBroaster, 20, "ala", 1)).toEqual(m);
    m = cambiarCoccion(m, cuartoBroaster, 20, "contra", -1);
    expect(m.cocciones).toEqual([]);
    expect(cambiarCoccion(m, cuartoBroaster, 20, "contra", -1).cocciones).toEqual([]);
  });

  it("lo que queda de una pieza descuenta lo que llevan las otras cocciones", () => {
    const dos = { ...cuartoBroaster, otrasCocciones: [brasa, { insumoId: 30, nombre: "Pollo Horno" }] };
    let m = cambiarCoccion(conPierna, dos, 20, "contra", 1);
    m = cambiarCoccion(m, dos, 30, "contra", 1);
    expect(m.cocciones).toEqual([{ insumoId: 20, piezas: { contra: 1 } }]);
  });

  it("en el medio se elige de una, sin haber marcado presas", () => {
    let m = cambiarCoccion(sinMarcar, medioBroaster, 20, "pierna", 1);
    m = cambiarCoccion(m, medioBroaster, 20, "contra", 1);
    expect(m.cocciones).toEqual([{ insumoId: 20, piezas: { pierna: 1, contra: 1 } }]);
    expect(cambiarCoccion(m, medioBroaster, 20, "pierna", 1)).toEqual(m);
  });

  it("marcasDelArmado trae las cocciones del armado", () => {
    const m = marcasDelArmado({ piezas: { pierna: 1, contra: 1 }, cocciones: [{ insumoId: 20, piezas: { contra: 1 } }] }, cuartoBroaster);
    expect(m.cocciones).toEqual([{ insumoId: 20, piezas: { contra: 1 } }]);
    expect(marcasDelArmado(undefined, cuartoBroaster).cocciones).toEqual([]);
  });
});
