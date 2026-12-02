import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogoAgregados } from "../../lib/agregados/tipos";
import type { Categoria, Producto } from "../../types";

/**
 * El punto de venta según Configuración › Punto de venta (16-nov): el orden de
 * las categorías, los filtros, los íconos y la vista en columnas. Con lo de
 * fábrica (o sin el dato) el POS es el de siempre; la farmacia no lo toma, y en
 * el celular (desde el 2-dic) las columnas son una sola lista, una categoría
 * debajo de otra; hasta ese día volvían a ser las tarjetas. Modificar una
 * venta lo toma desde el 18-nov (menos el cobro en la misma pantalla).
 */

const sesion = vi.hoisted(() => ({
  rubro: "RESTAURANTE",
  pos: undefined as Record<string, unknown> | undefined,
  permisos: [] as string[],
  /** El ancho de la pantalla, para las media queries. */
  ancho: 1366,
}));

vi.mock("../../store/AuthContext", () => ({
  useAuth: () => ({
    negocio: { alias: "prueba", tipoNegocio: sesion.rubro, pos: sesion.pos },
    usuario: { username: "cajero", permisos: sesion.permisos },
    rubro: sesion.rubro,
    incluye: () => false,
    puede: () => true,
  }),
}));

vi.mock("../../lib/api", () => ({
  api: { productosPausados: vi.fn(), pausarProducto: vi.fn(), reactivarProducto: vi.fn() },
}));

// La farmacia arma su catálogo aparte: basta saber que es el suyo.
vi.mock("../farmacia/CatalogoVenta", () => ({ default: () => <p>catálogo de la farmacia</p> }));

import { api } from "../../lib/api";
import PantallaVenta, { type CobroEnLaVenta, type ModoModificacion } from "./PantallaVenta";
import type { Carrito, LineaCarrito } from "./useCarrito";

const POLLOS = { id: 1, nombre: "Pollos", activo: true };
const BEBIDAS = { id: 2, nombre: "Bebidas", activo: true };
const EXTRAS = { id: 3, nombre: "Extras", activo: true };
const CATEGORIAS: Categoria[] = [POLLOS, BEBIDAS, EXTRAS];

const producto = (id: number, nombre: string, categoria: Categoria | null, over: Partial<Producto> = {}): Producto =>
  ({
    id,
    nombre,
    precio: 20 + id,
    tipoProducto: "ALMACENABLE",
    stockTotal: 50,
    stockMinimo: 5,
    habilitado: true,
    icono: null,
    componentes: [],
    categoria: categoria && { id: categoria.id, nombre: categoria.nombre },
    ...over,
  }) as unknown as Producto;

const ENTERO = producto(1, "Pollo entero", POLLOS);
const CUARTO = producto(2, "Cuarto de pollo", POLLOS);
const COCA = producto(3, "Coca 2 L", BEBIDAS, { stockTotal: 2 });
const FANTA = producto(4, "Fanta 2 L", BEBIDAS, { stockTotal: 0 });
const PAPAS = producto(5, "Papas extra", EXTRAS, { tipoProducto: "SERVICIO" } as Partial<Producto>);
const SERVILLETAS = producto(6, "Servilletas", null);
const TODOS = [ENTERO, CUARTO, COCA, FANTA, PAPAS, SERVILLETAS];

function carritoCon(lineas: LineaCarrito[] = []): Carrito {
  return {
    lineas,
    unidades: lineas.reduce((n, l) => n + l.cantidad, 0),
    subtotal: 0,
    total: 0,
    agregar: vi.fn(),
    setCantidad: vi.fn(),
    setAgregados: vi.fn(),
    setNota: vi.fn(),
    setEnMesa: vi.fn(),
    setConsumo: vi.fn(),
    setConsumoTodo: vi.fn(),
    quitar: vi.fn(),
    vaciar: vi.fn(),
    aDetalles: vi.fn(() => []),
  };
}

let carrito: Carrito;

async function montar(
  opc: { lineas?: LineaCarrito[]; modificacion?: ModoModificacion; productos?: Producto[]; cobro?: CobroEnLaVenta } = {},
) {
  carrito = carritoCon(opc.lineas);
  const r = render(
    <MemoryRouter>
      <PantallaVenta
        productos={opc.productos ?? TODOS}
        categorias={CATEGORIAS}
        carrito={carrito}
        onCobrar={() => {}}
        sucursalId={3}
        modificacion={opc.modificacion}
        cobro={opc.cobro}
      />
    </MemoryRouter>,
  );
  await act(async () => {});
  return r;
}

/** Los bloques de la vista en columnas, con sus filas, en el orden de la pantalla. */
function columnas() {
  return screen.queryAllByRole("region").map((s) => [
    s.getAttribute("aria-label"),
    within(s)
      .getAllByRole("listitem")
      // El primer botón de cada fila es la fila entera (la que suma).
      .map((li) => li.querySelector("button")?.getAttribute("aria-label")),
  ]);
}
/** El botón que es toda la fila: tocarlo suma. */
const botonFila = (nombre: string) => screen.getByRole("button", { name: nombre });
const fila = (nombre: string) => botonFila(nombre).closest("li")!;
const chips = () =>
  screen
    .queryAllByRole("button")
    .filter((b) => b.className.includes("rounded-full px-3.5"))
    .map((b) => b.textContent);

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  localStorage.clear();
  sesion.rubro = "RESTAURANTE";
  sesion.pos = undefined;
  sesion.permisos = [];
  sesion.ancho = 1366;
  vi.stubGlobal("matchMedia", (q: string) => {
    // «Desde» (`min-width`) y su contrario exacto (`not all and (min-width: …)`, el carrito como hoja).
    const desde = sesion.ancho >= Number(/min-width:\s*(\d+)px/.exec(q)?.[1] ?? Infinity);
    return {
      matches: q.startsWith("not all and ") ? !desde : desde,
      addEventListener: () => {},
      removeEventListener: () => {},
    };
  });
  vi.mocked(api.productosPausados).mockResolvedValue({ sucursal: { id: 3, nombre: "Centro" }, pausados: [] });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("con lo de fábrica (o sin el dato), el POS de siempre", () => {
  it("tarjetas, chips en el orden en que llegan e íconos", async () => {
    await montar();
    expect(screen.getByRole("heading", { name: "Pollo entero" })).toBeInTheDocument();
    expect(screen.queryAllByRole("region")).toEqual([]);
    expect(chips()).toEqual(["Todos", "Pollos", "Bebidas", "Extras"]);
    // El monograma del producto (sin ícono elegido): las iniciales.
    const tarjeta = screen.getByRole("heading", { name: "Pollo entero" }).closest("li")!;
    expect(within(tarjeta).getByText("PE")).toBeInTheDocument();
    // Y se arrastra, como siempre.
    expect(tarjeta).toHaveAttribute("data-arrastre-id", "1");
  });
});

describe("el orden de las categorías", () => {
  it("vale para los chips; las que no están en la lista, después", async () => {
    sesion.pos = { ordenCategorias: [3, 1] };
    await montar();
    expect(chips()).toEqual(["Todos", "Extras", "Pollos", "Bebidas"]);
  });

  it("y para las columnas", async () => {
    sesion.pos = { vista: "COLUMNAS", ordenCategorias: [2, 3] };
    await montar();
    expect(columnas().map(([n]) => n)).toEqual(["Bebidas", "Extras", "Pollos", "Otros"]);
  });
});

describe("sin filtros de categoría", () => {
  it("no hay fila de chips; el buscador queda", async () => {
    sesion.pos = { filtros: false };
    await montar();
    expect(chips()).toEqual([]);
    expect(screen.getByPlaceholderText("Buscar producto o código")).toBeInTheDocument();
    // Se ven todos.
    expect(screen.getByRole("heading", { name: "Servilletas" })).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Buscar producto o código"), { target: { value: "coca" } });
    expect(screen.getByRole("heading", { name: "Coca 2 L" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Pollo entero" })).not.toBeInTheDocument();
  });
});

describe("sin íconos", () => {
  it("las tarjetas son nombre y precio, y lo del stock sigue a la vista", async () => {
    sesion.pos = { iconos: false };
    await montar();
    const tarjeta = screen.getByRole("heading", { name: "Pollo entero" }).closest("li")!;
    expect(within(tarjeta).queryByText("PE")).not.toBeInTheDocument();
    expect(within(tarjeta).getByText("50 disp.")).toBeInTheDocument();
    expect(within(tarjeta).getByText("Bs 21,00", { exact: false })).toBeInTheDocument();
    // Un elaborado sin nada que decir no deja un renglón vacío arriba del nombre.
    const papas = screen.getByRole("heading", { name: "Papas extra" });
    expect(papas.className).not.toContain("mt-2");
  });

  it("las filas de las columnas, tampoco", async () => {
    sesion.pos = { vista: "COLUMNAS", iconos: false };
    await montar();
    expect(within(fila("Pollo entero")).queryByText("PE")).not.toBeInTheDocument();
  });
});

describe("la vista en columnas", () => {
  beforeEach(() => {
    sesion.pos = { vista: "COLUMNAS" };
  });

  it("un bloque por categoría con su cantidad, los sin categoría en «Otros», al final", async () => {
    await montar();
    expect(columnas()).toEqual([
      ["Pollos", ["Pollo entero", "Cuarto de pollo"]],
      ["Bebidas", ["Coca 2 L", "Fanta 2 L"]],
      ["Extras", ["Papas extra"]],
      ["Otros", ["Servilletas"]],
    ]);
    const pollos = screen.getByRole("region", { name: "Pollos" });
    expect(within(pollos).getByRole("heading", { name: "Pollos" })).toBeInTheDocument();
    expect(within(pollos).getByText("2")).toBeInTheDocument();
    // Ni tarjetas. Las filas sí se arrastran (ver «acomodar la lista arrastrando»).
    expect(screen.queryByRole("heading", { name: "Pollo entero" })).not.toBeInTheDocument();
    expect(fila("Pollo entero")).toHaveAttribute("data-arrastre-id", "1");
  });

  it("cada fila: ícono chico, nombre y precio", async () => {
    await montar();
    const entero = fila("Pollo entero");
    expect(within(entero).getByText("PE")).toBeInTheDocument();
    expect(within(entero).getByText("Pollo entero")).toBeInTheDocument();
    expect(within(entero).getByText("Bs 21,00", { exact: false })).toBeInTheDocument();
  });

  it("dentro de cada categoría, el orden que armó el cajero en las tarjetas", async () => {
    localStorage.setItem("bamardev.pos.orden_prueba_cajero", "2,1");
    await montar();
    expect(columnas()[0]).toEqual(["Pollos", ["Cuarto de pollo", "Pollo entero"]]);
  });

  it("tocar una fila agrega el producto, con el nombre entero en el `title`", async () => {
    await montar();
    expect(botonFila("Pollo entero")).toHaveAttribute("title", "Pollo entero");
    fireEvent.click(botonFila("Pollo entero"));
    expect(carrito.agregar).toHaveBeenCalledWith(ENTERO);
  });

  it("el nombre, hasta tres renglones (como la tarjeta)", async () => {
    await montar();
    expect(within(fila("Pollo entero")).getByText("Pollo entero").className).toContain("line-clamp-3");
  });

  it("en el carrito: resaltada, con la cantidad y el «−» en la misma fila; sumar es tocar la fila", async () => {
    await montar({
      lineas: [
        { producto: ENTERO, cantidad: 2, enMesa: 2, nota: "" },
        { producto: CUARTO, cantidad: 1, enMesa: 1, nota: "" },
      ],
    });
    const entero = fila("Pollo entero");
    expect(entero.className).toContain("bg-primary-50");
    expect(within(entero).getByText("2")).toBeInTheDocument();
    // Sin «+» ni renglón de más: la fila no crece al entrar al carrito.
    expect(within(entero).queryByRole("button", { name: /Uno más/ })).not.toBeInTheDocument();
    expect(entero.children).toHaveLength(1);
    fireEvent.click(botonFila("Pollo entero"));
    expect(carrito.agregar).toHaveBeenCalledWith(ENTERO);
    fireEvent.click(within(entero).getByRole("button", { name: "Uno menos de Pollo entero" }));
    expect(carrito.setCantidad).toHaveBeenCalledWith(1, 1);
    // En la última unidad el «−» es tacho y la saca.
    fireEvent.click(screen.getByRole("button", { name: "Quitar Cuarto de pollo del pedido" }));
    expect(carrito.setCantidad).toHaveBeenCalledWith(2, 0);
    // Lo que no está en el carrito no tiene «−».
    expect(within(fila("Coca 2 L")).queryByRole("button", { name: /Uno menos|Quitar/ })).not.toBeInTheDocument();
    expect(fila("Coca 2 L").children).toHaveLength(1);
  });

  it("al tope del stock la fila no suma, dice por qué y cuánto hay, sin apagarse entera", async () => {
    // Coca 2 L tiene 2 y están las 2 en el carrito. El mínimo (5) no importa acá.
    await montar({
      lineas: [
        { producto: COCA, cantidad: 2, enMesa: 2, nota: "" },
        { producto: ENTERO, cantidad: 50, enMesa: 50, nota: "" },
      ],
    });
    expect(botonFila("Coca 2 L")).toBeDisabled();
    expect(botonFila("Coca 2 L")).toHaveAttribute("title", "No hay más disponibles");
    expect(fila("Coca 2 L").className).not.toContain("opacity-50");
    // Con stock de sobra (50, mínimo 5), el número sale sólo porque llegó al tope.
    expect(within(fila("Pollo entero")).getByText("50 disp.")).toBeInTheDocument();
    expect(botonFila("Pollo entero")).toBeDisabled();
    // El «−» sigue andando.
    fireEvent.click(within(fila("Coca 2 L")).getByRole("button", { name: "Uno menos de Coca 2 L" }));
    expect(carrito.setCantidad).toHaveBeenCalledWith(3, 1);
  });

  it("agotado: apagada y lo dice; con poco stock dice cuánto queda", async () => {
    await montar();
    expect(botonFila("Fanta 2 L")).toBeDisabled();
    expect(within(fila("Fanta 2 L")).getByText("Agotado")).toBeInTheDocument();
    expect(within(fila("Coca 2 L")).getByText("2 disp.")).toBeInTheDocument();
    // Con stock de sobra no se dice nada (en la lista sería ruido).
    expect(within(fila("Pollo entero")).queryByText(/disp\./)).not.toBeInTheDocument();
    fireEvent.click(botonFila("Fanta 2 L"));
    expect(carrito.agregar).not.toHaveBeenCalled();
  });

  it("pausado: en gris, lo dice, y pregunta antes de agregarlo", async () => {
    vi.mocked(api.productosPausados).mockResolvedValue({
      sucursal: { id: 3, nombre: "Centro" },
      pausados: [{ productoId: 2, nombre: "Cuarto de pollo", desde: "2026-11-16T12:00:00Z", por: "ana" }],
    });
    await montar();
    const cuarto = fila("Cuarto de pollo");
    expect(cuarto.className).toContain("grayscale");
    expect(within(cuarto).getByText("Pausado")).toBeInTheDocument();
    fireEvent.click(botonFila("Cuarto de pollo"));
    expect(carrito.agregar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Sí, venderlo" }));
    expect(carrito.agregar).toHaveBeenCalledWith(CUARTO);
  });

  it("con el permiso de pausar, cada fila tiene su «⋯»", async () => {
    sesion.permisos = ["productos.pausar"];
    await montar();
    fireEvent.click(screen.getByRole("button", { name: "Pausar Pollo entero" }));
    expect(await screen.findByRole("dialog", { name: "Pausar producto" })).toBeInTheDocument();
  });

  it("sin el permiso, no", async () => {
    await montar();
    expect(screen.queryByRole("button", { name: /^Pausar / })).not.toBeInTheDocument();
  });

  it("una categoría elegida: sólo su bloque, con las filas repartidas en el ancho", async () => {
    await montar();
    fireEvent.click(screen.getByRole("button", { name: "Bebidas" }));
    expect(columnas()).toEqual([["Bebidas", ["Coca 2 L", "Fanta 2 L"]]]);
    const lista = within(screen.getByRole("region", { name: "Bebidas" })).getByRole("list");
    expect(lista.className).toContain("columns-");
  });

  it("buscando: sólo lo que coincide, en su categoría", async () => {
    await montar();
    fireEvent.change(screen.getByPlaceholderText("Buscar producto o código"), { target: { value: "pollo" } });
    expect(columnas()).toEqual([["Pollos", ["Pollo entero", "Cuarto de pollo"]]]);
    // Una sola categoría: usa el ancho.
    expect(within(screen.getByRole("region", { name: "Pollos" })).getByRole("list").className).toContain("columns-");
    fireEvent.change(screen.getByPlaceholderText("Buscar producto o código"), { target: { value: "nada así" } });
    expect(screen.getByText("Sin productos")).toBeInTheDocument();
  });

  it("una búsqueda que cae en varias categorías: una columna por categoría, sin repartir filas (QA 16-nov)", async () => {
    await montar();
    fireEvent.change(screen.getByPlaceholderText("Buscar producto o código"), { target: { value: "2 l" } });
    expect(columnas().map(([n]) => n)).toEqual(["Bebidas"]);
    fireEvent.change(screen.getByPlaceholderText("Buscar producto o código"), { target: { value: "e" } });
    expect(columnas().length).toBeGreaterThan(1);
    for (const lista of screen.getAllByRole("list")) expect(lista.className).not.toContain("columns-");
  });

  it("con todo a la vista, las filas no se reparten: una categoría no se parte entre columnas", async () => {
    await montar();
    const lista = within(screen.getByRole("region", { name: "Pollos" })).getByRole("list");
    expect(lista.className).not.toContain("columns-");
  });

  it("sin filtros, en columnas: todas las categorías, sin chips", async () => {
    sesion.pos = { vista: "COLUMNAS", filtros: false };
    await montar();
    expect(chips()).toEqual([]);
    expect(columnas().map(([n]) => n)).toEqual(["Pollos", "Bebidas", "Extras", "Otros"]);
  });
});

describe("acomodar la lista arrastrando (17-nov)", () => {
  // Como las tarjetas: mantener presionado (dedo) o apretar y mover (mouse), y
  // donde se suelta queda. Pero cada fila dentro de la lista de su categoría.
  const ALITAS = producto(7, "Alitas", POLLOS);
  const PIERNA = producto(8, "Pierna", POLLOS);
  const SPRITE = producto(9, "Sprite 2 L", BEBIDAS);
  /** Como llegan (el orden de las tarjetas): pollos y bebidas mezclados. */
  const PARA_ACOMODAR = [ALITAS, ENTERO, COCA, CUARTO, SPRITE, PIERNA, PAPAS];
  const POLLOS_ANTES = ["Alitas", "Pollo entero", "Cuarto de pollo", "Pierna"];
  const BEBIDAS_ANTES = ["Coca 2 L", "Sprite 2 L"];
  /** El orden del cajero, el mismo que usan las tarjetas. */
  const guardado = () => localStorage.getItem("bamardev.pos.orden_prueba_cajero");

  const lista = (nombre: string) => columnas().find(([n]) => n === nombre)?.[1];
  /** Lo que el puntero tiene debajo: la fila de ese producto, o nada (fuera de las listas). */
  function debajo(nombre: string | null) {
    const el = nombre === null ? null : botonFila(nombre);
    document.elementFromPoint = vi.fn(() => el);
  }
  function apretar(el: Element, pointerType = "mouse", x = 10, y = 10) {
    fireEvent.pointerDown(el, { pointerType, button: 0, clientX: x, clientY: y });
  }
  function mover(x: number, y: number) {
    act(() => {
      window.dispatchEvent(new MouseEvent("pointermove", { clientX: x, clientY: y }));
    });
  }
  function soltar() {
    act(() => {
      window.dispatchEvent(new MouseEvent("pointerup"));
    });
  }
  const levantada = (nombre: string) => fila(nombre).className.includes("outline-2");

  beforeEach(() => {
    sesion.pos = { vista: "COLUMNAS" };
    debajo(null);
  });

  it("con el mouse: apretar y mover lleva las alitas al tercer lugar; al soltar quedan ahí y se guarda", async () => {
    await montar({ productos: PARA_ACOMODAR });
    expect(lista("Pollos")).toEqual(POLLOS_ANTES);
    apretar(botonFila("Alitas"));
    mover(10, 40);
    expect(levantada("Alitas")).toBe(true);
    debajo("Cuarto de pollo");
    mover(10, 120);
    expect(lista("Pollos")).toEqual(["Pollo entero", "Cuarto de pollo", "Alitas", "Pierna"]);

    // El click que el navegador manda enseguida de soltar no la agrega al carrito.
    // (El botón se busca antes: buscarlo por su rol puede tardar más que el
    // rato en que el click se ignora.)
    const alitas = botonFila("Alitas");
    soltar();
    fireEvent.click(alitas);
    expect(carrito.agregar).not.toHaveBeenCalled();
    expect(levantada("Alitas")).toBe(false);
    expect(lista("Pollos")).toEqual(["Pollo entero", "Cuarto de pollo", "Alitas", "Pierna"]);
    expect(lista("Bebidas")).toEqual(BEBIDAS_ANTES);
    // En el orden de las tarjetas sólo se reacomodaron los lugares de los pollos.
    expect(guardado()).toBe("1,2,3,7,9,8,5");
  });

  it("con el dedo: mantener presionado y llevarla al último lugar", async () => {
    await montar({ productos: PARA_ACOMODAR });
    vi.useFakeTimers();
    try {
      apretar(botonFila("Alitas"), "touch");
      act(() => vi.advanceTimersByTime(500));
      expect(levantada("Alitas")).toBe(true);
      debajo("Pierna");
      mover(10, 200);
      soltar();
    } finally {
      vi.useRealTimers();
    }
    expect(lista("Pollos")).toEqual(["Pollo entero", "Cuarto de pollo", "Pierna", "Alitas"]);
    expect(guardado()).toBe("1,2,3,8,9,7,5");
  });

  it("pasar por encima de una fila de otra categoría no la cambia de lista ni desordena la otra", async () => {
    await montar({ productos: PARA_ACOMODAR });
    apretar(botonFila("Pollo entero"));
    mover(10, 40);
    debajo("Coca 2 L");
    mover(300, 40);
    expect(lista("Pollos")).toEqual(POLLOS_ANTES);
    expect(lista("Bebidas")).toEqual(BEBIDAS_ANTES);

    // Baja al final de los pollos; después pasa por la Sprite y sale de las
    // listas: se queda en el último lugar que valía.
    debajo("Pierna");
    mover(10, 200);
    debajo("Sprite 2 L");
    mover(300, 200);
    debajo(null);
    mover(600, 600);
    expect(lista("Pollos")).toEqual(["Alitas", "Cuarto de pollo", "Pierna", "Pollo entero"]);
    expect(lista("Bebidas")).toEqual(BEBIDAS_ANTES);

    soltar();
    expect(lista("Pollos")).toEqual(["Alitas", "Cuarto de pollo", "Pierna", "Pollo entero"]);
    expect(lista("Bebidas")).toEqual(BEBIDAS_ANTES);
    expect(guardado()).toBe("7,2,3,8,9,1,5");
  });

  it("un toque sin arrastre agrega y no toca el orden (con el mouse y con el dedo)", async () => {
    await montar({ productos: PARA_ACOMODAR });
    apretar(botonFila("Alitas"));
    soltar();
    fireEvent.click(botonFila("Alitas"));
    expect(carrito.agregar).toHaveBeenCalledWith(ALITAS);

    vi.useFakeTimers();
    try {
      apretar(botonFila("Pierna"), "touch");
      act(() => vi.advanceTimersByTime(200));
      soltar();
      act(() => vi.advanceTimersByTime(600));
    } finally {
      vi.useRealTimers();
    }
    expect(levantada("Pierna")).toBe(false);
    fireEvent.click(botonFila("Pierna"));
    expect(carrito.agregar).toHaveBeenCalledWith(PIERNA);
    expect(guardado()).toBeNull();
    expect(lista("Pollos")).toEqual(POLLOS_ANTES);
  });

  it("apretar el «−», la cantidad o el «⋯» y mover no levanta la fila", async () => {
    sesion.permisos = ["productos.pausar"];
    await montar({ productos: PARA_ACOMODAR, lineas: [{ producto: ALITAS, cantidad: 2, enMesa: 2, nota: "" }] });
    const alitas = fila("Alitas");
    for (const control of [
      within(alitas).getByRole("button", { name: "Uno menos de Alitas" }),
      within(alitas).getByRole("button", { name: "Pausar Alitas" }),
    ]) {
      apretar(control);
      mover(10, 80);
      expect(levantada("Alitas")).toBe(false);
      soltar();
    }
    // La cantidad deja pasar el toque a la fila (tocarla suma), pero apretarla
    // tampoco la levanta.
    const cantidad = within(alitas).getByText("2").parentElement!;
    cantidad.getBoundingClientRect = () =>
      ({ left: 200, right: 260, top: 0, bottom: 36, width: 60, height: 36, x: 200, y: 0, toJSON() {} }) as DOMRect;
    apretar(botonFila("Alitas"), "mouse", 230, 18);
    mover(230, 80);
    expect(levantada("Alitas")).toBe(false);
    soltar();
    expect(guardado()).toBeNull();
  });

  it("con un filtro sólo se reacomodan los visibles: lo que no se ve queda donde estaba", async () => {
    const pausado = (productoId: number) => ({ productoId, nombre: "", desde: "2026-11-17T12:00:00Z", por: "ana" });
    vi.mocked(api.productosPausados).mockResolvedValue({
      sucursal: { id: 3, nombre: "Centro" },
      pausados: [pausado(1), pausado(8), pausado(9)],
    });
    await montar({ productos: PARA_ACOMODAR });
    fireEvent.click(screen.getByRole("button", { name: "Pausados (3)" }));
    expect(columnas()).toEqual([
      ["Pollos", ["Pollo entero", "Pierna"]],
      ["Bebidas", ["Sprite 2 L"]],
    ]);
    apretar(botonFila("Pierna"));
    mover(10, 40);
    debajo("Pollo entero");
    mover(10, 10);
    soltar();
    expect(columnas()).toEqual([
      ["Pollos", ["Pierna", "Pollo entero"]],
      ["Bebidas", ["Sprite 2 L"]],
    ]);
    // Con todo a la vista: las alitas y el cuarto, en sus lugares.
    fireEvent.click(screen.getByRole("button", { name: "Todos" }));
    expect(lista("Pollos")).toEqual(["Alitas", "Pierna", "Cuarto de pollo", "Pollo entero"]);
    expect(lista("Bebidas")).toEqual(BEBIDAS_ANTES);
    expect(guardado()).toBe("7,8,3,2,9,1,5");
  });

  it("con una categoría elegida, sus columnas son una sola lista: se lleva de una a la otra", async () => {
    await montar({ productos: PARA_ACOMODAR });
    fireEvent.click(screen.getByRole("button", { name: "Pollos" }));
    expect(columnas()).toEqual([["Pollos", POLLOS_ANTES]]);
    apretar(botonFila("Alitas"));
    mover(10, 40);
    debajo("Pierna");
    mover(400, 10);
    soltar();
    expect(columnas()).toEqual([["Pollos", ["Pollo entero", "Cuarto de pollo", "Pierna", "Alitas"]]]);
    expect(guardado()).toBe("1,2,3,8,9,7,5");
  });

  it("lo acomodado en la lista es el orden de las tarjetas, y sigue al volver a abrir", async () => {
    const r = await montar({ productos: PARA_ACOMODAR });
    apretar(botonFila("Pierna"));
    mover(10, 40);
    debajo("Alitas");
    mover(10, 10);
    soltar();
    expect(lista("Pollos")).toEqual(["Pierna", "Alitas", "Pollo entero", "Cuarto de pollo"]);
    r.unmount();

    const otra = await montar({ productos: PARA_ACOMODAR });
    expect(lista("Pollos")).toEqual(["Pierna", "Alitas", "Pollo entero", "Cuarto de pollo"]);
    otra.unmount();

    sesion.pos = undefined;
    await montar({ productos: PARA_ACOMODAR });
    const tarjetas = Array.from(document.querySelectorAll("li[data-arrastre-id] h3"), (h) => h.textContent);
    expect(tarjetas).toEqual(["Pierna", "Alitas", "Coca 2 L", "Pollo entero", "Sprite 2 L", "Cuarto de pollo", "Papas extra"]);
  });

  it("mientras se registra el cobro no se arrastra", async () => {
    const cobro: CobroEnLaVenta = {
      total: 21,
      formasPago: [{ id: 10, nombre: "Efectivo" }] as CobroEnLaVenta["formasPago"],
      onConfirmar: vi.fn(),
      enviando: true,
      error: "",
    };
    await montar({ productos: PARA_ACOMODAR, cobro });
    // `hidden`: lo que está `inert` puede no contar como accesible para la consulta.
    const alitas = screen.getByRole("button", { name: "Alitas", hidden: true });
    apretar(alitas);
    mover(10, 40);
    document.elementFromPoint = vi.fn(() => screen.getByRole("button", { name: "Pierna", hidden: true }));
    mover(10, 200);
    soltar();
    expect(alitas.closest("li")!.className).not.toContain("outline-2");
    expect(guardado()).toBeNull();
  });
});

/**
 * 2-dic: el dueño elegía «Columnas por categoría», se guardaba, y en el celular
 * seguían las tarjetas: creía que el ajuste no andaba. Ahora, como la «Lista
 * por categoría» de la app: los mismos bloques, uno debajo del otro.
 */
describe("en el celular (menos de 768 px): la lista por categoría, en una sola columna", () => {
  /** El ancho que mide la lista (jsdom no mide nada: sin esto, `useAncho` da 0 y entra una columna). */
  function anchoDeLaLista(px: number) {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        avisar: ResizeObserverCallback;
        constructor(avisar: ResizeObserverCallback) {
          this.avisar = avisar;
        }
        observe() {
          this.avisar([{ contentRect: { width: px } } as ResizeObserverEntry], this as unknown as ResizeObserver);
        }
        unobserve() {}
        disconnect() {}
      },
    );
  }
  /** Las columnas en pantalla: cada una es la pila donde van sus bloques. */
  const pilas = () => new Set(screen.getAllByRole("region").map((s) => s.parentElement));
  const levantada = (nombre: string) => fila(nombre).className.includes("outline-2");

  beforeEach(() => {
    sesion.pos = { vista: "COLUMNAS" };
    sesion.ancho = 390;
  });

  it("los mismos bloques, en el orden del dueño, con su título y su cantidad; ni una tarjeta, y se arrastran", async () => {
    sesion.pos = { vista: "COLUMNAS", ordenCategorias: [2, 3] };
    await montar();
    expect(columnas()).toEqual([
      ["Bebidas", ["Coca 2 L", "Fanta 2 L"]],
      ["Extras", ["Papas extra"]],
      ["Pollos", ["Pollo entero", "Cuarto de pollo"]],
      ["Otros", ["Servilletas"]],
    ]);
    const pollos = screen.getByRole("region", { name: "Pollos" });
    expect(within(pollos).getByRole("heading", { name: "Pollos" })).toBeInTheDocument();
    expect(within(pollos).getByText("2")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Pollo entero" })).not.toBeInTheDocument();
    expect(fila("Pollo entero")).toHaveAttribute("data-arrastre-id", "1");
  });

  it("una sola columna aunque entren dos (entre 500 y 767 px entraban); en la compu, con el mismo ancho, dos", async () => {
    anchoDeLaLista(700);
    sesion.ancho = 700;
    const r = await montar();
    expect(pilas().size).toBe(1);
    r.unmount();

    // La misma lista de 700 px en la compu (el menú abierto y el carrito al lado): dos, como siempre.
    sesion.ancho = 1024;
    await montar();
    expect(pilas().size).toBe(2);
  });

  it("una categoría sola (el chip o una búsqueda) tampoco reparte sus filas: la lista sigue de arriba abajo", async () => {
    anchoDeLaLista(700);
    sesion.ancho = 700;
    await montar();
    fireEvent.click(screen.getByRole("button", { name: "Bebidas" }));
    expect(columnas()).toEqual([["Bebidas", ["Coca 2 L", "Fanta 2 L"]]]);
    expect(within(screen.getByRole("region", { name: "Bebidas" })).getByRole("list").className).not.toContain("columns-");
    fireEvent.click(screen.getByRole("button", { name: "Todos" }));
    fireEvent.change(screen.getByPlaceholderText("Buscar producto o código"), { target: { value: "pollo" } });
    expect(columnas()).toEqual([["Pollos", ["Pollo entero", "Cuarto de pollo"]]]);
    expect(within(screen.getByRole("region", { name: "Pollos" })).getByRole("list").className).not.toContain("columns-");
  });

  it("cada fila, alta para el dedo: el precio arriba y la cantidad con su «−» debajo, en la misma columna; entrar al carrito no le cambia el alto", async () => {
    await montar({ lineas: [{ producto: ENTERO, cantidad: 2, enMesa: 2, nota: "" }] });
    const entero = fila("Pollo entero");
    // 58 px (3,625 rem): el alto del precio y la cantidad juntos, esté o no en el carrito.
    expect(entero.firstElementChild!.className).toContain("min-h-[3.625rem]");
    expect(fila("Coca 2 L").firstElementChild!.className).toContain("min-h-[3.625rem]");
    expect(entero.className).toContain("bg-primary-50");
    const precio = within(entero).getByText("Bs 21,00", { exact: false });
    const menos = within(entero).getByRole("button", { name: "Uno menos de Pollo entero" });
    expect(menos.parentElement!.parentElement).toBe(precio.parentElement);
    expect(precio.compareDocumentPosition(menos) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(entero).getByText("2")).toBeInTheDocument();
    // Sin «+» ni renglón de más; sumar es tocar la fila.
    expect(within(entero).queryByRole("button", { name: /Uno más/ })).not.toBeInTheDocument();
    expect(entero.children).toHaveLength(1);
    fireEvent.click(botonFila("Pollo entero"));
    expect(carrito.agregar).toHaveBeenCalledWith(ENTERO);
    fireEvent.click(menos);
    expect(carrito.setCantidad).toHaveBeenCalledWith(1, 1);
    // El ícono, como en la compu (y sin el ajuste, nada).
    expect(within(entero).getByText("PE")).toBeInTheDocument();
  });

  it("agotado, poco stock y pausado lo dicen como en la compu; el pausado pregunta antes de sumarlo", async () => {
    vi.mocked(api.productosPausados).mockResolvedValue({
      sucursal: { id: 3, nombre: "Centro" },
      pausados: [{ productoId: 2, nombre: "Cuarto de pollo", desde: "2026-12-02T12:00:00Z", por: "ana" }],
    });
    await montar();
    expect(botonFila("Fanta 2 L")).toBeDisabled();
    expect(within(fila("Fanta 2 L")).getByText("Agotado")).toBeInTheDocument();
    expect(within(fila("Coca 2 L")).getByText("2 disp.")).toBeInTheDocument();
    expect(within(fila("Cuarto de pollo")).getByText("Pausado")).toBeInTheDocument();
    fireEvent.click(botonFila("Cuarto de pollo"));
    expect(carrito.agregar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Sí, venderlo" }));
    expect(carrito.agregar).toHaveBeenCalledWith(CUARTO);
    // Y el chip «Pausados (1)» filtra la lista, como en la compu.
    fireEvent.click(screen.getByRole("button", { name: "Pausados (1)" }));
    expect(columnas()).toEqual([["Pollos", ["Cuarto de pollo"]]]);
  });

  it("un producto con toppings dice «Incluye 2 toppings» y tocarlo abre su hoja, como en la compu", async () => {
    const toppings: CatalogoAgregados = {
      activo: true,
      grupos: [
        {
          id: 7,
          nombre: "Toppings",
          incluidos: 2,
          precioExtra: null,
          maximo: null,
          opciones: [
            { productoId: 31, nombre: "Chubi", precio: 5, icono: null },
            { productoId: 32, nombre: "Oreo", precio: 5, icono: null },
          ],
        },
      ],
      productos: [{ productoId: 1, grupos: [{ grupoId: 7, incluidos: 2 }] }],
    };
    carrito = carritoCon();
    render(
      <MemoryRouter>
        <PantallaVenta
          productos={TODOS}
          categorias={CATEGORIAS}
          carrito={carrito}
          onCobrar={() => {}}
          sucursalId={3}
          catalogoAgregados={toppings}
        />
      </MemoryRouter>,
    );
    await act(async () => {});
    expect(within(fila("Pollo entero")).getByText("Incluye 2 toppings")).toBeInTheDocument();
    expect(within(fila("Cuarto de pollo")).queryByText(/Incluye/)).not.toBeInTheDocument();
    fireEvent.click(botonFila("Pollo entero"));
    const hoja = screen.getByRole("dialog", { name: /Toppings de Pollo entero/ });
    fireEvent.click(within(hoja).getByRole("button", { name: "Agregar Oreo" }));
    fireEvent.click(within(hoja).getByRole("button", { name: "Agregar al pedido" }));
    expect(carrito.agregar).toHaveBeenCalledWith(ENTERO, expect.anything());
  });

  it("con el permiso de pausar, el «⋯» de cada fila, más grande para el dedo", async () => {
    sesion.permisos = ["productos.pausar"];
    await montar();
    const menu = screen.getByRole("button", { name: "Pausar Pollo entero" });
    expect(menu.className).toContain("h-12");
    fireEvent.click(menu);
    expect(await screen.findByRole("dialog", { name: "Pausar producto" })).toBeInTheDocument();
  });

  it("deslizar con el dedo scrollea: moverse antes de mantener presionado no levanta la fila; mantener presionado sí", async () => {
    await montar();
    vi.useFakeTimers();
    try {
      fireEvent.pointerDown(botonFila("Pollo entero"), { pointerType: "touch", button: 0, clientX: 10, clientY: 100 });
      // El dedo baja enseguida: es el scroll de la lista, no un arrastre.
      act(() => {
        window.dispatchEvent(new MouseEvent("pointermove", { clientX: 10, clientY: 60 }));
      });
      act(() => vi.advanceTimersByTime(600));
      expect(levantada("Pollo entero")).toBe(false);
      // Y el gesto queda para el navegador: la fila no le saca el scroll.
      expect(fila("Pollo entero").style.touchAction).toBe("");
      act(() => {
        window.dispatchEvent(new MouseEvent("pointerup"));
      });

      fireEvent.pointerDown(botonFila("Pollo entero"), { pointerType: "touch", button: 0, clientX: 10, clientY: 100 });
      act(() => vi.advanceTimersByTime(500));
      expect(levantada("Pollo entero")).toBe(true);
      act(() => {
        window.dispatchEvent(new MouseEvent("pointerup"));
      });
    } finally {
      vi.useRealTimers();
    }
    expect(levantada("Pollo entero")).toBe(false);
    expect(carrito.agregar).not.toHaveBeenCalled();
  });

  it("con «Tarjetas», en el celular las tarjetas de siempre", async () => {
    sesion.pos = { vista: "TARJETAS" };
    await montar();
    expect(screen.queryAllByRole("region")).toEqual([]);
    expect(screen.getByRole("heading", { name: "Pollo entero" }).closest("li")).toHaveAttribute("data-arrastre-id", "1");
  });

  it("desde 768 px, la fila de siempre: la cantidad al lado del precio", async () => {
    sesion.ancho = 768;
    await montar({ lineas: [{ producto: ENTERO, cantidad: 2, enMesa: 2, nota: "" }] });
    const entero = fila("Pollo entero");
    expect(entero.firstElementChild!.className).toContain("min-h-11");
    const precio = within(entero).getByText("Bs 21,00", { exact: false });
    const cantidad = within(entero).getByRole("button", { name: "Uno menos de Pollo entero" }).parentElement!;
    expect(cantidad.parentElement).toBe(precio.parentElement);
    expect(cantidad.className).toContain("h-9");
  });
});

describe("dónde las columnas no se usan", () => {
  it("de 768 px para arriba, sí", async () => {
    sesion.pos = { vista: "COLUMNAS" };
    sesion.ancho = 768;
    await montar();
    expect(columnas().length).toBeGreaterThan(0);
  });

  it("modificando una venta ya cobrada: la vista de quien modifica (18-nov), con el pie de la modificación", async () => {
    // Hasta el 18-nov volvía a las tarjetas de fábrica: con «Columnas por
    // categoría», la cajera modificaba en otra pantalla que la de vender.
    sesion.pos = { vista: "COLUMNAS", iconos: false, filtros: false, ordenCategorias: [3], cobro: "EN_VENTA" };
    await montar({
      lineas: [{ producto: ENTERO, cantidad: 1, enMesa: 1, nota: "" }],
      modificacion: { titulo: "Cambio de V-000012", resumen: null, etiqueta: "Continuar", vacio: "Sin nada" },
      // Aunque llegara el cobro en la misma pantalla, al modificar no va: el pie es el del cambio.
      cobro: { total: 21, formasPago: [], onConfirmar: vi.fn(), enviando: false, error: "" },
    });
    expect(columnas().map(([n]) => n)).toEqual(["Extras", "Pollos", "Bebidas", "Otros"]);
    expect(chips()).toEqual([]);
    expect(within(fila("Pollo entero")).queryByText("PE")).not.toBeInTheDocument();
    expect(screen.getByText("Cambio de V-000012")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continuar" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Confirmar/ })).not.toBeInTheDocument();
  });

  it("la farmacia: su catálogo de siempre, diga lo que diga", async () => {
    sesion.rubro = "FARMACIA";
    sesion.pos = { vista: "COLUMNAS", filtros: false };
    await montar();
    expect(screen.getByText("catálogo de la farmacia")).toBeInTheDocument();
    expect(screen.queryAllByRole("region")).toEqual([]);
  });
});
