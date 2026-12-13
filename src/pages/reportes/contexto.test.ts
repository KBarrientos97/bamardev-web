import { describe, expect, it } from "vitest";
import type { HojaNueva } from "../../lib/planilla";
import { hoja, hojasConSucursal, prepararHojas } from "./contexto";

// Kevin, 13-dic: "al descargar el excel no se ve bien". Estos tests cuidan lo
// que arma el archivo antes de escribirlo: la portada y las filas destacadas.

// 13/12/2026 12:05, hora de la PC.
const AHORA = new Date(2026, 11, 13, 12, 5);
const sucursal = { nombre: "Centro", rotulo: "Sucursal" };
const hojaChica = (nombre = "Ventas"): HojaNueva => ({ nombre, filas: [["a", "b"], [1, 2]] });

describe("hoja()", () => {
  const filas = [
    { n: "Pan", total: false },
    { n: "Total pan", total: true },
    { n: "Té", total: false },
    { n: "Total", total: true },
  ];
  const columnas: [string, (f: (typeof filas)[number]) => string][] = [["Nombre", (f) => f.n]];

  it("destacar marca el índice de la fila + 1, porque filas[0] es el encabezado", () => {
    const h = hoja("H", columnas, filas, { destacar: (f) => f.total });
    expect(h.destacadas).toEqual([2, 4]);
    expect(h.filas[2]).toEqual(["Total pan"]);
  });

  it("recibe el índice de dato (desde 0), no el de la hoja", () => {
    const vistos: number[] = [];
    hoja("H", columnas, filas, { destacar: (_, i) => (vistos.push(i), false) });
    expect(vistos).toEqual([0, 1, 2, 3]);
  });

  it("sin opciones devuelve lo de siempre, sin campos nuevos", () => {
    const h = hoja("H", columnas, filas);
    expect(h.destacadas).toBeUndefined();
    expect(h.formatos).toBeUndefined();
    expect(Object.keys(h).sort()).toEqual(["anchos", "filas", "nombre"]);
  });

  it("los formatos pasan tal cual", () => {
    expect(hoja("H", columnas, filas, { formatos: ["bs"] }).formatos).toEqual(["bs"]);
  });
});

describe("prepararHojas()", () => {
  it("sin encabezado queda como antes: la fila de sucursal arriba y nada de portada", () => {
    const [h] = prepararHojas([hojaChica()], sucursal, undefined, AHORA);
    expect(h.portada).toBeUndefined();
    expect(h.filas[0]).toEqual(["Sucursal: Centro"]);
    expect(h.encabezadoEn).toBe(1);
  });

  it("sin encabezado ni sucursal devuelve las hojas tal cual", () => {
    const hojas = [hojaChica()];
    expect(prepararHojas(hojas, null, undefined, AHORA)).toBe(hojas);
  });

  it("la portada lleva negocio, período y sucursal en una línea, y la fecha de generado en otra", () => {
    const [h] = prepararHojas([hojaChica()], sucursal, { titulo: "Ventas", periodo: "1 al 13 dic", negocio: "Mi Negocio" }, AHORA);
    expect(h.portada).toEqual({
      titulo: "Ventas",
      lineas: ["Mi Negocio · Período: 1 al 13 dic · Sucursal: Centro", "Generado el 13/12/2026 a las 12:05"],
    });
  });

  it("no repite la sucursal como fila de la hoja: ya va en la portada", () => {
    const [h] = prepararHojas([hojaChica()], sucursal, { titulo: "Ventas", periodo: null, negocio: null }, AHORA);
    expect(h.filas).toEqual(hojaChica().filas);
    expect(h.encabezadoEn).toBeUndefined();
  });

  it("sin negocio, período ni sucursal no hay línea de contexto, sólo la de generado", () => {
    const [h] = prepararHojas([hojaChica()], null, { titulo: "Ventas", periodo: null, negocio: null }, AHORA);
    expect(h.portada?.lineas).toEqual(["Generado el 13/12/2026 a las 12:05"]);
  });

  it("con varias hojas cada una dice cuál es, salvo la que se llama igual que el reporte", () => {
    const hojas = prepararHojas(
      [hojaChica("Resumen"), hojaChica("Detalle"), hojaChica("Ventas")],
      null,
      { titulo: "Ventas", periodo: null, negocio: null },
      AHORA,
    );
    expect(hojas.map((h) => h.portada?.titulo)).toEqual(["Ventas · Resumen", "Ventas · Detalle", "Ventas"]);
  });

  it("con una sola hoja el título es el del reporte aunque la hoja se llame distinto", () => {
    const [h] = prepararHojas([hojaChica("Hoja1")], null, { titulo: "Ventas", periodo: null, negocio: null }, AHORA);
    expect(h.portada?.titulo).toBe("Ventas");
  });

  it("la hora lleva los ceros: 09:05 y no 9:5", () => {
    const [h] = prepararHojas([hojaChica()], null, { titulo: "V", periodo: null, negocio: null }, new Date(2026, 0, 3, 9, 5));
    expect(h.portada?.lineas.at(-1)).toBe("Generado el 03/01/2026 a las 09:05");
  });
});

describe("hojasConSucursal() sin encabezado", () => {
  it("baja una fila el encabezado y también las filas destacadas", () => {
    // La fila de sucursal desplaza todo: sin esto el total destacado quedaba un renglón arriba.
    const h: HojaNueva = { nombre: "H", filas: [["a", "b"], ["x", 1], [null, "TOTAL"]], destacadas: [2] };
    const [con] = hojasConSucursal([h], sucursal);
    expect(con.encabezadoEn).toBe(1);
    expect(con.destacadas).toEqual([3]);
    expect(con.filas[3]).toEqual([null, "TOTAL"]);
  });

  it("sin destacadas no inventa la propiedad", () => {
    const [con] = hojasConSucursal([hojaChica()], sucursal);
    expect(con.destacadas).toBeUndefined();
  });
});
