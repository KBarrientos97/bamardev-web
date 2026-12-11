import { describe, expect, it } from "vitest";
import {
  ayudaPuro,
  cantidadDe,
  conArticulo,
  cuantoEnPorciones,
  cuantoEsEnElPlato,
  esDePresas,
  faltanCostoPorTipo,
  textoPreparadoSinCosto,
  nombreDeUnidad,
  plural,
  porcionesDeLaCantidad,
  queEsLaPorcion,
  reglaDeCantidad,
  resumenReceta,
  textoAlcanza,
  textoCantidadEnResumen,
  textoCantidadMal,
  textoCausa,
  textoCostoBase,
  textoDiferencia,
  textoDosVeces,
  textoEnSuUnidad,
  textoFueraDeLosInsumos,
  textoGanancia,
  textoGuardadoParcial,
  textoGuardarRecetas,
  textoParte,
  textoPoneCuanto,
  textoPresas,
  textoProblema,
  textoPuroDeFila,
  textoQueQueda,
  textoRecetasGuardadas,
  tituloAviso,
  unir,
} from "./textos";

/** Las frases de la receta del plato y del tablero: lo que lee el dueño. */

describe("palabras", () => {
  it("une con comas y «y» (o «ni»)", () => {
    expect(unir([])).toBe("");
    expect(unir(["arroz"])).toBe("arroz");
    expect(unir(["arroz", "papa"])).toBe("arroz y papa");
    expect(unir(["arroz", "papa", "fideo"], "ni")).toBe("arroz, papa ni fideo");
  });

  it("los plurales de cocina", () => {
    expect(plural("porción")).toBe("porciones");
    expect(plural("presa")).toBe("presas");
    expect(plural("unidad")).toBe("unidades");
    expect(plural("vaso")).toBe("vasos");
    expect(plural("Quintal")).toBe("Quintales");
    expect(plural("Bidón")).toBe("Bidones");
    expect(cantidadDe(1, "porción")).toBe("1 porción");
    expect(cantidadDe(2, "porción")).toBe("2 porciones");
    expect(cantidadDe(0.5, "presa")).toBe("0,5 presas");
  });

  it("la unidad base en una frase, y el bulto con su artículo", () => {
    expect(nombreDeUnidad("Kilogramo")).toBe("kilo");
    expect(nombreDeUnidad("Litro")).toBe("litro");
    expect(nombreDeUnidad("Unidad")).toBe("unidad");
    expect(nombreDeUnidad(null)).toBe("unidad");
    expect(conArticulo("Quintal")).toBe("el quintal");
    expect(conArticulo("Bolsa")).toBe("la bolsa");
    expect(conArticulo("Bidón")).toBe("el bidón");
    expect(conArticulo("unidad")).toBe("la unidad");
  });
});

describe("el aviso de «Costos de platos»", () => {
  // El quintal de Bs 276 y después el de Bs 290: el costo del kilo viaja con
  // seis decimales (290 ÷ 46 = 6,304348, CONTRATO-costo-6-decimales §3).
  const ARROZ = {
    insumoId: 5,
    nombre: "Arroz",
    compraUnidad: "Quintal",
    compraContenido: 46,
    unidad: "Kilogramo",
    costoAntes: 6,
    costoAhora: 6.304348,
  };

  it("la causa se dice por bulto si se compra así, con lo que se pagó", () => {
    // 46 × 6,304348 = 290,000008: el dueño lee los Bs 290 que pagó, no 289,80.
    expect(textoCausa(ARROZ)).toBe("Arroz: el quintal pasó de Bs 276,00 a Bs 290,00.");
  });

  it("sin bulto, por la unidad base", () => {
    expect(textoCausa({ ...ARROZ, compraUnidad: null, compraContenido: null })).toBe(
      "Arroz: el kilo pasó de Bs 6,00 a Bs 6,30.",
    );
  });

  it("si el costo del insumo es el mismo, lo que cambió fue el rinde", () => {
    expect(textoCausa({ ...ARROZ, costoAhora: 6 })).toBe("Arroz: cambió lo que rinde.");
    expect(textoCausa({ ...ARROZ, costoAntes: 6.304348 })).toBe("Arroz: cambió lo que rinde.");
    // El mismo costo con el ruido de la cuenta (290 ÷ 46 = 6,30434782…) sigue siendo el mismo.
    expect(textoCausa({ ...ARROZ, costoAntes: 290 / 46 })).toBe("Arroz: cambió lo que rinde.");
  });

  it("«cambió lo que rinde» sólo con los costos iguales a seis decimales, no a medio centavo (3-dic)", () => {
    // De 6,30 a 6,304348 no llega a medio centavo por kilo, pero es otro costo.
    expect(textoCausa({ ...ARROZ, costoAntes: 6.3 })).toBe("Arroz: el quintal pasó de Bs 289,80 a Bs 290,00.");
    expect(textoCausa({ ...ARROZ, compraUnidad: null, compraContenido: null, costoAntes: 6.3 })).not.toBe(
      "Arroz: cambió lo que rinde.",
    );
  });

  it("otro costo que a la vista da la misma plata no dice «pasó de Bs 6,30 a Bs 6,30»", () => {
    // Por kilo, de 6,30 a 6,304348: los dos se leen Bs 6,30.
    expect(textoCausa({ ...ARROZ, compraUnidad: null, compraContenido: null, costoAntes: 6.3 })).toBe(
      "Arroz: el kilo cambió menos de un centavo.",
    );
    // Con bulto, lo mismo si el bulto tampoco llega a moverse un centavo.
    expect(textoCausa({ ...ARROZ, costoAntes: 6.3043, costoAhora: 6.304348 })).toBe(
      "Arroz: el quintal cambió menos de un centavo.",
    );
  });

  it("subió, bajó o cambió, según los platos", () => {
    expect(tituloAviso([{ antes: 13.9, ahora: 14.81 }])).toBe("Subió el costo de 1 plato");
    expect(tituloAviso([{ antes: 14, ahora: 13 }, { antes: 10, ahora: 9 }])).toBe("Bajó el costo de 2 platos");
    expect(tituloAviso([{ antes: 14, ahora: 15 }, { antes: 10, ahora: 9 }])).toBe("Cambió el costo de 2 platos");
    expect(textoDiferencia(13.9, 14.81)).toBe("+ Bs 0,91");
    expect(textoDiferencia(14.81, 13.9)).toBe("− Bs 0,91");
    expect(textoGanancia(13.19)).toBe("Ganás Bs 13,19");
    expect(textoGanancia(-2)).toBe("Perdés Bs 2,00");
  });
});

describe("«se descuenta dos veces» (CONTRATO-produccion-mermas §3.6)", () => {
  it("el insumo suelto que también va dentro de un preparado del plato (o de dos)", () => {
    expect(textoDosVeces("Aceite", ["Pollo broaster"])).toBe(
      "Aceite ya va en la receta de Pollo broaster. Si lo dejás también acá, se descuenta dos veces.",
    );
    expect(textoDosVeces("Aceite", ["Pollo broaster", "Llajua"])).toBe(
      "Aceite ya va en las recetas de Pollo broaster y Llajua. Si lo dejás también acá, se descuenta dos veces.",
    );
  });
});

describe("la receta", () => {
  it("para cuántos platos alcanza", () => {
    expect(textoAlcanza(120)).toBe("Alcanza para 120 platos");
    expect(textoAlcanza(1)).toBe("Alcanza para 1 plato");
    expect(textoAlcanza(0)).toBe("Ya no alcanza para ningún plato");
    expect(textoAlcanza(-3)).toBe("Ya no alcanza para ningún plato");
    expect(textoAlcanza(null)).toBeNull();
  });

  it("qué insumos van en «Presas»", () => {
    expect(esDePresas({ porcionNombre: "presa", partes: null })).toBe(true);
    expect(esDePresas({ porcionNombre: "porción", partes: "POLLO_8" })).toBe(true);
    expect(esDePresas({ porcionNombre: "porción", partes: null })).toBe(false);
  });

  it("qué pasa al vender según las presas (y el ajuste de elegirla)", () => {
    expect(textoPresas(4, "POLLO_8", false)).toMatch(/^Una de cada una/);
    expect(textoPresas(8, "POLLO_8", true)).toMatch(/^Las ocho/);
    expect(textoPresas(1, "POLLO_8", true)).toMatch(/^Al vender, el cajero toca cuál salió/);
    expect(textoPresas(2, "POLLO_8", true)).toMatch(/^Al vender: «Ala» es pecho y ala; «Pierna» es pierna y contra/);
    // Sin el ajuste no se pregunta, pero la presa se marca desde el pedido si la
    // piden (1-dic); y sin pollo entero no se reparte nada.
    const aPedido = "No se pregunta al vender: sale de la presa que haya. Si el cliente pide una, el cajero la marca desde el pedido.";
    expect(textoPresas(1, "POLLO_8", false)).toBe(aPedido);
    expect(textoPresas(2, "POLLO_8", false)).toBe(aPedido);
    expect(textoPresas(1, null, false)).toBe("No se pregunta al vender: sale de la presa que haya.");
    expect(textoPresas(4, null, true)).toBe("No se pregunta al vender: sale de la presa que haya.");
    expect(textoPresas(3, "POLLO_8", true)).toBe("No se pregunta al vender: sale de la presa que haya.");
  });

  it("el resumen de una línea, por grupo", () => {
    expect(
      resumenReceta([
        { nombre: "Aceite", grupo: "FIJO", porciones: 1 },
        { nombre: "Bandeja", grupo: "FIJO", porciones: 1 },
        { nombre: "Arroz", grupo: "GUARNICION", porciones: 1 },
        { nombre: "Papa", grupo: "GUARNICION", porciones: 1 },
        { nombre: "Pollo para broaster", grupo: "PRESA", porciones: 2 },
      ]),
    ).toBe("Lleva siempre Aceite y Bandeja · Guarnición: Arroz y Papa · 2 presas de Pollo para broaster");
    expect(resumenReceta([])).toBe("Todavía no lleva ningún insumo.");
    expect(
      resumenReceta([
        { nombre: "Aceite", grupo: "FIJO", porciones: 1 },
        { nombre: "Bandeja", grupo: "LLEVAR", porciones: 1 },
        { nombre: "Bolsa", grupo: "LLEVAR", porciones: 1 },
      ]),
    ).toBe("Lleva siempre Aceite · Para llevar: Bandeja y Bolsa");
  });
});

describe("qué es una porción y cuánto es en el plato (28-nov)", () => {
  const ARROZ = { unidad: "Kilogramo", rindeCantidad: 1, rindePorciones: 12, porcionNombre: "porción" };
  const ACEITE = { unidad: "Litro", rindeCantidad: 20, rindePorciones: 500, porcionNombre: "porción" };
  const POLLO = { unidad: "Unidad", rindeCantidad: 1, rindePorciones: 8, porcionNombre: "presa" };
  const BOLSA = { unidad: "Bolsa", rindeCantidad: 1, rindePorciones: 4, porcionNombre: "porción" };
  // Un pan que se sirve entero: la porción es la unidad misma.
  const PAN = { unidad: "Unidad", rindeCantidad: 1, rindePorciones: 1, porcionNombre: "unidad" };

  it("la porción dicha con su rinde: «rinde» con uno, «rinden» con más", () => {
    expect(queEsLaPorcion(ARROZ)).toBe("1 kilo rinde 12 porciones");
    expect(queEsLaPorcion(ACEITE)).toBe("20 litros rinden 500 porciones");
    expect(queEsLaPorcion(POLLO)).toBe("1 unidad rinde 8 presas");
    expect(queEsLaPorcion({ ...ARROZ, unidad: "kg" })).toBe("1 kilo rinde 12 porciones");
    expect(queEsLaPorcion({ ...BOLSA, rindeCantidad: 2, rindePorciones: 30 })).toBe("2 bolsas rinden 30 porciones");
  });

  it("sin el rinde (un backend de antes) o sin nada nuevo que decir, no hay línea", () => {
    expect(queEsLaPorcion({ unidad: "Kilogramo", porcionNombre: "porción" })).toBeNull();
    expect(queEsLaPorcion({ ...ARROZ, rindePorciones: null })).toBeNull();
    expect(queEsLaPorcion({ ...ARROZ, porcionNombre: "" })).toBeNull();
    expect(queEsLaPorcion(PAN)).toBeNull();
  });

  it("en kilos: gramos enteros por debajo de 1 kg; desde 1 kg, kg con hasta 2 decimales", () => {
    expect(cuantoEsEnElPlato(3, ARROZ)).toBe("3 porciones = 250 g");
    expect(cuantoEsEnElPlato(1, ARROZ)).toBe("1 porción ≈ 83 g");
    expect(cuantoEsEnElPlato(0.5, ARROZ)).toBe("0,5 porciones ≈ 42 g");
    expect(cuantoEsEnElPlato(12, ARROZ)).toBe("12 porciones = 1 kg");
    expect(cuantoEsEnElPlato(15, ARROZ)).toBe("15 porciones = 1,25 kg");
    expect(cuantoEsEnElPlato(13, ARROZ)).toBe("13 porciones ≈ 1,08 kg");
  });

  it("en litros: mililitros por debajo de 1 L; desde 1 L, en L", () => {
    expect(cuantoEsEnElPlato(2, ACEITE)).toBe("2 porciones = 80 ml");
    expect(cuantoEsEnElPlato(25, ACEITE)).toBe("25 porciones = 1 L");
    expect(cuantoEsEnElPlato(40, ACEITE)).toBe("40 porciones = 1,6 L");
  });

  it("en unidades, con hasta 2 decimales; en otra unidad, con su nombre", () => {
    expect(cuantoEsEnElPlato(2, POLLO)).toBe("2 presas = 0,25 unidades");
    expect(cuantoEsEnElPlato(8, POLLO)).toBe("8 presas = 1 unidad");
    expect(cuantoEsEnElPlato(1, POLLO)).toBe("1 presa ≈ 0,13 unidades");
    expect(cuantoEsEnElPlato(3, BOLSA)).toBe("3 porciones = 0,75 bolsas");
  });

  it("lo que no llega a lo más chico que se muestra no es «0 g»", () => {
    expect(cuantoEsEnElPlato(1, { unidad: "Kilogramo", rindeCantidad: 1, rindePorciones: 5000, porcionNombre: "pizca" })).toBe(
      "1 pizca = menos de 1 g",
    );
  });

  it("sin porciones, sin el rinde o sin nada nuevo que decir, no hay línea", () => {
    expect(cuantoEsEnElPlato(null, ARROZ)).toBeNull();
    expect(cuantoEsEnElPlato(0, ARROZ)).toBeNull();
    expect(cuantoEsEnElPlato(2, { unidad: "Kilogramo", porcionNombre: "porción" })).toBeNull();
    expect(cuantoEsEnElPlato(2, PAN)).toBeNull();
  });

  it("el encabezado de cada parte: cuántos insumos y lo que suman (la plata, sólo con costos)", () => {
    expect(textoParte(3, 2.34, true)).toBe("3 insumos · Bs 2,34");
    expect(textoParte(1, 0.62, true)).toBe("1 insumo · Bs 0,62");
    // Ninguno con costo todavía: no es «Bs 0,00».
    expect(textoParte(2, null, true)).toBe("2 insumos · sin costo");
    expect(textoParte(3, 2.34, false)).toBe("3 insumos");
    expect(textoParte(0, null, true)).toBeNull();
  });

  it("la ayuda del «puro», según el ajuste", () => {
    expect(ayudaPuro(true)).toBe("«Pura papa»: va sólo la papa y descuenta doble porción.");
    expect(ayudaPuro(false)).toBe("«Pura papa»: va sólo la papa y descuenta la misma porción.");
  });
});

describe("un renglón por cantidad exacta (29-nov)", () => {
  const ARROZ = { unidad: "Kilogramo", rindeCantidad: 1, rindePorciones: 12, porcionNombre: "plato" };
  const PAPA = { unidad: "Kilogramo", rindeCantidad: 1, rindePorciones: 4, porcionNombre: "porción" };
  const ACEITE = { unidad: "Litro", rindeCantidad: 20, rindePorciones: 500, porcionNombre: "porción" };
  const PAN = { unidad: "Unidad", rindeCantidad: 1, rindePorciones: 1, porcionNombre: "unidad" };
  const SAL = { unidad: "Kilogramo" };

  it("lo que cuesta la unidad base, con su artículo", () => {
    expect(textoCostoBase(6.3, "Kilogramo")).toBe("Bs 6,30 el kilo");
    expect(textoCostoBase(15.5, "Litro")).toBe("Bs 15,50 el litro");
    expect(textoCostoBase(2.5, "Unidad")).toBe("Bs 2,50 la unidad");
    expect(textoCostoBase(12, "Bolsa")).toBe("Bs 12,00 la bolsa");
  });

  it("con el costo de seis decimales (3-dic), a centavos", () => {
    expect(textoCostoBase(6.304348, "Kilogramo")).toBe("Bs 6,30 el kilo");
    // Un bidón de 20 L por Bs 290,50.
    expect(textoCostoBase(290.5 / 20, "Litro")).toBe("Bs 14,53 el litro");
    expect(textoCostoBase(0.035, "Unidad")).toBe("Bs 0,04 la unidad");
  });

  it("cuántas porciones son, con hasta 2 decimales y si hubo que redondear", () => {
    expect(porcionesDeLaCantidad(0.25, ARROZ)).toEqual({ texto: "3 platos", aprox: false });
    expect(porcionesDeLaCantidad(0.15, ARROZ)).toEqual({ texto: "1,8 platos", aprox: false });
    expect(porcionesDeLaCantidad(0.083, ARROZ)).toEqual({ texto: "1 plato", aprox: true });
    expect(porcionesDeLaCantidad(0.0001, ARROZ)).toEqual({ texto: "menos de 0,01 platos", aprox: false });
    expect(porcionesDeLaCantidad(0.25, SAL)).toBeNull();
    expect(porcionesDeLaCantidad(0, ARROZ)).toBeNull();
  });

  it("debajo del nombre: lo escrito y cuántas porciones son («≈» sólo si se redondeó)", () => {
    expect(cuantoEnPorciones(250, "CHICA", ARROZ)).toBe("250 g = 3 platos");
    expect(cuantoEnPorciones(83, "CHICA", ARROZ)).toBe("83 g ≈ 1 plato");
    expect(cuantoEnPorciones(0.25, "BASE", ARROZ)).toBe("0,25 kg = 3 platos");
    expect(cuantoEnPorciones(1.2, "BASE", PAPA)).toBe("1,2 kg = 4,8 porciones");
    expect(cuantoEnPorciones(40, "CHICA", ACEITE)).toBe("40 ml = 1 porción");
  });

  it("sin rinde, sin número o sin nada nuevo que decir, no hay línea", () => {
    expect(cuantoEnPorciones(5, "CHICA", SAL)).toBeNull();
    expect(cuantoEnPorciones(null, "CHICA", ARROZ)).toBeNull();
    expect(cuantoEnPorciones(0, "CHICA", ARROZ)).toBeNull();
    expect(cuantoEnPorciones(3, "PORCION", ARROZ)).toBeNull();
    // «2 unidades = 2 unidades» no dice nada.
    expect(cuantoEnPorciones(2, "BASE", PAN)).toBeNull();
  });

  it("en el resumen del plato: lo escrito y, entre paréntesis, la equivalencia", () => {
    expect(textoCantidadEnResumen(250, "CHICA", ARROZ)).toBe("250 g (3 platos)");
    expect(textoCantidadEnResumen(83, "CHICA", ARROZ)).toBe("83 g (≈ 1 plato)");
    expect(textoCantidadEnResumen(5, "CHICA", SAL)).toBe("5 g");
    expect(textoCantidadEnResumen(2, "BASE", PAN)).toBe("2 unidades");
  });

  it("mientras falta el número, qué poner", () => {
    expect(textoPoneCuanto("PORCION", ARROZ)).toBe("Poné cuántas porciones");
    expect(textoPoneCuanto("CHICA", ARROZ)).toBe("Poné cuántos gramos");
    expect(textoPoneCuanto("BASE", ARROZ)).toBe("Poné cuántos kilos");
    expect(textoPoneCuanto("CHICA", ACEITE)).toBe("Poné cuántos mililitros");
    expect(textoPoneCuanto("BASE", ACEITE)).toBe("Poné cuántos litros");
    expect(textoPoneCuanto("BASE", PAN)).toBe("Poné cuántas unidades");
    expect(textoPoneCuanto("BASE", { unidad: "Bolsa" })).toBe("Poné cuánto lleva");
  });

  it("lo que vale en cada unidad y lo que no deja guardar", () => {
    expect(reglaDeCantidad("CHICA", SAL)).toBe("más de 0 y en gramos enteros");
    expect(reglaDeCantidad("CHICA", ACEITE)).toBe("más de 0 y en mililitros enteros");
    expect(reglaDeCantidad("BASE", SAL)).toBe("más de 0 y hasta 100.000 kg, con 3 decimales como mucho");
    expect(reglaDeCantidad("BASE", PAN)).toBe("más de 0 y hasta 100.000 unidades, con 3 decimales como mucho");
    expect(textoCantidadMal("Sal", "CHICA", SAL)).toBe("Revisá la cantidad de «Sal»: tiene que ser más de 0 y en gramos enteros.");
  });

  it("la pastilla de un insumo sin rinde en «Agregar»: en qué entra", () => {
    expect(textoEnSuUnidad(SAL)).toBe("En gramos");
    expect(textoEnSuUnidad({ unidad: "Litro" })).toBe("En ml");
    expect(textoEnSuUnidad({ unidad: "Unidad" })).toBe("En unidades");
    expect(textoEnSuUnidad({ unidad: "Bolsa" })).toBe("En bolsas");
  });

  it("en la planilla, una celda por cantidad que no vale dice qué vale ahí", () => {
    expect(
      textoProblema({ tipo: "numero", platoId: 1, insumoId: 7, grupo: "FIJO", unidad: "CHICA" }, "Pique", "Sal", reglaDeCantidad("CHICA", SAL)),
    ).toBe("Pique: la cantidad de Sal tiene que ser más de 0 y en gramos enteros.");
  });
});

describe("la planilla de recetas (28-nov)", () => {
  it("lo que no deja guardar, con el nombre del plato", () => {
    expect(textoProblema({ tipo: "numero", platoId: 1, insumoId: 2, grupo: "FIJO" }, "Chaufa chico", "Arroz")).toBe(
      "Chaufa chico: las porciones de Arroz tienen que ser más de 0 y hasta 1000.",
    );
    expect(textoProblema({ tipo: "numero", platoId: 1, insumoId: 5, grupo: "PRESA" }, "Cuarto", "Pollo")).toBe(
      "Cuarto: las presas de Pollo tienen que ser más de 0 y hasta 1000.",
    );
    expect(textoProblema({ tipo: "dosVeces", platoId: 1, insumoId: 2 }, "Chaufa grande", "Arroz")).toBe(
      "Chaufa grande: Arroz está dos veces. Dejalo en una sola parte.",
    );
    expect(textoProblema({ tipo: "presas", platoId: 1 }, "Medio")).toBe("Medio: las presas van en un solo insumo.");
    expect(textoProblema({ tipo: "sinInsumos", platoId: 1 }, "Hamburguesa doble")).toBe(
      "Hamburguesa doble se quedó sin insumos. Para sacarle la receta, abrí el plato y tocá «Volver a Elaborado».",
    );
    expect(textoProblema({ tipo: "muchos", platoId: 1 }, "Parrillada")).toBe("Parrillada: una receta lleva hasta 40 insumos.");
    // Un insumo dado de baja: la misma frase del editor, con el plato adelante.
    expect(textoFueraDeLosInsumos("Plátano")).toBe(
      "«Plátano» ya no está entre tus insumos listos para recetas: sacalo de la receta para guardar.",
    );
    expect(textoProblema({ tipo: "fuera", platoId: 1, insumoId: 4 }, "Cuarto", "Plátano")).toBe(
      "Cuarto: «Plátano» ya no está entre tus insumos listos para recetas: sacalo de la receta para guardar.",
    );
  });

  it("el «puro» de una fila", () => {
    expect(textoPuroDeFila("si")).toBe("Se puede pedir «puro»: sí");
    expect(textoPuroDeFila("no")).toBe("Se puede pedir «puro»: no");
    expect(textoPuroDeFila("algunos")).toBe("Se puede pedir «puro»: en algunos");
  });

  it("el botón de guardar cuenta las recetas; sin cambios, «Guardar»", () => {
    expect(textoGuardarRecetas(3)).toBe("Guardar 3 recetas");
    expect(textoGuardarRecetas(1)).toBe("Guardar 1 receta");
    expect(textoGuardarRecetas(0)).toBe("Guardar");
  });

  it("si alguno no se guardó, cuántos sí y qué revisar", () => {
    expect(textoGuardadoParcial(2, 3)).toBe("Se guardaron 2 de 3. Revisá el que quedó marcado.");
    expect(textoGuardadoParcial(1, 3)).toBe("Se guardó 1 de 3. Revisá los que quedaron marcados.");
    expect(textoGuardadoParcial(0, 3)).toBe("No se guardó ninguna. Revisá los que quedaron marcados.");
    expect(textoGuardadoParcial(0, 1)).toBe("No se pudo guardar. Revisá el que quedó marcado.");
  });

  it("el aviso al terminar: una receta o varias", () => {
    expect(textoRecetasGuardadas(["Brasa cuarto"])).toBe("Receta de Brasa cuarto guardada.");
    expect(textoRecetasGuardadas(["Brasa cuarto", "Brasa medio"])).toBe("Recetas guardadas: Brasa cuarto, Brasa medio.");
  });
});

describe("lo que queda de un insumo", () => {
  const BASE = { id: 1, nombre: "Arroz", seCuenta: false, stock: 46, unidad: "Kilogramo", porciones: 552, porcionNombre: "porción" };

  it("lo que se estima: «deberían quedar», con «unas» porciones", () => {
    expect(textoQueQueda(BASE)).toBe("Deberían quedar 46 kilos, unas 552 porciones.");
  });

  it("lo que se cuenta: «quedan»", () => {
    expect(
      textoQueQueda({ ...BASE, nombre: "Pollo", seCuenta: true, stock: 30, unidad: "Unidad", porciones: 240, porcionNombre: "presa" }),
    ).toBe("Quedan 30 unidades, 240 presas.");
  });

  it("no repite cuando la porción es la misma unidad", () => {
    expect(
      textoQueQueda({ ...BASE, seCuenta: true, stock: 12, unidad: "Unidad", porciones: 12, porcionNombre: "unidad" }),
    ).toBe("Quedan 12 unidades.");
  });

  it("en cero o negativo lo dice (la venta no se frena por un insumo)", () => {
    expect(textoQueQueda({ ...BASE, stock: 0, porciones: 0 })).toBe("No debería quedar nada.");
    expect(textoQueQueda({ ...BASE, seCuenta: true, stock: -3, unidad: "Unidad", porciones: -24 })).toBe(
      "Faltan 3 unidades: se vendió más de lo que entró.",
    );
  });
});

describe("lo que no tiene costo: lo que se compra y lo que se prepara (3-dic)", () => {
  it("parte los nombres en insumos y preparados, en su orden", () => {
    expect(faltanCostoPorTipo(["Sal", "Llajua", "Yuca"], new Set(["Llajua"]))).toEqual({
      insumos: ["Sal", "Yuca"],
      preparados: ["Llajua"],
    });
    expect(faltanCostoPorTipo([], new Set())).toEqual({ insumos: [], preparados: [] });
  });

  it("un preparado no se compra: su costo sale de su receta", () => {
    expect(textoPreparadoSinCosto(["Pollo a la brasa"])).toBe(
      "Costo incompleto: Pollo a la brasa todavía no tiene costo, porque sale de su receta: armala en Producción (y registrá la compra de lo que lleva).",
    );
    expect(textoPreparadoSinCosto(["Llajua", "Pollo a la brasa"])).toBe(
      "Costo incompleto: Llajua y Pollo a la brasa todavía no tienen costo, porque sale de sus recetas: armalas en Producción (y registrá la compra de lo que llevan).",
    );
  });
});
