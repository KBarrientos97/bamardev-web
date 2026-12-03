import type { ReactNode } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Producto } from "../../types";

/**
 * El encabezado del punto de venta en el teléfono (2-dic). Probando desde su
 * celular, el dueño vio que ocupaba casi media pantalla: el título repetido (la
 * barra de arriba ya dice «Punto de venta») y los botones en dos o tres
 * renglones. Debajo de 640 px: sin el título a la vista, la sucursal y la caja
 * en un renglón, y los botones en UNA fila de casilleros iguales (el ícono
 * arriba y la palabra abajo). Desde 640 px, el de siempre.
 *
 * El POS de verdad con la venta de mentira (sólo dibuja el encabezado) y el
 * servidor de mentira.
 */

const sesion = vi.hoisted(() => ({
  ancho: 390,
  features: [] as string[],
  /** Los ajustes del punto de venta (`config_pos`): el engranaje. */
  conAjustes: true,
}));

vi.mock("../../store/AuthContext", async () => {
  const { permisosDe } = await import("../../test/sesiones");
  return {
    useAuth: () => ({
      negocio: { id: 1, nombre: "Prueba", alias: "prueba", tipoNegocio: "RESTAURANTE", features: sesion.features },
      usuario: { id: 1, username: "dueno", rol: "ADMIN", ...permisosDe("ADMIN") },
      rubro: "RESTAURANTE",
      incluye: (f: string) => sesion.features.includes(f),
      puede: (s: string) => s === "config_pos" && sesion.conAjustes,
      cupo: undefined,
      licencia: null,
      actualizarCupo: vi.fn(),
      refrescarCupo: vi.fn(async () => {}),
    }),
  };
});

vi.mock("../../lib/api", () => ({
  ApiError: class ApiError extends Error {},
  api: {
    cajaActual: vi.fn(async () => ({
      caja: { id: 1, almacenId: 1, almacen: "Centro", fechaApertura: "2026-12-02T12:00:00.000Z", montoApertura: 100 },
    })),
    getProductos: vi.fn(async () => []),
    getCategorias: vi.fn(async () => []),
    getFormasPago: vi.fn(async () => []),
    getRepartidores: vi.fn(async () => []),
    mesasPorCobrar: vi.fn(async () => []),
    entregasMesero: vi.fn(async () => null),
    crearVenta: vi.fn(),
    productosPausados: vi.fn(async () => ({ sucursal: { id: 1, nombre: "Centro" }, pausados: [] })),
  },
}));

vi.mock("../../lib/apiMonedero", () => ({
  apiMonedero: { paquetesCreditos: vi.fn(), comprarCreditos: vi.fn(), compraCreditos: vi.fn(), monedero: vi.fn() },
}));
vi.mock("../../lib/agenda/apiConfigAgenda", () => ({ apiConfigAgenda: { recursos: vi.fn(async () => []) } }));
vi.mock("../../lib/agenda/apiAgenda", () => ({
  apiAgenda: { hoy: vi.fn(async () => ({ citas: [] })), carrito: vi.fn() },
  mensajeDe: (_e: unknown, d: string) => d,
}));
vi.mock("../../lib/pedidosWeb/apiPrivada", () => ({
  apiPedidosWeb: { contador: vi.fn(async () => ({ nuevos: 0, masViejoEn: null })) },
}));
vi.mock("./PantallaHistorial", () => ({ default: () => <p>ventas del turno</p> }));
vi.mock("./PantallaCierre", () => ({ default: () => <p>cierre de caja</p>, CierreOk: () => null }));
// La venta: sólo el encabezado, que es lo que se prueba.
vi.mock("./PantallaVenta", () => ({
  default: (props: { cabecera?: ReactNode }) => <div>{props.cabecera}</div>,
}));
// «Publicar en tu sitio» es un diálogo (se dibuja en el <body>): acá, sólo si se abrió.
vi.mock("./PublicarEnSitio", () => ({
  default: (p: { abierto: boolean }) => (p.abierto ? <p>publicar en el sitio</p> : null),
}));

import { api } from "../../lib/api";
import Pos from "./Pos";

/** Un elaborado que ya está en el carrito (la sesión del navegador lo guarda). */
const BRASA = {
  id: 1,
  nombre: "Brasa cuarto",
  precio: 25,
  tipoProducto: "SERVICIO",
  stockTotal: 0,
  habilitado: true,
  componentes: [],
} as unknown as Producto;

/** Los botones del encabezado, por su nombre entero (el que oye el lector de pantalla). */
const BOTONES = ["Publicar en tu sitio", "Delivery", "Para recoger", "Ventas", "Cerrar caja", "Ajustes del punto de venta"];

async function montar() {
  render(
    <MemoryRouter initialEntries={["/pos"]}>
      <Routes>
        <Route path="/pos" element={<Pos />} />
        <Route path="/configuracion/punto-de-venta" element={<p>ajustes del negocio</p>} />
      </Routes>
    </MemoryRouter>,
  );
  await act(async () => {});
  await act(async () => {});
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  localStorage.clear();
  sesion.ancho = 390;
  sesion.features = ["pos", "caja", "delivery", "recoger", "sitio_web"];
  sesion.conAjustes = true;
  // «Desde» (`min-width`) y su contrario exacto (`not all and (min-width: …)`, el teléfono), con el ancho de `sesion`.
  vi.stubGlobal("matchMedia", (q: string) => {
    const desde = sesion.ancho >= Number(/min-width:\s*(\d+)px/.exec(q)?.[1] ?? Infinity);
    return {
      matches: q.startsWith("not all and ") ? !desde : desde,
      addEventListener: () => {},
      removeEventListener: () => {},
    };
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  // `clearAllMocks` no borra lo que devuelve un mock: la mesa no queda esperando en los demás casos.
  vi.mocked(api.mesasPorCobrar).mockResolvedValue([]);
});

describe("en el teléfono (menos de 640 px): el encabezado compacto", () => {
  it("sin el título a la vista (queda para el lector de pantalla); la sucursal y la caja en un renglón, sin cortarse", async () => {
    await montar();
    expect(screen.getByRole("heading", { name: "Punto de venta" })).toHaveClass("sr-only");
    const sucursal = screen.getByText("Centro");
    const caja = screen.getByText(/^Caja abierta .* · Bs\s100,00$/);
    expect(caja.parentElement).toBe(sucursal.parentElement);
    // Si no entra, baja entero al renglón de abajo: nada de «…».
    expect(caja.className).not.toContain("truncate");
    expect(sucursal.parentElement!.className).toContain("flex-wrap");
  });

  it("los botones, en UNA fila de casilleros iguales: el ícono arriba y la palabra abajo; el nombre entero para el lector de pantalla", async () => {
    await montar();
    const botones = BOTONES.map((nombre) => screen.getByRole("button", { name: nombre }));
    const fila = botones[0].parentElement!;
    expect(botones.every((b) => b.parentElement === fila)).toBe(true);
    // Una sola fila: no baja a un segundo renglón; si no entran, se desliza de costado (sin barra con el dedo).
    expect(fila.className.split(" ")).toEqual(expect.arrayContaining(["flex", "overflow-x-auto", "sin-barra"]));
    expect(fila.className).not.toContain("flex-wrap");
    for (const b of botones) {
      // Todos del mismo ancho (parten de 0 y crecen igual, nunca menos de 47 px) y del mismo alto (los estira la fila).
      expect(b.className.split(" ")).toEqual(expect.arrayContaining(["flex-1", "basis-0", "min-w-[47px]", "flex-col"]));
      expect(b.className.split(" ")).not.toContain("min-w-0");
      expect(b.className).not.toMatch(/items-start|self-/);
      expect(b.firstElementChild!.tagName.toLowerCase()).toBe("svg");
      // La palabra puede bajar a un segundo renglón, pero no se corta.
      const palabra = b.lastElementChild!;
      expect(palabra.className).toContain("break-words");
      expect(palabra.className).not.toMatch(/truncate|whitespace-nowrap|line-clamp/);
    }
    // La más larga, abreviada; el engranaje, con su palabra.
    expect(botones.map((b) => b.textContent)).toEqual(["Publicar", "Delivery", "Para recoger", "Ventas", "Cerrar caja", "Ajustes"]);
  });

  it("con siete casilleros (llegó una mesa a cobrar), todos con su ancho mínimo en la misma fila, que se desliza de costado", async () => {
    sesion.features = [...sesion.features, "salon"];
    vi.mocked(api.mesasPorCobrar).mockResolvedValue([
      {
        id: 4,
        codigo: "M4",
        nombre: "Mesa M4",
        zonaCodigo: "salon",
        zonaNombre: "Salón",
        capacidad: 4,
        capacidadTotal: 4,
        unidas: [],
        activa: true,
        estado: "CUENTA",
        meseroId: 7,
        meseroNombre: "Luis",
        comensales: 2,
        consumo: 50,
        propina: 0,
        comandas: [],
      },
    ] as never);
    await montar();
    const nombres = ["Publicar en tu sitio", "Delivery", "Para recoger", "Mesas (1)", "Ventas", "Cerrar caja", "Ajustes del punto de venta"];
    const botones = nombres.map((nombre) => screen.getByRole("button", { name: nombre }));
    const fila = botones[0].parentElement!;
    expect(botones.every((b) => b.parentElement === fila)).toBe(true);
    expect(fila.children).toHaveLength(7);
    // A 360 px no entran los siete con 47 px cada uno (353 > 328): la fila se desliza; la página no.
    expect(fila.className.split(" ")).toEqual(expect.arrayContaining(["overflow-x-auto", "sin-barra"]));
    for (const b of botones) expect(b.className.split(" ")).toContain("min-w-[47px]");
    expect(botones[3]).toHaveTextContent(/^Mesas \(1\)$/);
  });

  it("los que hoy salen apagados siguen apagados: Delivery y Para recoger con el carrito vacío, con el porqué al pasar el mouse", async () => {
    await montar();
    expect(screen.getByRole("button", { name: "Delivery" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Delivery" })).toHaveAttribute(
      "title",
      "Agregá productos para armar el pedido a domicilio",
    );
    expect(screen.getByRole("button", { name: "Para recoger" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Ventas" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Cerrar caja" })).toBeEnabled();
  });

  it("con algo en el carrito se prenden, y «Para recoger» abre el pedido como siempre", async () => {
    sessionStorage.setItem("bamar.carrito.LOCAL", JSON.stringify([{ id: 1, cantidad: 2, enMesa: 0, nota: "" }]));
    vi.mocked(api.getProductos).mockResolvedValue([BRASA]);
    await montar();
    expect(screen.getByRole("button", { name: "Delivery" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Para recoger" }));
    expect(screen.getByLabelText("Nombre del cliente")).toBeInTheDocument();
  });

  it("los que no corresponden no aparecen: sin sitio, delivery, recoger ni ajustes, quedan Ventas y Cerrar caja", async () => {
    sesion.features = ["pos", "caja"];
    sesion.conAjustes = false;
    await montar();
    for (const nombre of ["Publicar en tu sitio", "Delivery", "Para recoger", "Ajustes del punto de venta"]) {
      expect(screen.queryByRole("button", { name: nombre })).not.toBeInTheDocument();
    }
    expect(screen.getByRole("button", { name: "Ventas" }).parentElement).toBe(
      screen.getByRole("button", { name: "Cerrar caja" }).parentElement,
    );
  });

  it("tocarlos hace lo de siempre: «Ventas» abre las del turno", async () => {
    await montar();
    fireEvent.click(screen.getByRole("button", { name: "Ventas" }));
    expect(screen.getByText("ventas del turno")).toBeInTheDocument();
  });

  it("«Publicar» abre su diálogo y «Ajustes» lleva a los del punto de venta", async () => {
    await montar();
    fireEvent.click(screen.getByRole("button", { name: "Publicar en tu sitio" }));
    expect(screen.getByText("publicar en el sitio")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ajustes del punto de venta" }));
    expect(screen.getByText("ajustes del negocio")).toBeInTheDocument();
  });
});

describe("desde 640 px: el encabezado de siempre", () => {
  it.each([640, 1366])("a %i px: el título a la vista con la sucursal, la caja debajo y los botones con su nombre; los ajustes, sólo el ícono", async (ancho) => {
    sesion.ancho = ancho;
    await montar();
    const titulo = screen.getByRole("heading", { name: /Punto de venta/ });
    expect(titulo).not.toHaveClass("sr-only");
    expect(titulo).toHaveTextContent(/^Punto de ventaCentro$/);
    expect(screen.getByText(/^Caja abierta/).className).toContain("truncate");
    const ventas = screen.getByRole("button", { name: "Ventas" });
    expect(ventas.parentElement!.className).toBe("flex flex-wrap items-center gap-1.5");
    expect(ventas.querySelector("span")!.className).toBe("whitespace-nowrap");
    expect(screen.getByRole("button", { name: "Publicar en tu sitio" })).toHaveTextContent(/^Publicar en tu sitio$/);
    expect(screen.getByRole("button", { name: "Ajustes del punto de venta" })).toHaveTextContent(/^$/);
  });
});
