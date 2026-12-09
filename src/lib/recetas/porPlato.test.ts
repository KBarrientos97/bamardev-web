import { describe, expect, it } from "vitest";
import type { RecetaPlatoPos } from "../../types";
import {
  alternarGuarnicionATodos,
  alternarGuarnicionEn,
  fueraEnTodos,
  marcarPresa,
  marcarPresaATodos,
  platoListo,
  platosDeLaLinea,
  presaDeTodos,
  repartir,
} from "./porPlato";

/**
 * Las reglas de «plato por plato» (CONTRATO-plato-por-plato §2.3, pedido de
 * Kevin, 9-dic). Es la misma tabla de casos que `PlatosDeLineaTest` de Android.
 */

const arroz = { insumoId: 7, nombre: "Arroz", puro: true };
const papa = { insumoId: 8, nombre: "Papa", puro: true };
const fideo = { insumoId: 9, nombre: "Fideo", puro: true };
const cuarto: RecetaPlatoPos = { presas: 2, partes: "POLLO_8", guarnicion: [arroz, papa, fideo], alcanza: 0 };
const economico: RecetaPlatoPos = { ...cuarto, presas: 1 };
const PIERNA = { pierna: 1, contra: 1 };
const ALA = { ala: 1, pecho: 1 };

describe("platosDeLaLinea", () => {
  it("un plato por unidad, todos con lo que ya decía la línea", () => {
    const p = platosDeLaLinea({ piezas: PIERNA, sin: [9] }, cuarto, 3, 0);
    expect(p).toHaveLength(3);
    for (const x of p) expect(x.marcas).toEqual({ fuera: [9], puro: null, piezas: PIERNA });
  });

  it("los primeros `enMesa` son de mesa; el resto, de llevar", () => {
    expect(platosDeLaLinea(undefined, cuarto, 4, 1).map((x) => x.mesa)).toEqual([true, false, false, false]);
    expect(platosDeLaLinea(undefined, cuarto, 2, 2).map((x) => x.mesa)).toEqual([true, true]);
  });

  it("unas presas que no suman las del plato se descartan; sin presa a la vista, se conservan", () => {
    expect(platosDeLaLinea({ piezas: { ala: 1 } }, cuarto, 2, 0)[0].marcas.piezas).toBeNull();
    const milanesa: RecetaPlatoPos = { presas: 0, partes: null, guarnicion: [arroz], alcanza: null };
    expect(platosDeLaLinea({ piezas: { ala: 3 } }, milanesa, 2, 0)[0].marcas.piezas).toEqual({ ala: 3 });
  });

  it("cada plato tiene sus propias marcas: tocar uno no mueve al otro", () => {
    const p = alternarGuarnicionEn(platosDeLaLinea(undefined, cuarto, 2, 0), 0, fideo);
    expect(p[0].marcas.fuera).toEqual([9]);
    expect(p[1].marcas.fuera).toEqual([]);
  });
});

describe("la presa de un plato", () => {
  it("se pone, se cambia por otra y la misma se quita", () => {
    let p = platosDeLaLinea(undefined, cuarto, 2, 0);
    p = marcarPresa(p, 1, PIERNA);
    expect(p[1].marcas.piezas).toEqual(PIERNA);
    expect(p[0].marcas.piezas).toBeNull();
    p = marcarPresa(p, 1, ALA);
    expect(p[1].marcas.piezas).toEqual(ALA);
    p = marcarPresa(p, 1, ALA);
    expect(p[1].marcas.piezas).toBeNull();
  });
});

describe("el renglón «Todos»", () => {
  it("presaDeTodos: las piezas si todos llevan exactamente esas; si no, null", () => {
    let p = platosDeLaLinea(undefined, cuarto, 3, 0);
    expect(presaDeTodos(p)).toBeNull();
    p = marcarPresaATodos(p, PIERNA);
    expect(presaDeTodos(p)).toEqual(PIERNA);
    p = marcarPresa(p, 2, ALA);
    expect(presaDeTodos(p)).toBeNull();
  });

  it("marcarPresaATodos: todos esa; si ya la llevan todos, se quita en todos", () => {
    let p = marcarPresa(platosDeLaLinea(undefined, cuarto, 3, 0), 0, ALA);
    p = marcarPresaATodos(p, PIERNA);
    expect(p.map((x) => x.marcas.piezas)).toEqual([PIERNA, PIERNA, PIERNA]);
    p = marcarPresaATodos(p, PIERNA);
    expect(p.map((x) => x.marcas.piezas)).toEqual([null, null, null]);
  });

  it("«los 6 sin fideo» de un toque, y otro toque lo vuelve a poner", () => {
    let p = platosDeLaLinea(undefined, cuarto, 6, 0);
    expect(fueraEnTodos(p, fideo)).toBe(false);
    p = alternarGuarnicionATodos(p, fideo);
    expect(fueraEnTodos(p, fideo)).toBe(true);
    p = alternarGuarnicionATodos(p, fideo);
    expect(p.every((x) => x.marcas.fuera.length === 0)).toBe(true);
  });

  it("si el fideo ya estaba afuera en algunos, el primer toque lo saca en los demás", () => {
    let p = alternarGuarnicionEn(platosDeLaLinea(undefined, cuarto, 3, 0), 0, fideo);
    p = alternarGuarnicionATodos(p, fideo);
    expect(fueraEnTodos(p, fideo)).toBe(true);
  });

  it("respeta el «puro» de cada plato: con «pura papa» el arroz ya está afuera, y devolverlo saca el «puro»", () => {
    let p = platosDeLaLinea({ puro: 8 }, cuarto, 3, 0);
    expect(fueraEnTodos(p, arroz)).toBe(true);
    p = alternarGuarnicionATodos(p, arroz);
    expect(p.every((x) => x.marcas.puro === null && !x.marcas.fuera.includes(7))).toBe(true);
  });
});

describe("platoListo", () => {
  it("sin presa, o con las presas que suman las del plato", () => {
    expect(platoListo({ fuera: [], puro: null, piezas: null }, cuarto)).toBe(true);
    expect(platoListo({ fuera: [], puro: null, piezas: PIERNA }, cuarto)).toBe(true);
    expect(platoListo({ fuera: [], puro: null, piezas: { contra: 1 } }, cuarto)).toBe(false);
    expect(platoListo({ fuera: [], puro: null, piezas: { contra: 1 } }, economico)).toBe(true);
  });

  it("un plato sin presa que marcar nunca frena", () => {
    const milanesa: RecetaPlatoPos = { presas: 0, partes: null, guarnicion: [arroz], alcanza: null };
    expect(platoListo({ fuera: [], puro: null, piezas: { ala: 3 } }, milanesa)).toBe(true);
  });
});

describe("repartir", () => {
  it("agrupa por armado en el orden en que aparece cada uno, con cuántos son de mesa", () => {
    // 4 cuartos, el primero de mesa: 2 pierna, 1 sin arroz, 1 sin papa… y el último igual al primero.
    let p = platosDeLaLinea(undefined, cuarto, 4, 1);
    p = marcarPresa(p, 0, PIERNA);
    p = alternarGuarnicionEn(p, 1, arroz);
    p = alternarGuarnicionEn(p, 2, papa);
    p = marcarPresa(p, 3, PIERNA);
    const g = repartir(p, cuarto);
    expect(g).toEqual([
      { armado: { piezas: PIERNA }, cantidad: 2, enMesa: 1 },
      { armado: { sin: [7] }, cantidad: 1, enMesa: 0 },
      { armado: { sin: [8] }, cantidad: 1, enMesa: 0 },
    ]);
  });

  it("todos iguales y sin marcar: un solo grupo sin armado", () => {
    expect(repartir(platosDeLaLinea(undefined, cuarto, 3, 3), cuarto)).toEqual([{ armado: undefined, cantidad: 3, enMesa: 3 }]);
  });

  it("«pura papa» y «sin arroz ni fideo» son el mismo armado de verdad: un solo grupo", () => {
    let p = platosDeLaLinea({ puro: 8 }, cuarto, 2, 0);
    const g = repartir(p, cuarto);
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ armado: { puro: 8 }, cantidad: 2 });
    p = alternarGuarnicionEn(p, 0, papa);
    expect(repartir(p, cuarto)).toHaveLength(2);
  });
});
