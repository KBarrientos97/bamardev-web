import { describe, expect, it } from "vitest";
import {
  alcanzaPlato,
  anchoDelCosto,
  baseDeRenglon,
  basePorPorcion,
  costoCantidad,
  costoDePreparado,
  costoDeRenglon,
  costoParaLlevar,
  costoPlato,
  costoPorcion,
  costoRenglon,
  estaConfigurado,
  limpio,
  loQueDeja,
  margenDe,
  ordenarPorLoQueDeja,
  porcionesEnStock,
  promedioQueQueda,
  rangoCosto,
  renglonSinCosto,
  round2,
  round3,
  round6,
  sinCosto,
  vaPorCantidad,
  type RenglonCosto,
  soloEmpaques,
} from "./calculo";

/**
 * Las cuentas de la receta del plato (CONTRATO-recetas-plato §1.2 y §2.3). El
 * backend hace las mismas: si una cambia acá, cambia allá, o el costo que se ve
 * al armar la receta no es el que queda guardado en la ficha.
 */

describe("round2: medio hacia arriba, sobre el decimal que se lee", () => {
  it("el ejemplo del contrato: dos presas de Bs 4,6125 son Bs 9,23", () => {
    expect(round2(4.6125 * 2)).toBe(9.23);
  });

  it("los medios que el punto flotante esconde: 1,005 es 1,00499999…", () => {
    expect(round2(1.005)).toBe(1.01);
    expect(round2(1.255)).toBe(1.26);
    // Multiplicando por 100 se perdía el medio centavo.
    expect(Math.round(1.005 * 100) / 100).toBe(1);
    expect(Math.round(1.255 * 100) / 100).toBe(1.25);
    expect(round2(2.675)).toBe(2.68);
    expect(round2(0.125)).toBe(0.13);
    expect(round2(6.3 / 12)).toBe(0.53);
  });

  it("lo que ya está en centavos queda igual, y una suma con ruido se limpia", () => {
    expect(round2(14.81)).toBe(14.81);
    expect(round2(0.62 + 9.23 + 0.53 + 0.8 + 1.25)).toBe(12.43);
    expect(round2(10)).toBe(10);
  });

  it("nunca devuelve -0 ni NaN", () => {
    expect(Object.is(round2(-0.001), 0)).toBe(true);
    expect(round2(Number.NaN)).toBe(0);
    expect(round2(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

// ── El costo unitario con seis decimales (CONTRATO-costo-6-decimales, 3-dic) ──
// Los números de la tabla del §3: los mismos en el backend y en la app.

describe("round6: un costo unitario a seis decimales, medio hacia arriba", () => {
  it("los cuatro del contrato", () => {
    expect(round6(290 / 46)).toBe(6.304348);
    expect(round6(40 / 3)).toBe(13.333333);
    expect(round6(0.035)).toBe(0.035);
    expect(round6(1 / 30)).toBe(0.033333);
    // Los otros de la tabla.
    expect(round6(580 / 92)).toBe(6.304348);
    expect(round6(80 / 6)).toBe(13.333333);
    expect(round6(250 / 360)).toBe(0.694444);
    expect(round6(10 / 300)).toBe(0.033333);
  });

  it("redondea el número que se lee, no el binario (hermana de round2)", () => {
    // 4,0000005 en binario es 4,00000049999…: `Math.round(n * 1e6) / 1e6` da 4.
    expect(Math.round(4.0000005 * 1e6) / 1e6).toBe(4);
    expect(round6(4.0000005)).toBe(4.000001);
    expect(round6(0.5000005)).toBe(0.500001);
    expect(round6(0.1234565)).toBe(0.123457);
    expect(round6(-4.0000005)).toBe(-4.000001);
  });

  it("deja como están los de dos decimales, los enteros y el cero; nunca -0 ni NaN", () => {
    expect(round6(6.3)).toBe(6.3);
    expect(round6(36.9)).toBe(36.9);
    expect(round6(28)).toBe(28);
    expect(round6(0)).toBe(0);
    expect(round6(0.0000004)).toBe(0);
    expect(Object.is(round6(-0.0000004), 0)).toBe(true);
    expect(round6(Number.NaN)).toBe(0);
  });

  it("la plata sale del costo completo y se redondea al final: el bulto es lo que se pagó", () => {
    // round2(costo × contenido): el quintal de Bs 290 ya no vuelve como 289,80.
    expect(round2(round6(290 / 46) * 46)).toBe(290);
    expect(round2(round6(580 / 92) * 92)).toBe(580);
    expect(round2(round6(80 / 6) * 6)).toBe(80);
    expect(round2(round6(35 / 1000) * 1000)).toBe(35);
    // 360 × 0,694444 = 249,99984.
    expect(round2(round6(250 / 360) * 360)).toBe(250);
    // A centavos no cerraba: 6,30 × 46 = 289,80 y 0,04 × 1000 = 40.
    expect(round2(round2(290 / 46) * 46)).toBe(289.8);
    expect(round2(round2(35 / 1000) * 1000)).toBe(40);
  });

  it("una porción de arroz (1 kg, 12 porciones) a 6,304348 el kilo: el renglón de 1 porción es Bs 0,53", () => {
    const porcion = costoPorcion({ rindeCantidad: 1, rindePorciones: 12, porcionNombre: "porción", costo: round6(290 / 46) });
    expect(porcion).toBeCloseTo(0.525362, 6);
    expect(costoRenglon(porcion, 1)).toBe(0.53);
  });
});

describe("el rinde de un insumo", () => {
  const ARROZ = { rindeCantidad: 1, rindePorciones: 12, porcionNombre: "porción" };

  it("configurado: con cuánto, sirvo cuántas y cómo se llama lo que sirve", () => {
    expect(estaConfigurado(ARROZ)).toBe(true);
    expect(estaConfigurado({ ...ARROZ, rindeCantidad: 0 })).toBe(false);
    expect(estaConfigurado({ ...ARROZ, rindePorciones: null })).toBe(false);
    expect(estaConfigurado({ ...ARROZ, porcionNombre: "  " })).toBe(false);
    expect(estaConfigurado({})).toBe(false);
  });

  it("cuánto de la unidad base gasta una porción", () => {
    expect(basePorPorcion(ARROZ)).toBeCloseTo(1 / 12, 12);
    expect(basePorPorcion({ ...ARROZ, porcionNombre: null })).toBeNull();
  });

  it("para cuántas porciones alcanza el stock: un quintal de arroz, 552", () => {
    expect(porcionesEnStock(46, ARROZ)).toBe(552);
    expect(porcionesEnStock(46, {})).toBeNull();
  });

  it("lo que cuesta una porción, sin redondear: costo × con cuánto ÷ sirvo cuántas", () => {
    const POLLO = { costo: 36.9, rindeCantidad: 1, rindePorciones: 8, porcionNombre: "presa" };
    expect(costoPorcion(POLLO)).toBe(4.6125);
    expect(costoPorcion({ costo: 15.5, rindeCantidad: 20, rindePorciones: 500, porcionNombre: "porción" })).toBeCloseTo(0.62, 12);
  });

  it("sin costo o sin rinde no hay costo por porción (no es cero: es que falta)", () => {
    expect(costoPorcion({ ...ARROZ, costo: 0 })).toBeNull();
    expect(costoPorcion({ ...ARROZ, costo: null })).toBeNull();
    expect(costoPorcion({ costo: 6.3 })).toBeNull();
  });
});

describe("el costo del plato", () => {
  // Una porción de cada insumo, a lo que sale de sus compras.
  const POLLO = 36.9 / 8; // 4,6125 la presa
  const ACEITE = (15.5 * 20) / 500; // 0,62
  const ARROZ = 6.3 / 12; // 0,525
  const PAPA = 4 / 5; // 0,80
  const PLATANO = 2.5 / 2; // 1,25

  const RECETA: RenglonCosto[] = [
    { grupo: "FIJO", porciones: 1, costoPorcion: ACEITE },
    { grupo: "GUARNICION", porciones: 1, puro: true, costoPorcion: ARROZ },
    { grupo: "GUARNICION", porciones: 1, puro: true, costoPorcion: PAPA },
    { grupo: "GUARNICION", porciones: 1, puro: false, costoPorcion: PLATANO },
    { grupo: "PRESA", porciones: 2, costoPorcion: POLLO },
  ];

  it("cada renglón se redondea solo; sin costo, null", () => {
    expect(costoRenglon(POLLO, 2)).toBe(9.23);
    expect(costoRenglon(ARROZ, 1)).toBe(0.53);
    expect(costoRenglon(null, 3)).toBeNull();
  });

  it("es la suma de los renglones YA redondeados, para que cuadre con lo que se ve", () => {
    // 0,62 + 0,53 + 0,80 + 1,25 + 9,23
    expect(costoPlato(RECETA)).toBe(12.43);
    // Dos renglones de 0,525: se ven 0,53 y 0,53, y el plato dice 1,06 (no 1,05).
    expect(costoPlato([
      { porciones: 1, costoPorcion: ARROZ },
      { porciones: 1, costoPorcion: ARROZ },
    ])).toBe(1.06);
  });

  it("lo que no tiene costo suma cero y se lista aparte", () => {
    const conYuca = [...RECETA, { grupo: "GUARNICION" as const, porciones: 1, puro: true, costoPorcion: null }];
    expect(costoPlato(conYuca)).toBe(12.43);
    expect(sinCosto([
      { nombre: "Yuca", costoPorcion: null },
      { nombre: "Arroz", costoPorcion: ARROZ },
      { nombre: "Yuca", costoPorcion: null },
    ])).toEqual(["Yuca"]);
  });

  it("el rango: quitando una guarnición o pidiendo una «puro» (doble)", () => {
    // Lo fijo y las presas: 0,62 + 9,23 = 9,85. La guarnición puede salir:
    // completa 2,58 · sin arroz 2,05 · sin papa 1,78 · sin plátano 1,33 ·
    // puro arroz (doble 1,05 + plátano 1,25) 2,30 · pura papa (1,60 + 1,25) 2,85.
    expect(rangoCosto(RECETA, true)).toEqual({ minimo: 11.18, maximo: 12.7 });
  });

  it("«puro» con la misma porción: la elegida va una vez", () => {
    // puro arroz 0,53 + 1,25 = 1,78 · pura papa 0,80 + 1,25 = 2,05: el más caro es la completa.
    expect(rangoCosto(RECETA, false)).toEqual({ minimo: 11.18, maximo: 12.43 });
  });

  it("la porción doble se redondea como un renglón de dos porciones", () => {
    // round2(0,525 × 2) = 1,05, no 2 × 0,53 = 1,06.
    const soloArroz: RenglonCosto[] = [{ grupo: "GUARNICION", porciones: 1, puro: true, costoPorcion: ARROZ }];
    expect(rangoCosto(soloArroz, true)).toEqual({ minimo: 0, maximo: 1.05 });
  });

  it("sin guarnición, mínimo y máximo son el costo del plato", () => {
    const sinGuarnicion = RECETA.filter((r) => r.grupo !== "GUARNICION");
    expect(rangoCosto(sinGuarnicion, true)).toEqual({ minimo: 9.85, maximo: 9.85 });
    expect(rangoCosto([], true)).toEqual({ minimo: 0, maximo: 0 });
  });
});

describe("para cuántos platos alcanza", () => {
  it("el mínimo entre lo que se cuenta, y quién limita", () => {
    expect(alcanzaPlato([
      { nombre: "Pollo para broaster", porciones: 2, seCuenta: true, porcionesEnStock: 240 },
      { nombre: "Bandeja", porciones: 1, seCuenta: true, porcionesEnStock: 50 },
      // Lo que se estima no frena la cuenta.
      { nombre: "Arroz", porciones: 1, seCuenta: false, porcionesEnStock: 3 },
    ])).toEqual({ alcanza: 50, limite: "Bandeja" });
  });

  it("sin nada que se cuente, no hay tope", () => {
    expect(alcanzaPlato([{ nombre: "Arroz", porciones: 1, seCuenta: false, porcionesEnStock: 552 }])).toEqual({
      alcanza: null,
      limite: null,
    });
  });

  it("puede dar cero o menos: el stock del insumo queda negativo y la venta sigue", () => {
    expect(alcanzaPlato([{ nombre: "Pollo", porciones: 2, seCuenta: true, porcionesEnStock: -24 }])).toEqual({
      alcanza: -12,
      limite: "Pollo",
    });
    expect(alcanzaPlato([{ nombre: "Pollo", porciones: 2, seCuenta: true, porcionesEnStock: 1 }]).alcanza).toBe(0);
  });
});

// ── Renglones por cantidad (CONTRATO-produccion-mermas §2.1, 29-nov) ─────────

describe("un renglón por cantidad", () => {
  // Lo que cuesta la unidad base de cada insumo (el costo de su ficha).
  const ARROZ_KG = 6.3;
  const ACEITE_L = 15.5;
  const ARROZ = { rindeCantidad: 1, rindePorciones: 12, porcionNombre: "porción" };

  it("va por cantidad si trae la cantidad y no las porciones", () => {
    expect(vaPorCantidad({ porciones: null, cantidad: 0.15 })).toBe(true);
    expect(vaPorCantidad({ porciones: 1, cantidad: null })).toBe(false);
    // Un backend de antes no manda `cantidad`.
    expect(vaPorCantidad({ porciones: 1 })).toBe(false);
    expect(vaPorCantidad({})).toBe(false);
  });

  it("lo que gasta de la unidad base: la cantidad, o porciones × lo que gasta una porción", () => {
    expect(baseDeRenglon({ porciones: null, cantidad: 0.15 }, {})).toBe(0.15);
    expect(baseDeRenglon({ porciones: 3, cantidad: null }, ARROZ)).toBeCloseTo(0.25, 12);
    expect(baseDeRenglon({ porciones: 3 }, {})).toBeNull();
  });

  it("cuesta round2(costo de la unidad base × cantidad); sin costo, null (no es cero: falta)", () => {
    // 6,30 × 0,25 = 1,575: el medio centavo que esconde el binario sube.
    expect(costoCantidad(ARROZ_KG, 0.25)).toBe(1.58);
    expect(costoCantidad(ACEITE_L, 0.04)).toBe(0.62);
    expect(costoCantidad(80, 0.005)).toBe(0.4);
    expect(costoCantidad(null, 0.25)).toBeNull();
    expect(costoCantidad(0, 0.25)).toBeNull();
    expect(costoCantidad(undefined, 0.25)).toBeNull();
  });

  it("el costo de cualquier renglón, y el «puro» doble duplica la cantidad (se redondea una vez)", () => {
    const arroz = { porciones: null, cantidad: 0.083, costoPorcion: 0.525, costoBase: ARROZ_KG };
    // 6,30 × 0,083 = 0,5229 → 0,52; doble: 6,30 × 0,166 = 1,0458 → 1,05 (no 2 × 0,52 = 1,04).
    expect(costoDeRenglon(arroz)).toBe(0.52);
    expect(costoDeRenglon(arroz, 2)).toBe(1.05);
    // Por porciones, lo de siempre: el costo de la porción, aunque llegue el de la base.
    expect(costoDeRenglon({ porciones: 1, cantidad: null, costoPorcion: 0.525, costoBase: ARROZ_KG })).toBe(0.53);
    expect(costoDeRenglon({ porciones: 1, costoPorcion: 0.525 }, 2)).toBe(1.05);
    expect(costoDeRenglon({ porciones: null, cantidad: 0.25, costoPorcion: null, costoBase: null })).toBeNull();
  });

  it("el plato suma los renglones YA redondeados, mezclando porciones y cantidades", () => {
    // Aceite 1 porción (0,62) + arroz 250 g (1,58) + sal 5 g sin compras (0).
    expect(
      costoPlato([
        { porciones: 1, costoPorcion: 0.62 },
        { porciones: null, cantidad: 0.25, costoPorcion: null, costoBase: ARROZ_KG },
        { porciones: null, cantidad: 0.005, costoPorcion: null, costoBase: null },
      ]),
    ).toBe(2.2);
  });

  it("el rango, con una guarnición por cantidad que se puede pedir «puro»", () => {
    const receta: RenglonCosto[] = [
      { grupo: "FIJO", porciones: 1, costoPorcion: 0.62 },
      { grupo: "GUARNICION", porciones: null, cantidad: 0.25, puro: true, costoPorcion: null, costoBase: ARROZ_KG },
      { grupo: "GUARNICION", porciones: 1, puro: true, costoPorcion: 0.8 },
    ];
    // La guarnición: completa 2,38 · sin arroz 0,80 · sin papa 1,58 · puro arroz (doble: 6,30 × 0,5) 3,15 · pura papa 1,60.
    expect(rangoCosto(receta, true)).toEqual({ minimo: 1.42, maximo: 3.77 });
    expect(rangoCosto(receta, false)).toEqual({ minimo: 1.42, maximo: 3 });
  });

  it("sin costo: por cantidad, el que no tiene el de su unidad base (aunque no tenga costo por porción)", () => {
    expect(renglonSinCosto({ porciones: null, cantidad: 0.25, costoPorcion: null, costoBase: ARROZ_KG })).toBe(false);
    expect(renglonSinCosto({ porciones: null, cantidad: 0.005, costoPorcion: null, costoBase: null })).toBe(true);
    expect(renglonSinCosto({ porciones: 1, costoPorcion: null, costoBase: ARROZ_KG })).toBe(true);
    expect(
      sinCosto([
        { nombre: "Sal", porciones: null, cantidad: 0.005, costoPorcion: null, costoBase: null },
        { nombre: "Arroz", porciones: null, cantidad: 0.25, costoPorcion: null, costoBase: ARROZ_KG },
        { nombre: "Yuca", costoPorcion: null },
      ]),
    ).toEqual(["Sal", "Yuca"]);
  });

  it("alcanza para floor(limpio(stock ÷ cantidad)) platos, junto con los que van por porciones", () => {
    // 0,7 kg ÷ 0,1 kg es 6,999999999999999 en binario: sin limpiar daría 6.
    expect(0.7 / 0.1).toBeLessThan(7);
    expect(
      alcanzaPlato([{ nombre: "Carne", porciones: null, cantidad: 0.1, stock: 0.7, seCuenta: true, porcionesEnStock: null }]),
    ).toEqual({ alcanza: 7, limite: "Carne" });
    expect(
      alcanzaPlato([
        { nombre: "Carne", porciones: null, cantidad: 0.15, stock: 4.5, seCuenta: true, porcionesEnStock: null },
        { nombre: "Pan", porciones: 1, seCuenta: true, porcionesEnStock: 20 },
        // Lo que se estima no frena la cuenta.
        { nombre: "Sal", porciones: null, cantidad: 0.005, stock: 0.01, seCuenta: false, porcionesEnStock: null },
      ]),
    ).toEqual({ alcanza: 20, limite: "Pan" });
    // Puede dar menos de cero: el stock queda negativo y la venta sigue.
    expect(
      alcanzaPlato([{ nombre: "Carne", porciones: null, cantidad: 0.25, stock: -1, seCuenta: true, porcionesEnStock: null }]),
    ).toEqual({ alcanza: -4, limite: "Carne" });
    // Sin el stock no hay cuenta.
    expect(
      alcanzaPlato([{ nombre: "Carne", porciones: null, cantidad: 0.25, seCuenta: true, porcionesEnStock: null }]),
    ).toEqual({ alcanza: null, limite: null });
  });

  it("limpio: seis decimales se llevan el ruido del binario", () => {
    expect(limpio(0.7 / 0.1)).toBe(7);
    expect(limpio(0.3 / 0.1)).toBe(3);
    expect(limpio(0.1234567)).toBe(0.123457);
    expect(Number.isNaN(limpio(Number.NaN))).toBe(true);
  });
});

// ── Preparados (CONTRATO-produccion-mermas §3.2, 29-nov) ─────────────────────

describe("round3: lo que se descuenta del stock, como el backend", () => {
  it("medio hacia arriba sobre el decimal que se lee: 0,1665 es 0,167", () => {
    expect(round3(0.1665)).toBe(0.167);
    expect(round3(3.3333333)).toBe(3.333);
    expect(round3(0.6)).toBe(0.6);
    expect(round3(10 / 3)).toBe(3.333);
  });

  it("nunca -0 ni NaN", () => {
    expect(Object.is(round3(-0.0001), 0)).toBe(true);
    expect(round3(-1.0005)).toBe(-1.001);
    expect(round3(Number.NaN)).toBe(0);
  });
});

describe("el costo de un preparado", () => {
  it("su receta entera ÷ lo que sale, a seis decimales: 792 ÷ 30 = 26,40", () => {
    // 30 pollos a Bs 26 y 600 g de sal a Bs 20 el kilo: 780 + 12.
    const receta = [
      { porciones: null, cantidad: 30, costoPorcion: null, costoBase: 26 },
      { porciones: null, cantidad: 0.6, costoPorcion: null, costoBase: 20 },
    ];
    expect(costoDePreparado(receta, 30)).toBe(26.4);
    // Es un costo unitario (3-dic): 792 ÷ 7 = 113,142857…, ya no 113,14.
    expect(costoDePreparado(receta, 7)).toBe(113.142857);
  });

  it("una receta de Bs 10,00 de la que salen 300: 0,033333 cada una, y un plato con 6 cuesta Bs 0,20", () => {
    const receta = [{ porciones: null, cantidad: 1, costoPorcion: null, costoBase: 10 }];
    const cada = costoDePreparado(receta, 300);
    expect(cada).toBe(0.033333);
    // 6 × 0,033333 = 0,199998 → Bs 0,20 (a centavos era 0,03 y el plato, Bs 0,18).
    expect(costoCantidad(cada, 6)).toBe(0.2);
    expect(costoPlato([{ porciones: null, cantidad: 6, costoPorcion: null, costoBase: cada }])).toBe(0.2);
  });

  it("sin lo que sale (todavía no tiene receta) no hay costo", () => {
    expect(costoDePreparado([], null)).toBeNull();
    expect(costoDePreparado([{ porciones: 1, costoPorcion: 2 }], 0)).toBeNull();
  });
});

describe("lo que deja cada plato", () => {
  it("el ejemplo del contrato: costo Bs 14,81 y precio Bs 28 → Bs 53 son costo y Bs 47 quedan", () => {
    expect(loQueDeja(28, 14.81)).toEqual({ ganancia: 13.19, costoDe100: 53, quedaDe100: 47 });
    expect(margenDe(28, 14.81)).toBeCloseTo(0.471, 3);
    expect(anchoDelCosto(28, 14.81)).toBeCloseTo(52.89, 2);
  });

  it("si cuesta más de lo que se cobra, la ganancia es negativa y la barra no pasa de 100", () => {
    expect(loQueDeja(20, 25).ganancia).toBe(-5);
    expect(anchoDelCosto(20, 25)).toBe(100);
  });

  it("sin precio no hay porcentaje", () => {
    expect(loQueDeja(null, 10)).toEqual({ ganancia: null, costoDe100: null, quedaDe100: null });
    expect(loQueDeja(0, 10)).toEqual({ ganancia: -10, costoDe100: null, quedaDe100: null });
    expect(margenDe(null, 10)).toBeNull();
    expect(margenDe(28, null)).toBeNull();
    expect(anchoDelCosto(0, 10)).toBeNull();
  });

  const A = { nombre: "Broaster cuarto", precio: 28, costo: 14.81 }; // deja 47 %
  const B = { nombre: "Alitas", precio: 30, costo: 20 }; // deja 33 %
  const C = { nombre: "Sin precio", precio: null, costo: 5 };
  const D = { nombre: "Porción de papa", precio: 10, costo: 4 }; // deja 60 %

  it("se ordena del que menos deja al que más, por la parte del precio que queda", () => {
    expect(ordenarPorLoQueDeja([A, B, C, D]).map((p) => p.nombre)).toEqual([
      "Alitas",
      "Broaster cuarto",
      "Porción de papa",
      "Sin precio",
    ]);
  });

  it("el promedio de lo que queda de cada Bs 100 (sin contar los que no tienen precio)", () => {
    // (47,1 + 33,3 + 60) ÷ 3 = 46,8
    expect(promedioQueQueda([A, B, C, D])).toBe(47);
    expect(promedioQueQueda([C])).toBeNull();
    expect(promedioQueQueda([])).toBeNull();
  });
});

// ── «Sólo para llevar» (CONTRATO-para-llevar §2, 4-dic) ───────────────────────

describe("los empaques de «Sólo para llevar»", () => {
  // Los mismos números del contrato (los comparten backend, web y Android).
  const CON_LLEVAR: RenglonCosto[] = [
    { grupo: "FIJO", porciones: 1, costoPorcion: 0.5 },
    { grupo: "GUARNICION", porciones: 1, puro: false, costoPorcion: 0.54 },
    { grupo: "PRESA", porciones: 2, costoPorcion: 4.5 },
    { grupo: "LLEVAR", porciones: 1, costoPorcion: 0.45 },
    { grupo: "LLEVAR", porciones: 1, costoPorcion: 0.12 },
    // Por cantidad: 2 sachets a Bs 0,22 cada uno.
    { grupo: "LLEVAR", porciones: null, cantidad: 2, costoPorcion: null, costoBase: 0.22 },
  ];

  it("el costo del plato es el de mesa (sin los LLEVAR) y el de llevar va aparte", () => {
    expect(costoPlato(CON_LLEVAR)).toBe(10.04);
    expect(costoParaLlevar(CON_LLEVAR)).toBe(1.01);
  });

  it("sin renglones LLEVAR no hay costo para llevar, y el del plato es el de siempre", () => {
    const sin = CON_LLEVAR.filter((r) => r.grupo !== "LLEVAR");
    expect(costoParaLlevar(sin)).toBeNull();
    expect(costoParaLlevar([])).toBeNull();
    expect(costoPlato(sin)).toBe(10.04);
  });

  it("un empaque sin costo cuenta 0 (y sigue figurando como «sin costo»)", () => {
    const bolsaSinCosto: RenglonCosto[] = [
      { grupo: "LLEVAR", porciones: 1, costoPorcion: 0.45 },
      { grupo: "LLEVAR", porciones: 1, costoPorcion: null },
    ];
    expect(costoParaLlevar(bolsaSinCosto)).toBe(0.45);
    expect(costoParaLlevar([{ grupo: "LLEVAR", porciones: 1, costoPorcion: null }])).toBe(0);
    expect(sinCosto([{ nombre: "Bolsa", porciones: 1, costoPorcion: null }])).toEqual(["Bolsa"]);
  });

  it("el rango es el del plato en mesa: los LLEVAR no entran", () => {
    expect(rangoCosto(CON_LLEVAR, true)).toEqual(rangoCosto(CON_LLEVAR.filter((r) => r.grupo !== "LLEVAR"), true));
  });

  it("un LLEVAR contado con stock 0 no baja «alcanza»", () => {
    expect(
      alcanzaPlato([
        { nombre: "Pollo", porciones: 2, seCuenta: true, porcionesEnStock: 240 },
        { nombre: "Bandeja", grupo: "LLEVAR", porciones: 1, seCuenta: true, porcionesEnStock: 0 },
        { nombre: "Bolsa", grupo: "LLEVAR", porciones: null, cantidad: 1, stock: -5, seCuenta: true, porcionesEnStock: null },
      ]),
    ).toEqual({ alcanza: 120, limite: "Pollo" });
    // Sólo con empaques: nada que limite.
    expect(
      alcanzaPlato([{ nombre: "Bandeja", grupo: "LLEVAR", porciones: 1, seCuenta: true, porcionesEnStock: 0 }]),
    ).toEqual({ alcanza: null, limite: null });
  });
});

describe("soloEmpaques", () => {
  it("sólo cuando todo lo que lleva es para llevar", () => {
    expect(soloEmpaques([])).toBe(false);
    expect(soloEmpaques([{ grupo: "LLEVAR" }])).toBe(true);
    expect(soloEmpaques([{ grupo: "LLEVAR" }, { grupo: "FIJO" }])).toBe(false);
  });
});
