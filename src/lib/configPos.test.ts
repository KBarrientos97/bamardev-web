import { describe, expect, it } from "vitest";
import {
  alTocarDeLaSesion,
  CAMPOS_PROPIOS,
  CONFIG_POS_DE_SIEMPRE,
  configPosDe,
  limpiarNotasRapidas,
  MAX_LARGO_NOTA_RAPIDA,
  MAX_NOTAS_RAPIDAS,
  mismaConfigPos,
  normalizarConfigPos,
  normalizarMiConfigPos,
  NOTAS_RAPIDAS_SUGERIDAS,
  ordenarCategorias,
  yaEstaLaNota,
} from "./configPos";

/**
 * Configuración › Punto de venta (16-nov): lo que no viene vale lo de fábrica,
 * que es el POS de siempre. Una sesión vieja o un backend que todavía no lo
 * manda no pueden cambiar cómo se cobra.
 */

// Los billetes (Configuración › Caja, 17-nov) valen «sí» de fábrica: contar al abrir y al cerrar es lo de siempre.
const DE_SIEMPRE = {
  vista: "TARJETAS",
  cobro: "APARTE",
  iconos: true,
  filtros: true,
  ordenCategorias: [],
  billetesAlAbrir: true,
  billetesAlCerrar: true,
  // Delivery full (18-nov): los dos apagados de fábrica.
  imprimirPlataformas: false,
  rendirRepartidores: false,
  // Punto de venta rápido (1-dic): sin notas rápidas, la nota de la línea es la de siempre.
  notasRapidas: [],
  // «Al tocar un plato» (9-dic): el plato entra directo, como siempre.
  alTocarPlato: "DIRECTO",
  // «Imprimir al cobrar» (Kevin, 11-dic): el papel sale como lo eligió el negocio.
  imprimirAlCobrar: true,
};

describe("normalizarConfigPos", () => {
  it.each([undefined, null, "COLUMNAS", 3, []])("sin un objeto (%s): lo de fábrica", (crudo) => {
    expect(normalizarConfigPos(crudo)).toEqual(DE_SIEMPRE);
  });

  it("lo que viene bien se respeta", () => {
    expect(
      normalizarConfigPos({ vista: "COLUMNAS", cobro: "EN_VENTA", iconos: false, filtros: false, ordenCategorias: [4, 2] }),
    ).toEqual({ ...DE_SIEMPRE, vista: "COLUMNAS", cobro: "EN_VENTA", iconos: false, filtros: false, ordenCategorias: [4, 2] });
  });

  it("un campo roto no tira abajo a los demás: vale lo de fábrica sólo ése", () => {
    expect(normalizarConfigPos({ vista: "MOSAICO", cobro: "EN_VENTA", iconos: "no", filtros: null })).toEqual({
      ...DE_SIEMPRE,
      cobro: "EN_VENTA",
    });
  });

  it("el orden sin repetidos ni basura", () => {
    expect(normalizarConfigPos({ ordenCategorias: [3, "1", 3, 2.5, 7, null] }).ordenCategorias).toEqual([3, 7]);
    expect(normalizarConfigPos({ ordenCategorias: "3,1" }).ordenCategorias).toEqual([]);
  });

  it("un campo que esta versión no conoce (el destino del pedido, que no es un ajuste) se ignora", () => {
    expect(normalizarConfigPos({ consumo: "LLEVAR" })).toEqual(DE_SIEMPRE);
  });

  it("los billetes se leen aparte: apagar uno no toca al otro, y un dato roto vale «sí»", () => {
    expect(normalizarConfigPos({ billetesAlAbrir: false })).toEqual({ ...DE_SIEMPRE, billetesAlAbrir: false });
    expect(normalizarConfigPos({ billetesAlCerrar: false })).toEqual({ ...DE_SIEMPRE, billetesAlCerrar: false });
    expect(normalizarConfigPos({ billetesAlAbrir: "no", billetesAlCerrar: null })).toEqual(DE_SIEMPRE);
  });

  it("devuelve copias: tocar el resultado no cambia lo de fábrica", () => {
    const c = normalizarConfigPos(null);
    c.ordenCategorias.push(9);
    c.notasRapidas.push("Sin sal");
    expect(CONFIG_POS_DE_SIEMPRE.ordenCategorias).toEqual([]);
    expect(CONFIG_POS_DE_SIEMPRE.notasRapidas).toEqual([]);
    expect(normalizarConfigPos({}).notasRapidas).toEqual([]);
  });
});

describe("configPosDe: la de la sesión", () => {
  it("el restaurante lee la suya", () => {
    expect(configPosDe({ tipoNegocio: "RESTAURANTE", pos: { vista: "COLUMNAS" } }).vista).toBe("COLUMNAS");
  });

  it("una sesión sin el campo: el POS de siempre", () => {
    expect(configPosDe({ tipoNegocio: "RESTAURANTE" })).toEqual(DE_SIEMPRE);
    expect(configPosDe(null)).toEqual(DE_SIEMPRE);
  });

  it.each(["FARMACIA", "PELUQUERIA", "MINIMARKET", "BILLAR", undefined])(
    "%s no tiene la pantalla: aunque llegue algo, el POS de siempre",
    (rubro) => {
      expect(configPosDe({ tipoNegocio: rubro, pos: { vista: "COLUMNAS", cobro: "EN_VENTA" } })).toEqual(DE_SIEMPRE);
    },
  );
});

describe("mismaConfigPos", () => {
  it("compara por contenido, con el orden", () => {
    const a = normalizarConfigPos({ ordenCategorias: [1, 2] });
    expect(mismaConfigPos(a, normalizarConfigPos({ ordenCategorias: [1, 2] }))).toBe(true);
    expect(mismaConfigPos(a, normalizarConfigPos({ ordenCategorias: [2, 1] }))).toBe(false);
    expect(mismaConfigPos(a, normalizarConfigPos({ ordenCategorias: [1, 2], iconos: false }))).toBe(false);
  });
});

describe("ordenarCategorias", () => {
  const cat = (id: number, nombre: string) => ({ id, nombre });
  const POLLOS = cat(1, "Pollos");
  const BEBIDAS = cat(2, "Bebidas");
  const EXTRAS = cat(3, "Extras");
  const POSTRES = cat(4, "Postres");

  it("sin orden elegido: el mismo arreglo, tal cual llegó", () => {
    const lista = [POLLOS, BEBIDAS, EXTRAS];
    expect(ordenarCategorias(lista, [])).toBe(lista);
  });

  it("en el orden del dueño", () => {
    expect(ordenarCategorias([POLLOS, BEBIDAS, EXTRAS], [3, 1, 2]).map((c) => c.nombre)).toEqual([
      "Extras",
      "Pollos",
      "Bebidas",
    ]);
  });

  it("las que no están en la lista van después, en el orden en que llegan", () => {
    // Postres se creó después de ordenar: aparece igual, al final.
    expect(ordenarCategorias([POLLOS, POSTRES, BEBIDAS, EXTRAS], [2, 1]).map((c) => c.nombre)).toEqual([
      "Bebidas",
      "Pollos",
      "Postres",
      "Extras",
    ]);
  });

  it("una categoría borrada que seguía en la lista no deja hueco", () => {
    expect(ordenarCategorias([POLLOS, BEBIDAS], [99, 2, 1]).map((c) => c.nombre)).toEqual(["Bebidas", "Pollos"]);
  });

  it("no toca el arreglo que recibe", () => {
    const lista = [POLLOS, BEBIDAS];
    ordenarCategorias(lista, [2, 1]);
    expect(lista).toEqual([POLLOS, BEBIDAS]);
  });
});

describe("delivery full (18-nov): imprimir los pedidos de plataforma y controlar la plata de los repartidores", () => {
  it("de fábrica, los dos apagados", () => {
    expect(CONFIG_POS_DE_SIEMPRE.imprimirPlataformas).toBe(false);
    expect(CONFIG_POS_DE_SIEMPRE.rendirRepartidores).toBe(false);
  });

  it("un pos de antes, que no los trae, los deja apagados y respeta lo demás", () => {
    expect(normalizarConfigPos({ vista: "COLUMNAS" })).toEqual({ ...DE_SIEMPRE, vista: "COLUMNAS" });
  });

  it("prendidos se respetan, cada uno por su lado", () => {
    expect(normalizarConfigPos({ imprimirPlataformas: true })).toMatchObject({ imprimirPlataformas: true, rendirRepartidores: false });
    expect(normalizarConfigPos({ rendirRepartidores: true })).toMatchObject({ imprimirPlataformas: false, rendirRepartidores: true });
  });

  it.each([null, "true", 1, "si"])("un valor que no es true (%s) vale apagado", (v) => {
    expect(normalizarConfigPos({ imprimirPlataformas: v, rendirRepartidores: v })).toEqual(DE_SIEMPRE);
  });

  it("cuentan para saber si dos configuraciones son la misma", () => {
    const a = normalizarConfigPos(null);
    expect(mismaConfigPos(a, normalizarConfigPos({ imprimirPlataformas: true }))).toBe(false);
    expect(mismaConfigPos(a, normalizarConfigPos({ rendirRepartidores: true }))).toBe(false);
    expect(mismaConfigPos(normalizarConfigPos({ imprimirPlataformas: true }), normalizarConfigPos({ imprimirPlataformas: true }))).toBe(true);
  });

  it("sólo el restaurante: en otro rubro siguen apagados aunque lleguen prendidos", () => {
    expect(configPosDe({ tipoNegocio: "RESTAURANTE", pos: { imprimirPlataformas: true } }).imprimirPlataformas).toBe(true);
    expect(configPosDe({ tipoNegocio: "FARMACIA", pos: { imprimirPlataformas: true, rendirRepartidores: true } })).toEqual(DE_SIEMPRE);
  });
});

/**
 * Punto de venta rápido (CONTRATO-pos-rapido-1dic §4.1): las frases que el
 * cajero toca en vez de escribir la nota de una línea.
 */
describe("limpiarNotasRapidas: la misma regla que `notasRapidasLimpias` del backend", () => {
  // Son los casos de `notasRapidasLimpias (1-dic)` en pos-config.spec.ts del
  // backend, uno por uno, más lo que sólo pasa al leer (algo que no es una
  // lista). Si un caso cambia allá, cambia acá, y al revés.
  const QUINCE = Array.from({ length: 15 }, (_, i) => `Nota ${i + 1}`);
  const AJI = "\u{1F336}"; // El ají: dos unidades de UTF-16, una letra.
  const MORRON = "Sin cebolla ni tomate ni morrón"; // 31 letras.
  const CASOS: [string, unknown, string[]][] = [
    ["algo que no es una lista es la lista vacía", "Extra ají", []],
    ["null también", null, []],
    ["y un objeto, aunque parezca una lista", { 0: "Extra ají", length: 1 }, []],
    ["la lista vacía queda vacía", [], []],
    ["sólo textos: lo demás se descarta en silencio", [1, null, undefined, true, {}, ["Sin sal"], "Extra ají"], ["Extra ají"]],
    [
      "sin espacios de más, ni afuera ni adentro",
      ["  Extra   ají ", "\tSin\n sal ", "Bien cocido"],
      ["Extra ají", "Sin sal", "Bien cocido"],
    ],
    ["fuera las vacías (o con sólo espacios y comas)", ["", "   ", "\n", " , ,", "Sin sal"], ["Sin sal"]],
    [
      "fuera las repetidas sin mirar mayúsculas, tildes ni espacios: queda la primera, como vino",
      ["Extra ají", "EXTRA AJI", "extra   ají", "Sin ají", "sin aji", "Sin Ají "],
      ["Extra ají", "Sin ají"],
    ],
    ["la primera manda aunque sea la «fea»", ["SIN AJI", "Sin ají"], ["SIN AJI"]],
    ["la ñ es otra letra, no una n con tilde", ["Sin piña", "Sin pina", "SIN PIÑA"], ["Sin piña", "Sin pina"]],
    [
      "la coma se cambia por un espacio (la nota de la línea separa sus partes con «, »)",
      ["Sin ají, sin sal", "Extra,mayonesa", "Para llevar,"],
      ["Sin ají sin sal", "Extra mayonesa", "Para llevar"],
    ],
    ["sin la coma, «Sin ají, sin sal» y «Sin ají sin sal» son la misma", ["Sin ají, sin sal", "Sin ají sin sal"], ["Sin ají sin sal"]],
    ["cada una se corta a 30 letras", ["a".repeat(45)], ["a".repeat(30)]],
    ["las 30 justas quedan enteras", ["b".repeat(30)], ["b".repeat(30)]],
    ["si la letra 30 es un espacio, se corta y se va", [`${"c".repeat(29)} ${"d".repeat(10)}`], ["c".repeat(29)]],
    ["los espacios de más no cuentan: primero se emprolija, después se corta", [`Sin${" ".repeat(40)}sal`], ["Sin sal"]],
    ["el corte cuenta letras, no partes de un emoji", [`${"e".repeat(29)}${AJI} picante`], [`${"e".repeat(29)}${AJI}`]],
    [
      "dos que sólo difieren después de la letra 30 son la misma",
      [`${MORRON} rojo`, `${MORRON} verde`],
      ["Sin cebolla ni tomate ni morró"],
    ],
    ["como mucho 12, en el orden en que llegaron", QUINCE, QUINCE.slice(0, 12)],
    ["las descartadas no cuentan para las 12", ["", "Nota 1", "nota 1", 7, ...QUINCE.slice(1)], QUINCE.slice(0, 12)],
    ["en el orden en que llegaron", ["Sin sal", "Extra ají", "Bien cocido"], ["Sin sal", "Extra ají", "Bien cocido"]],
  ];

  it("los topes son los del backend", () => {
    expect(MAX_NOTAS_RAPIDAS).toBe(12);
    expect(MAX_LARGO_NOTA_RAPIDA).toBe(30);
  });

  it.each(CASOS)("%s", (_, crudo, esperado) => {
    expect(limpiarNotasRapidas(crudo)).toEqual(esperado);
  });

  it.each(CASOS)("limpiar lo ya limpio no cambia nada (%s)", (_, crudo) => {
    const limpias = limpiarNotasRapidas(crudo);
    expect(limpiarNotasRapidas(limpias)).toEqual(limpias);
  });

  it("el emoji cortado queda entero: 30 letras, sin un carácter roto", () => {
    const [nota] = limpiarNotasRapidas([`${"e".repeat(29)}${AJI} picante`]);
    expect(Array.from(nota)).toHaveLength(30);
    expect(nota.endsWith(AJI)).toBe(true);
  });

  it("no toca la lista que recibe", () => {
    const crudas = ["  Sin sal ", "SIN SAL"];
    limpiarNotasRapidas(crudas);
    expect(crudas).toEqual(["  Sin sal ", "SIN SAL"]);
  });
});

describe("yaEstaLaNota", () => {
  it("con la vara de la limpieza: sin mirar mayúsculas, tildes ni espacios de más", () => {
    const notas = ["Extra ají", "Sin sal"];
    expect(yaEstaLaNota(notas, "extra aji")).toBe(true);
    expect(yaEstaLaNota(notas, "  SIN   SAL ")).toBe(true);
    expect(yaEstaLaNota(notas, "Sin cebolla")).toBe(false);
  });

  it("una vacía nunca está", () => {
    expect(yaEstaLaNota(["Extra ají"], "   ")).toBe(false);
    expect(yaEstaLaNota([], "Extra ají")).toBe(false);
  });
});

describe("notas rápidas en la configuración del punto de venta (1-dic)", () => {
  it("las sugeridas son las ocho del contrato, y la limpieza las deja tal cual", () => {
    expect(NOTAS_RAPIDAS_SUGERIDAS).toEqual([
      "Extra ají",
      "Sin ají",
      "Sin sal",
      "Bien cocido",
      "Sin cebolla",
      "Sin mayonesa",
      "Salsas aparte",
      "Para compartir",
    ]);
    expect(limpiarNotasRapidas(NOTAS_RAPIDAS_SUGERIDAS)).toEqual(NOTAS_RAPIDAS_SUGERIDAS);
  });

  it("de fábrica, vacía; un pos de antes, que no la trae, la deja vacía y respeta lo demás", () => {
    expect(CONFIG_POS_DE_SIEMPRE.notasRapidas).toEqual([]);
    expect(normalizarConfigPos({ vista: "COLUMNAS" })).toEqual({ ...DE_SIEMPRE, vista: "COLUMNAS" });
  });

  it.each([null, "Extra ají", 3, { 0: "Sin sal" }])("algo que no es una lista (%s) es la lista vacía", (v) => {
    expect(normalizarConfigPos({ notasRapidas: v, vista: "COLUMNAS" })).toEqual({ ...DE_SIEMPRE, vista: "COLUMNAS" });
  });

  it("se lee limpia, con la regla del backend", () => {
    expect(normalizarConfigPos({ notasRapidas: [" Extra   ají ", "extra aji", 7, "Sin sal, por favor"] }).notasRapidas).toEqual([
      "Extra ají",
      "Sin sal por favor",
    ]);
  });

  it("viene antes de «Al tocar un plato» y de «Imprimir al cobrar», las últimas claves del backend", () => {
    expect(Object.keys(normalizarConfigPos(null)).at(-3)).toBe("notasRapidas");
    expect(Object.keys(normalizarConfigPos({ notasRapidas: ["Sin sal"] })).at(-2)).toBe("alTocarPlato");
  });

  it("cuenta para saber si dos configuraciones son la misma: mismo largo, mismas frases, mismo orden", () => {
    const con = (notasRapidas: string[]) => normalizarConfigPos({ notasRapidas });
    expect(mismaConfigPos(con(["Sin sal", "Extra ají"]), con(["Sin sal", "Extra ají"]))).toBe(true);
    expect(mismaConfigPos(con([]), normalizarConfigPos(null))).toBe(true);
    expect(mismaConfigPos(con(["Sin sal", "Extra ají"]), con(["Extra ají", "Sin sal"]))).toBe(false);
    expect(mismaConfigPos(con(["Sin sal"]), con(["Sin sal", "Extra ají"]))).toBe(false);
    expect(mismaConfigPos(con(["Sin sal"]), con(["Sin ají"]))).toBe(false);
  });

  it("es sólo del negocio: no es un campo propio, y el cajero ve la del negocio", () => {
    expect(CAMPOS_PROPIOS).not.toContain("notasRapidas");
    const mia = normalizarMiConfigPos({
      config: { notasRapidas: ["Sin sal"] },
      propios: ["notasRapidas", "vista"],
      esDelNegocio: false,
    });
    expect(mia.config.notasRapidas).toEqual(["Sin sal"]);
    expect(mia.propios).toEqual(["vista"]);
  });

  it("sólo el restaurante: en otro rubro, vacía aunque llegue", () => {
    expect(configPosDe({ tipoNegocio: "RESTAURANTE", pos: { notasRapidas: ["Sin sal"] } }).notasRapidas).toEqual(["Sin sal"]);
    expect(configPosDe({ tipoNegocio: "FARMACIA", pos: { notasRapidas: ["Sin sal"] } }).notasRapidas).toEqual([]);
  });
});

describe("«Al tocar un plato» (9-dic, CONTRATO-plato-por-plato §3.2)", () => {
  it("de siempre entra directo, y los tres valores se leen", () => {
    expect(CONFIG_POS_DE_SIEMPRE.alTocarPlato).toBe("DIRECTO");
    for (const v of ["DIRECTO", "PRESA", "HOJA"]) expect(normalizarConfigPos({ alTocarPlato: v }).alTocarPlato).toBe(v);
  });

  it("lo que no es uno de los tres vale lo de la sesión (o directo)", () => {
    for (const v of ["TODO", "presa", 1, null, undefined, true]) {
      expect(normalizarConfigPos({ alTocarPlato: v }).alTocarPlato).toBe("DIRECTO");
      expect(normalizarConfigPos({ alTocarPlato: v }, "PRESA").alTocarPlato).toBe("PRESA");
    }
    expect(normalizarConfigPos(null, "PRESA").alTocarPlato).toBe("PRESA");
  });

  it("un backend que no lo manda se deduce de la sesión: preguntar la presa prendido es «PRESA»", () => {
    expect(alTocarDeLaSesion({ elegirPresa: true })).toBe("PRESA");
    expect(alTocarDeLaSesion({ elegirPresa: false })).toBe("DIRECTO");
    expect(alTocarDeLaSesion(null)).toBe("DIRECTO");
    const pos = { vista: "COLUMNAS" as const };
    expect(configPosDe({ tipoNegocio: "RESTAURANTE", pos, recetas: { activas: true, elegirPresa: true, puroDoble: true } }).alTocarPlato).toBe("PRESA");
    expect(configPosDe({ tipoNegocio: "RESTAURANTE", pos }).alTocarPlato).toBe("DIRECTO");
  });

  it("si el backend lo manda, manda él (aunque la sesión diga otra cosa)", () => {
    const recetas = { activas: true, elegirPresa: true, puroDoble: true };
    expect(configPosDe({ tipoNegocio: "RESTAURANTE", pos: { alTocarPlato: "DIRECTO" }, recetas }).alTocarPlato).toBe("DIRECTO");
    expect(configPosDe({ tipoNegocio: "RESTAURANTE", pos: { alTocarPlato: "HOJA" } }).alTocarPlato).toBe("HOJA");
  });

  it("es propio del cajero y cuenta para saber si dos configuraciones son la misma", () => {
    expect(CAMPOS_PROPIOS).toContain("alTocarPlato");
    const mia = normalizarMiConfigPos({ config: { alTocarPlato: "HOJA" }, propios: ["alTocarPlato", "mesas"], esDelNegocio: false });
    expect(mia.config.alTocarPlato).toBe("HOJA");
    expect(mia.propios).toEqual(["alTocarPlato"]);
    expect(mismaConfigPos(normalizarConfigPos({ alTocarPlato: "HOJA" }), normalizarConfigPos({ alTocarPlato: "PRESA" }))).toBe(false);
    expect(mismaConfigPos(normalizarConfigPos({ alTocarPlato: "HOJA" }), normalizarConfigPos({ alTocarPlato: "HOJA" }))).toBe(true);
  });
});

describe("«Imprimir al cobrar» por cajero (Kevin, 11-dic)", () => {
  it("de fábrica el papel sale como lo eligió el negocio", () => {
    expect(CONFIG_POS_DE_SIEMPRE.imprimirAlCobrar).toBe(true);
    expect(normalizarConfigPos(null).imprimirAlCobrar).toBe(true);
  });

  it("sólo un false explícito lo apaga: un backend viejo, null o basura lo dejan prendido", () => {
    expect(normalizarConfigPos({ imprimirAlCobrar: false }).imprimirAlCobrar).toBe(false);
    for (const v of [true, null, undefined, 0, "false"]) expect(normalizarConfigPos({ imprimirAlCobrar: v }).imprimirAlCobrar).toBe(true);
  });

  it("es propio del cajero, y la respuesta dice si el servidor lo conoce", () => {
    expect(CAMPOS_PROPIOS).toContain("imprimirAlCobrar");
    const con = normalizarMiConfigPos({ config: { imprimirAlCobrar: false }, propios: ["imprimirAlCobrar"], esDelNegocio: false });
    expect(con.config.imprimirAlCobrar).toBe(false);
    expect(con.propios).toEqual(["imprimirAlCobrar"]);
    expect(con.conImprimirAlCobrar).toBe(true);
    // Un backend de antes no manda la clave: guardar daría 400, así que no se ofrece.
    expect(normalizarMiConfigPos({ config: { vista: "TARJETAS" }, propios: [], esDelNegocio: false }).conImprimirAlCobrar).toBe(false);
    // El dueño no tiene capa propia.
    expect(normalizarMiConfigPos({ config: { imprimirAlCobrar: true }, propios: [], esDelNegocio: true }).conImprimirAlCobrar).toBe(false);
  });

  it("cuenta para saber si dos configuraciones son la misma, y sólo el restaurante la lee de la sesión", () => {
    expect(mismaConfigPos(normalizarConfigPos({ imprimirAlCobrar: false }), normalizarConfigPos({}))).toBe(false);
    expect(configPosDe({ tipoNegocio: "RESTAURANTE", pos: { imprimirAlCobrar: false } }).imprimirAlCobrar).toBe(false);
    expect(configPosDe({ tipoNegocio: "FARMACIA", pos: { imprimirAlCobrar: false } }).imprimirAlCobrar).toBe(true);
  });
});
