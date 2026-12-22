import { describe, expect, it } from "vitest";
import type { PantallaMenu } from "../../types/menuDigital";
import { armarAnimacion } from "./animado";
import { coloresMenu } from "./colores";
import { achicarHastaQueEntre, columnasFotos, grillaGigante, letraDe, llenarColumnasXl, paginar, type PlatoTv } from "./paginar";

const plato = (id: number, categoriaId = 1): PlatoTv => ({
  id,
  nombre: `Plato ${String(id).padStart(2, "0")}`,
  precio: 18,
  categoriaId,
  icono: null,
  foto: null,
  descripcion: null,
  etiqueta: null,
  destacado: false,
  agotado: false,
});
const platos = (n: number) => Array.from({ length: n }, (_, i) => plato(i + 1));
const CATEGORIAS = [{ id: 1, nombre: "Platos" }];
const TV: PantallaMenu = {
  numero: 1,
  nombre: "TV 1",
  diseno: "fotos",
  tema: "rojo",
  colores: { fondo: "#000000", acento: "#FFFFFF", texto: "#FFFFFF" },
  titulo: "",
  subtitulo: "",
  cinta: "",
  categorias: [],
  ocultos: [],
  columnas: 4,
  tamano: "l",
  rotarSeg: 8,
  logo: true,
  fotos: true,
  descripciones: true,
  etiquetas: true,
  agotadosTachados: true,
};
const GIGANTE: PantallaMenu = { ...TV, letraGigante: true };

describe("la letra gigante de las TVs", () => {
  it("sólo vale sobre A+; una TV de antes sigue con la suya", () => {
    expect(letraDe(TV)).toBe("l");
    expect(letraDe(GIGANTE)).toBe("xl");
    expect(letraDe({ ...GIGANTE, tamano: "m" })).toBe("m");
    expect(columnasFotos(TV)).toBe(4);
    expect(columnasFotos(GIGANTE)).toBe(3);
  });

  it("entran menos tarjetas por página y no se pierde ningún plato", () => {
    const paginas = paginar(GIGANTE, platos(14), CATEGORIAS).map((p) => (p.diseno === "fotos" ? p.platos.length : 0));
    expect(paginas).toEqual([6, 6, 2]);
    expect(paginar(TV, platos(14), CATEGORIAS)).toHaveLength(2);
  });

  it("con pocos platos las tarjetas llenan la página", () => {
    expect(grillaGigante(6, 3, 2)).toEqual({ columnas: 3, filas: 2 });
    expect(grillaGigante(4, 3, 2)).toEqual({ columnas: 2, filas: 2 });
    expect(grillaGigante(3, 3, 2)).toEqual({ columnas: 3, filas: 1 });
    expect(grillaGigante(1, 3, 2)).toEqual({ columnas: 1, filas: 1 });
  });

  it("reparte las listas parejo: 8 platos son 4 y 4, no 7 y 1", () => {
    const largos = llenarColumnasXl(platos(8), CATEGORIAS, false).map((c) => c.flatMap((b) => b.platos).length);
    expect(largos).toEqual([4, 4]);
    expect(llenarColumnasXl(platos(7), CATEGORIAS, false)).toHaveLength(1);
  });

  it("el Carrusel sigue mostrando cada plato una vez", () => {
    const { escenas } = armarAnimacion({ ...GIGANTE, animado: "carrusel", intro: false }, platos(14), CATEGORIAS);
    expect(escenas.map((e) => (e.tipo === "carrusel" ? e.heroe.id : 0))).toEqual(platos(14).map((p) => p.id));
  });

  it("un nombre largo baja hasta entrar, y nunca de su mínimo", () => {
    expect(achicarHastaQueEntre(54, 36, () => true)).toBe(54);
    expect(achicarHastaQueEntre(54, 36, (px) => px <= 45)).toBe(44);
    expect(achicarHastaQueEntre(54, 35, () => false)).toBe(35);
  });
});

describe("la Navidad de las TVs", () => {
  it("al sacarla la TV vuelve a los colores de antes", () => {
    const antes = coloresMenu(TV);
    expect(coloresMenu({ ...TV, navidad: "noche" }).fondo).not.toBe(antes.fondo);
    expect(coloresMenu({ ...TV, navidad: null })).toEqual(antes);
  });

  it("«Nieve» respeta el tema de la TV", () => {
    const c = coloresMenu({ ...TV, navidad: "nieve" });
    expect([c.fondo, c.acento, c.texto]).toEqual([coloresMenu(TV).fondo, coloresMenu(TV).acento, coloresMenu(TV).texto]);
  });
});
