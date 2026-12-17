import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SesionNegocio } from "../../types";
import { guardarOrden, leerOrden } from "../pos/ordenPos";
import { Catalogo, PantallaPedido } from "./Catalogo";
import { usarNegocio } from "./store";
import type { ProductoBillar } from "./tipos";

/**
 * Acomodar productos y categorías al cargar a una mesa (Kevin, 17-dic): con el
 * mismo arrastre del Punto de venta y el mismo orden, y sin que soltar algo lo
 * cargue a la cuenta.
 */

vi.setConfig({ testTimeout: 30_000 });

const servidor = vi.hoisted(() => ({
  categorias: vi.fn(),
  delNegocio: vi.fn(),
  mia: vi.fn(),
}));
/** La sesión: una sola para toda la pantalla, como en la app. */
const sesion = vi.hoisted(() => ({
  negocio: null as unknown,
  permisos: [] as string[],
  oyentes: new Set<() => void>(),
  fijarPos(pos: unknown) {
    this.negocio = { alias: "billar-orden", tipoNegocio: "BILLAR", pos };
    this.oyentes.forEach((avisar) => avisar());
  },
}));

vi.mock("../../lib/api", async (original) => {
  const real = await original<typeof import("../../lib/api")>();
  return {
    ...real,
    api: {
      ...real.api,
      getCategorias: servidor.categorias,
      guardarConfigPos: servidor.delNegocio,
      guardarMiConfigPos: servidor.mia,
    },
  };
});

vi.mock("../../store/AuthContext", async () => {
  const { useSyncExternalStore } = await import("react");
  const suscribir = (avisar: () => void) => {
    sesion.oyentes.add(avisar);
    return () => void sesion.oyentes.delete(avisar);
  };
  return {
    useAuth: () => ({
      negocio: useSyncExternalStore(suscribir, () => sesion.negocio) as SesionNegocio,
      usuario: { username: "kevin", permisos: sesion.permisos },
      fijarConfigPos: (pos: unknown) => sesion.fijarPos(pos),
    }),
  };
});

const producto = (id: number, nombre: string, categoria: string, stock: number | null = 10): ProductoBillar => ({
  id,
  nombre,
  categoria,
  precio: 10,
  stock,
});

const PRODUCTOS = [
  producto(1, "AGUA", "Bebidas"),
  producto(2, "BLACK", "Bebidas"),
  producto(3, "CORONA", "Cervezas"),
  producto(4, "ENCENDEDOR", "Sin categoría"),
  producto(5, "HILLS", "Cigarro", 0),
];
const CATEGORIAS = [
  { id: 10, nombre: "Accesorios", activo: true },
  { id: 11, nombre: "Bebidas", activo: true },
  { id: 12, nombre: "Cervezas", activo: true },
  { id: 13, nombre: "Cigarro", activo: true },
];

const agregar = vi.fn();
const elementoDeSiempre = document.elementFromPoint;

async function montar() {
  render(
    <PantallaPedido
      catalogo={<Catalogo productos={PRODUCTOS} carrito={new Map()} onAgregar={agregar} />}
      pedido={null}
      cantidad={0}
      total={0}
    />,
  );
  await act(async () => {});
}

const tarjeta = (nombre: string) => screen.getByRole("button", { name: new RegExp(`^${nombre},`) });
const tarjetas = () =>
  screen
    .getAllByRole("button")
    .map((b) => b.getAttribute("aria-label") ?? "")
    .filter((t) => t.includes(", Bs"))
    .map((t) => t.split(",")[0]);
const chip = (nombre: string) => screen.getByRole("button", { name: nombre });
const chips = () => screen.getAllByRole("button").filter((b) => b.hasAttribute("aria-pressed")).map((b) => b.textContent);

/** Con el mouse: apretar sobre `desde`, llevarlo encima de `hasta` y soltar. El click llega igual, como en el navegador. */
async function llevar(desde: HTMLElement, hasta: HTMLElement) {
  document.elementFromPoint = vi.fn(() => hasta);
  fireEvent.pointerDown(desde, { pointerType: "mouse", button: 0, clientX: 10, clientY: 10 });
  act(() => void window.dispatchEvent(new MouseEvent("pointermove", { clientX: 200, clientY: 10 })));
  await act(async () => void window.dispatchEvent(new MouseEvent("pointerup")));
  fireEvent.click(desde);
}

beforeEach(() => {
  localStorage.clear();
  sesion.fijarPos({ ordenCategorias: [] });
  sesion.permisos = ["negocio.configurar"];
  servidor.categorias.mockReset().mockResolvedValue(CATEGORIAS);
  servidor.delNegocio.mockReset().mockImplementation(async (c: object) => c);
  servidor.mia.mockReset().mockImplementation(async (c: object) => ({ config: c, propios: ["ordenCategorias"] }));
  agregar.mockReset();
  usarNegocio("otro");
  usarNegocio("billar-orden");
});
afterEach(() => {
  document.elementFromPoint = elementoDeSiempre;
});

describe("los productos", () => {
  it("se acomodan arrastrando, se guardan en el orden del Punto de venta y no se cargan a la mesa", async () => {
    await montar();
    expect(tarjetas()).toEqual(["AGUA", "BLACK", "CORONA", "ENCENDEDOR", "HILLS"]);

    await llevar(tarjeta("ENCENDEDOR"), tarjeta("AGUA"));

    expect(tarjetas()).toEqual(["ENCENDEDOR", "AGUA", "BLACK", "CORONA", "HILLS"]);
    expect(leerOrden("billar-orden", "kevin")).toEqual([4, 1, 2, 3, 5]);
    expect(agregar).not.toHaveBeenCalled();
  });

  it("un toque sigue cargando", async () => {
    await montar();
    fireEvent.click(tarjeta("AGUA"));
    expect(agregar).toHaveBeenCalledExactlyOnceWith(1);
  });

  it("salen como se acomodaron en el Punto de venta, y lo que acá no está conserva su lugar al guardar", async () => {
    // El 99 se vende en el Punto de venta y no en esta lista.
    guardarOrden("billar-orden", "kevin", [3, 99, 1, 2, 4, 5]);
    await montar();
    expect(tarjetas()).toEqual(["CORONA", "AGUA", "BLACK", "ENCENDEDOR", "HILLS"]);

    await llevar(tarjeta("BLACK"), tarjeta("CORONA"));
    expect(leerOrden("billar-orden", "kevin")).toEqual([2, 99, 3, 1, 4, 5]);
  });
});

describe("las categorías", () => {
  it("sin acomodar, las de siempre: cervezas primero y lo sin categoría al final", async () => {
    await montar();
    expect(chips()).toEqual(["Todos", "Cervezas", "Bebidas", "Cigarro", "Sin categoría"]);
  });

  it("el dueño las acomoda para todo el negocio, con las que hoy están vacías; soltar no filtra", async () => {
    await montar();
    await llevar(chip("Cigarro"), chip("Cervezas"));

    expect(chips()).toEqual(["Todos", "Cigarro", "Cervezas", "Bebidas", "Sin categoría"]);
    // Accesorios (10) no tiene productos: se guarda igual y conserva su lugar, el tercero.
    expect(servidor.delNegocio).toHaveBeenCalledExactlyOnceWith({ ordenCategorias: [13, 12, 10, 11] });
    expect(servidor.mia).not.toHaveBeenCalled();
    expect(chip("Todos")).toHaveAttribute("aria-pressed", "true");
  });

  it("el cajero, sólo para él", async () => {
    sesion.permisos = [];
    await montar();
    await llevar(chip("Bebidas"), chip("Cervezas"));
    expect(servidor.mia).toHaveBeenCalledOnce();
    expect(servidor.delNegocio).not.toHaveBeenCalled();
  });

  it("toman el orden elegido en el Punto de venta", async () => {
    sesion.fijarPos({ ordenCategorias: [13, 10, 11, 12] });
    await montar();
    expect(chips()).toEqual(["Todos", "Cigarro", "Bebidas", "Cervezas", "Sin categoría"]);
  });

  it("si el servidor no guarda, vuelven a como estaban y lo dice", async () => {
    servidor.delNegocio.mockRejectedValue(new Error("sin red"));
    await montar();
    await llevar(chip("Cigarro"), chip("Cervezas"));
    expect(servidor.delNegocio).toHaveBeenCalledOnce();
    expect(chips()).toEqual(["Todos", "Cervezas", "Bebidas", "Cigarro", "Sin categoría"]);
    expect(screen.getByRole("alert")).toHaveTextContent("No se pudo guardar el orden");
  });

  it("si la lista de categorías no llega, se ven y filtran igual", async () => {
    servidor.categorias.mockRejectedValue(new Error("sin red"));
    await montar();
    expect(chips()).toEqual(["Todos", "Cervezas", "Bebidas", "Cigarro", "Sin categoría"]);
    fireEvent.click(chip("Bebidas"));
    expect(tarjetas()).toEqual(["AGUA", "BLACK"]);
  });
});
