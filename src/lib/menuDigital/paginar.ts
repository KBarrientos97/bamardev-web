import type { DisenoMenu, MenuPublicoApi, PantallaMenu, TamanoMenu } from "../../types/menuDigital";

/**
 * Cómo se reparten los platos de una TV del menú en páginas.
 *
 * La TV se dibuja sobre un lienzo fijo de 1600 × 900 (ver TableroMenu), así
 * que cuántos platos entran por página se sabe sin medir nada en pantalla: lo
 * deciden el diseño, el tamaño de letra y las columnas. Si no entra todo, la
 * TV pasa de página cada `rotarSeg` segundos (los puntitos de abajo).
 */

export type PlatoTv = MenuPublicoApi["platos"][number];

export interface BloqueLista {
  categoria: string;
  platos: PlatoTv[];
}

export type PaginaMenu =
  | { diseno: "fotos"; platos: PlatoTv[] }
  | { diseno: "lista"; columnas: BloqueLista[][] }
  | { diseno: "destacado"; heroe: PlatoTv | null; columna: BloqueLista[] };

/** El tamaño de letra con el que se dibuja una TV: A-, A, A+ o A++ ("xl"). */
export type LetraTv = TamanoMenu | "xl";

export function letraDe(p: Pick<PantallaMenu, "tamano" | "letraGigante">): LetraTv {
  return p.tamano === "l" && p.letraGigante ? "xl" : p.tamano;
}

/**
 * Las letras de cada tamaño, en px del lienzo de 1600 × 900. "xl" (22-dic) es
 * para leer desde la fila: en vez de apretar, entran menos platos por página.
 * Son topes: un nombre largo baja hasta entrar (ver `TextoQueEntra`).
 */
export const LETRA = {
  s: { nombre: 22, precio: 34, desc: 15, lista: 24 },
  m: { nombre: 27, precio: 40, desc: 17, lista: 28 },
  l: { nombre: 32, precio: 48, desc: 19, lista: 33 },
  xl: { nombre: 46, precio: 70, desc: 24, lista: 54 },
} as const;

/** Filas de tarjetas por página en el diseño Fotos. */
export function filasFotos(tamano: LetraTv, conFotos: boolean): number {
  if (!conFotos) return tamano === "s" ? 5 : tamano === "m" ? 4 : 3;
  return tamano === "s" ? 3 : 2;
}

/** Baja de a 2 px hasta que entra (o hasta `min`). Aparte para poder probarlo sin pantalla. */
export function achicarHastaQueEntre(max: number, min: number, entra: (px: number) => boolean): number {
  let px = max;
  while (px > min && !entra(px)) px = Math.max(min, px - 2);
  return px;
}

/** Columnas de tarjetas: con la letra gigante hasta 3, que con 4 un nombre no entra. */
export function columnasFotos(p: Pick<PantallaMenu, "tamano" | "letraGigante" | "columnas">): number {
  return letraDe(p) === "xl" ? Math.min(3, p.columnas) : p.columnas;
}

/**
 * La grilla de una página con la letra gigante: con pocos platos las tarjetas
 * crecen y la llenan, en vez de dejar media TV vacía.
 */
export function grillaGigante(platos: number, columnas: number, filas: number): { columnas: number; filas: number } {
  const c = platos <= 1 ? 1 : platos === 2 || platos === 4 ? 2 : Math.min(3, columnas);
  return { columnas: c, filas: Math.min(filas, Math.max(1, Math.ceil(platos / c))) };
}

/** Los px que se le dejan libres arriba a la guirnalda de Navidad. */
export const AIRE_NAVIDAD = 16;

/** Renglones por columna en Lista y en la columna del Destacado. */
export function renglones(diseno: DisenoMenu, tamano: TamanoMenu): number {
  const base = tamano === "s" ? 16 : tamano === "m" ? 12 : 10;
  return diseno === "destacado" ? base - 1 : base;
}

/** Lo que ocupa cada cosa en una columna de Lista, en renglones. */
const ALTO_TITULO = 1.6;
/**
 * Con la letra gigante un renglón mide 77 px y el título 71: ocupa uno. Entran
 * 8 (el título y 7 platos) en los 600 px del diseño más bajo, el Carrusel con
 * cinta y guirnalda.
 */
const RENGLONES_XL = 8;
const ALTO_TITULO_XL = 1;
const ALTO_DESCRIPCION = 0.55;

function altoPlato(p: PlatoTv, conDescripcion: boolean): number {
  return 1 + (conDescripcion && p.descripcion ? ALTO_DESCRIPCION : 0);
}

/**
 * Los platos en el orden de la TV: por categoría (la que eligió el dueño
 * primero) y, adentro, en el orden en que los acomodó en esa TV (`orden`). Los
 * que no acomodó van después, por nombre: un plato nuevo de Inventario aparece
 * al final de su categoría sin desordenar lo que ya estaba.
 */
export function ordenar<T extends PlatoTv>(platos: T[], categorias: { id: number; nombre: string }[], orden: number[] = []): T[] {
  const deCategoria = new Map(categorias.map((c, i) => [c.id, i]));
  const lugar = new Map(orden.map((id, i) => [id, i]));
  return [...platos].sort(
    (a, b) =>
      (deCategoria.get(a.categoriaId ?? -1) ?? 999) - (deCategoria.get(b.categoriaId ?? -1) ?? 999) ||
      (lugar.get(a.id) ?? 100_000) - (lugar.get(b.id) ?? 100_000) ||
      a.nombre.localeCompare(b.nombre, "es"),
  );
}

/**
 * Llena columnas de `alto` renglones con los platos agrupados por categoría.
 * Una categoría que no entra entera sigue en la columna siguiente con su
 * título repetido: un plato suelto arriba de una columna, sin título, no se
 * sabe de qué es.
 */
export function llenarColumnas(
  platos: PlatoTv[],
  categorias: { id: number; nombre: string }[],
  alto: number,
  conDescripcion: boolean,
  altoTitulo = ALTO_TITULO,
): BloqueLista[][] {
  const nombreDe = new Map(categorias.map((c) => [c.id, c.nombre]));
  const columnas: BloqueLista[][] = [];
  let actual: BloqueLista[] = [];
  let usado = 0;
  const cerrar = () => {
    if (actual.length) columnas.push(actual);
    actual = [];
    usado = 0;
  };
  let bloque: BloqueLista | null = null;
  for (const p of platos) {
    const cat = nombreDe.get(p.categoriaId ?? -1) ?? "Otros";
    const h = altoPlato(p, conDescripcion);
    const nuevaCategoria = !bloque || bloque.categoria !== cat;
    const necesita = h + (nuevaCategoria ? altoTitulo : 0);
    if (usado + necesita > alto && usado > 0) {
      cerrar();
      bloque = null;
    }
    if (!bloque || bloque.categoria !== cat) {
      bloque = { categoria: cat, platos: [] };
      actual.push(bloque);
      usado += altoTitulo;
    }
    bloque.platos.push(p);
    usado += h;
  }
  cerrar();
  return columnas;
}

/**
 * Las columnas de la letra gigante, parejas: sin pasar a una columna más, la
 * capacidad más chica que alcanza. Con 8 renglones fijos la última página
 * quedaba con una gaseosa sola.
 */
export function llenarColumnasXl(
  platos: PlatoTv[],
  categorias: { id: number; nombre: string }[],
  conDescripcion: boolean,
): BloqueLista[][] {
  let mejor = llenarColumnas(platos, categorias, RENGLONES_XL, conDescripcion, ALTO_TITULO_XL);
  for (let alto = RENGLONES_XL - 1; alto >= 3; alto--) {
    const otra = llenarColumnas(platos, categorias, alto, conDescripcion, ALTO_TITULO_XL);
    if (otra.length > mejor.length) break;
    mejor = otra;
  }
  return mejor;
}

export function paginar(
  pantalla: PantallaMenu,
  platosSinOrden: PlatoTv[],
  categorias: { id: number; nombre: string }[],
): PaginaMenu[] {
  const platos = ordenar(platosSinOrden, categorias, pantalla.orden);
  const conDescripcion = pantalla.descripciones;
  const letra = letraDe(pantalla);
  const columnasDe = (lista: PlatoTv[], diseno: DisenoMenu) =>
    letra === "xl"
      ? llenarColumnasXl(lista, categorias, conDescripcion)
      : llenarColumnas(lista, categorias, renglones(diseno, letra), conDescripcion);

  if (pantalla.diseno === "fotos") {
    const porPagina = Math.max(1, columnasFotos(pantalla) * filasFotos(letra, pantalla.fotos));
    const paginas: PaginaMenu[] = [];
    for (let i = 0; i < platos.length; i += porPagina) {
      paginas.push({ diseno: "fotos", platos: platos.slice(i, i + porPagina) });
    }
    return paginas.length ? paginas : [{ diseno: "fotos", platos: [] }];
  }

  if (pantalla.diseno === "lista") {
    const cols = columnasDe(platos, "lista");
    const paginas: PaginaMenu[] = [];
    for (let i = 0; i < cols.length; i += 2) paginas.push({ diseno: "lista", columnas: cols.slice(i, i + 2) });
    return paginas.length ? paginas : [{ diseno: "lista", columnas: [] }];
  }

  // Destacado: el protagonista queda fijo (el primero marcado, o el primero de
  // la lista) y el resto pasa de página en la columna de al lado.
  const heroe = platos.find((p) => p.destacado) ?? platos[0] ?? null;
  const resto = platos.filter((p) => p !== heroe);
  const cols = columnasDe(resto, "destacado");
  return cols.length
    ? cols.map((columna) => ({ diseno: "destacado" as const, heroe, columna }))
    : [{ diseno: "destacado", heroe, columna: [] }];
}

/** "18" o "18,50": el precio de la TV, sin centavos cuando no los tiene. */
export function precioTv(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(".", ",");
}

/** El símbolo de la moneda que va chiquito delante del precio. */
export function simboloMoneda(moneda?: string): string {
  if (moneda === "USD") return "$";
  if (moneda === "PEN") return "S/";
  return "Bs";
}

/**
 * Los platos que muestra una TV, con la misma regla que el backend
 * (`menuPublico`): los que están en el menú, no escondidos en esta TV, de sus
 * categorías (ninguna elegida = todas) y, si la TV no tacha los agotados, sin
 * ellos. La vista previa del editor tiene que mostrar lo mismo que la TV.
 *
 * Agotado es EN ESTA TV: lo marcado a mano siempre, lo que dice el stock sólo
 * si la TV lo toma en cuenta (`agotadoPorStock`). Sin `agotadoHoy` (los platos
 * de la TV pública) el `agotado` ya viene resuelto por el servidor.
 */
export function platosDeLaPantalla(
  pantalla: PantallaMenu,
  todos: (PlatoTv & { enMenu: boolean; agotadoHoy?: boolean })[],
  categorias: { id: number; nombre: string }[],
): { platos: PlatoTv[]; categorias: { id: number; nombre: string }[] } {
  const cats = new Set(pantalla.categorias);
  const ocultos = new Set(pantalla.ocultos);
  const porStock = pantalla.agotadoPorStock !== false;
  const platos = todos.map((p) => {
    if (p.agotadoHoy === undefined) return p;
    const agotado = p.agotadoHoy || (porStock && p.agotado);
    return agotado === p.agotado ? p : { ...p, agotado };
  });
  const visibles = platos.filter(
    (p) =>
      p.enMenu &&
      !ocultos.has(p.id) &&
      (cats.size === 0 || (p.categoriaId != null && cats.has(p.categoriaId))) &&
      (pantalla.agotadosTachados || !p.agotado),
  );
  const usadas = new Set(visibles.map((p) => p.categoriaId));
  const posicion = (id: number) => {
    const i = pantalla.categorias.indexOf(id);
    return i < 0 ? 10_000 + id : i;
  };
  return {
    platos: visibles,
    categorias: categorias.filter((c) => usadas.has(c.id)).sort((a, b) => posicion(a.id) - posicion(b.id)),
  };
}
