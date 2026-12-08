import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ConfigRecetas } from "../../types";

/**
 * Configuración › Inventario y stock › «Recetas y costo por plato» (27-nov).
 *
 * El interruptor de todo lo de las recetas, apagado de fábrica. Prendido, suma
 * cuatro ajustes. Cada cambio se guarda al tocarlo (el % al salir del campo) y
 * la sesión se entera en el acto.
 */

const sesion = vi.hoisted(() => ({ fijarRecetas: vi.fn() }));

vi.mock("../../store/AuthContext", () => ({
  useAuth: () => ({ fijarRecetas: sesion.fijarRecetas }),
}));

vi.mock("../../lib/api", () => ({
  api: {
    configRecetas: vi.fn(),
    cambiarConfigRecetas: vi.fn(),
  },
}));

import { api } from "../../lib/api";
import TarjetaRecetas from "./TarjetaRecetas";

const DE_FABRICA: ConfigRecetas = {
  activas: false,
  avisoPct: 2,
  costoInsumo: "ULTIMA",
  elegirPresa: false,
  puroDoble: true,
  sePuede: true,
};
const PRENDIDAS: ConfigRecetas = { ...DE_FABRICA, activas: true };

/** Lo que tiene guardado el backend: el GET lo lee y el PATCH lo cambia y lo devuelve entero. */
let guardada: ConfigRecetas = DE_FABRICA;

beforeEach(() => {
  vi.clearAllMocks();
  guardada = DE_FABRICA;
  vi.mocked(api.configRecetas).mockImplementation(async () => guardada);
  vi.mocked(api.cambiarConfigRecetas).mockImplementation(async (cambio) => {
    // El PATCH manda las bolsas sin nombre y el GET las devuelve con él.
    const { bolsas, ...resto } = cambio;
    guardada = {
      ...guardada,
      ...resto,
      ...(bolsas ? { bolsas: bolsas.map((b) => ({ ...b, nombre: `Bolsa ${b.insumoId}` })) } : {}),
    };
    return guardada;
  });
});

/** Monta la tarjeta y la abre (cerrada sólo muestra el título y el estado). */
async function abrir() {
  render(
    <MemoryRouter>
      <TarjetaRecetas />
    </MemoryRouter>,
  );
  const cabecera = await screen.findByRole("button", { name: /Recetas y costo por plato/ });
  await waitFor(() => expect(cabecera).toHaveTextContent(/Prendido|Apagado/));
  fireEvent.click(cabecera);
  return cabecera;
}

describe("apagadas (de fábrica)", () => {
  it("la cabecera dice «Apagado», y adentro sólo el interruptor con lo que hace", async () => {
    const cabecera = await abrir();
    expect(cabecera).toHaveTextContent("Apagado");
    const interruptor = screen.getByRole("switch", { name: "Recetas y costo por plato" });
    expect(interruptor).toHaveAttribute("aria-checked", "false");
    expect(
      screen.getByText(
        "Cada plato lleva su receta de insumos: el sistema le calcula el costo y la venta descuenta los insumos. Los artículos que ya tenés siguen igual hasta que les armes la receta.",
      ),
    ).toBeInTheDocument();
    // Los ajustes de las recetas no se ven hasta prenderlas.
    expect(screen.queryByRole("group", { name: "Cómo funcionan las recetas" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Avisarme cuando el costo/)).not.toBeInTheDocument();
  });

  it("prenderlas las guarda, avisa a la sesión y muestra los cuatro ajustes", async () => {
    await abrir();
    fireEvent.click(screen.getByRole("switch", { name: "Recetas y costo por plato" }));
    await waitFor(() => expect(api.cambiarConfigRecetas).toHaveBeenCalledWith({ activas: true }));
    expect(sesion.fijarRecetas).toHaveBeenCalledWith({ activas: true, elegirPresa: false, puroDoble: true });

    const ajustes = await screen.findByRole("group", { name: "Cómo funcionan las recetas" });
    expect(within(ajustes).getByRole("textbox", { name: "Avisarme cuando el costo de un plato cambie" })).toHaveValue("2");
    expect(within(ajustes).getByText("% o más")).toBeInTheDocument();
    expect(within(ajustes).getByRole("radio", { name: "La última compra" })).toHaveAttribute("aria-checked", "true");
    expect(within(ajustes).getByRole("radio", { name: "El promedio de las últimas 3" })).toHaveAttribute("aria-checked", "false");
    // Punto de venta rápido (1-dic): el nombre dice cuándo pregunta, y el detalle,
    // que apagado la presa igual se marca a pedido desde el botón de la línea.
    expect(within(ajustes).getByRole("switch", { name: "Preguntar la presa al tocar el plato" })).toHaveAttribute("aria-checked", "false");
    expect(
      within(ajustes).getByText(
        "Prendido: cada plato de 1 o 2 presas abre la hoja para elegir cuál salió (un toque más por venta). Apagado, lo más rápido: el plato entra con un toque y la presa se marca sólo si el cliente pide una, desde el botón «Presa y guarnición» del pedido.",
      ),
    ).toBeInTheDocument();
    expect(within(ajustes).queryByText(/Elegir la presa al vender/)).not.toBeInTheDocument();
    expect(within(ajustes).getByRole("radio", { name: "Descuenta doble porción" })).toHaveAttribute("aria-checked", "true");
    expect(within(ajustes).getByRole("radio", { name: "Descuenta la misma porción" })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("button", { name: /Recetas y costo por plato/ })).toHaveTextContent("Prendido");
  });
});

describe("prendidas: cada ajuste se guarda al tocarlo", () => {
  beforeEach(() => {
    guardada = PRENDIDAS;
  });

  it("el % se guarda al salir del campo, con coma también", async () => {
    await abrir();
    const campo = screen.getByRole("textbox", { name: "Avisarme cuando el costo de un plato cambie" });
    fireEvent.change(campo, { target: { value: "3,5" } });
    expect(api.cambiarConfigRecetas).not.toHaveBeenCalled();
    fireEvent.blur(campo);
    await waitFor(() => expect(api.cambiarConfigRecetas).toHaveBeenCalledWith({ avisoPct: 3.5 }));
  });

  it("el mismo % no se vuelve a mandar; uno fuera de 0 a 100 avisa y vuelve a lo guardado", async () => {
    await abrir();
    const campo = screen.getByRole("textbox", { name: "Avisarme cuando el costo de un plato cambie" });
    fireEvent.change(campo, { target: { value: "2" } });
    fireEvent.blur(campo);
    // Vacío vuelve a lo guardado, sin error.
    fireEvent.change(campo, { target: { value: "" } });
    fireEvent.blur(campo);
    expect(campo).toHaveValue("2");
    expect(screen.queryByText("El aviso va de 0 a 100 %.")).not.toBeInTheDocument();
    fireEvent.change(campo, { target: { value: "150" } });
    fireEvent.blur(campo);
    expect(await screen.findByText("El aviso va de 0 a 100 %.")).toBeInTheDocument();
    expect(campo).toHaveValue("2");
    expect(api.cambiarConfigRecetas).not.toHaveBeenCalled();
  });

  it("el costo de cada insumo: el promedio de las últimas 3", async () => {
    await abrir();
    fireEvent.click(screen.getByRole("radio", { name: "El promedio de las últimas 3" }));
    await waitFor(() => expect(api.cambiarConfigRecetas).toHaveBeenCalledWith({ costoInsumo: "PROMEDIO3" }));
    expect(await screen.findByRole("radio", { name: "El promedio de las últimas 3" })).toHaveAttribute("aria-checked", "true");
    // Tocar el que ya está elegido no manda nada.
    vi.mocked(api.cambiarConfigRecetas).mockClear();
    fireEvent.click(screen.getByRole("radio", { name: "El promedio de las últimas 3" }));
    expect(api.cambiarConfigRecetas).not.toHaveBeenCalled();
  });

  it("preguntar la presa al tocar el plato llega a la sesión (lo lee el punto de venta)", async () => {
    await abrir();
    fireEvent.click(screen.getByRole("switch", { name: "Preguntar la presa al tocar el plato" }));
    await waitFor(() => expect(api.cambiarConfigRecetas).toHaveBeenCalledWith({ elegirPresa: true }));
    expect(sesion.fijarRecetas).toHaveBeenLastCalledWith({ activas: true, elegirPresa: true, puroDoble: true });
  });

  it("«puro» que descuenta la misma porción", async () => {
    await abrir();
    fireEvent.click(screen.getByRole("radio", { name: "Descuenta la misma porción" }));
    await waitFor(() => expect(api.cambiarConfigRecetas).toHaveBeenCalledWith({ puroDoble: false }));
    expect(sesion.fijarRecetas).toHaveBeenLastCalledWith({ activas: true, elegirPresa: false, puroDoble: false });
  });

  it("apagarlas avisa que no se borra nada y la sesión se entera", async () => {
    await abrir();
    expect(screen.getByText(/Apagarlas no borra nada: quedan guardadas/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("switch", { name: "Recetas y costo por plato" }));
    await waitFor(() => expect(api.cambiarConfigRecetas).toHaveBeenCalledWith({ activas: false }));
    expect(sesion.fijarRecetas).toHaveBeenLastCalledWith({ activas: false, elegirPresa: false, puroDoble: true });
    await waitFor(() => expect(screen.queryByRole("group", { name: "Cómo funcionan las recetas" })).not.toBeInTheDocument());
  });

  it("si el backend lo rechaza, dice por qué y no cambia nada", async () => {
    vi.mocked(api.cambiarConfigRecetas).mockRejectedValue(new Error("No se pudo guardar el ajuste"));
    await abrir();
    const campo = screen.getByRole("textbox", { name: "Avisarme cuando el costo de un plato cambie" });
    fireEvent.change(campo, { target: { value: "5" } });
    await act(async () => fireEvent.blur(campo));
    expect(await screen.findByText("No se pudo guardar el ajuste")).toBeInTheDocument();
    expect(campo).toHaveValue("2");
    expect(sesion.fijarRecetas).not.toHaveBeenCalled();
  });
});

it("un backend anterior, sin el ajuste (404), no dibuja la tarjeta: la pantalla queda como antes", async () => {
  vi.mocked(api.configRecetas).mockRejectedValue(Object.assign(new Error("Cannot GET /recetas-plato/config"), { status: 404 }));
  render(
    <MemoryRouter>
      <TarjetaRecetas />
    </MemoryRouter>,
  );
  await waitFor(() => expect(api.configRecetas).toHaveBeenCalled());
  await act(async () => {});
  expect(screen.queryByRole("button", { name: /Recetas y costo por plato/ })).not.toBeInTheDocument();
  expect(screen.queryByText(/Cannot GET/)).not.toBeInTheDocument();
});

it("otro error al cargar sí se dice, con «Reintentar»", async () => {
  vi.mocked(api.configRecetas).mockRejectedValueOnce(new Error("Sin conexión"));
  await abrirSinEstado();
  expect(screen.getByText("Sin conexión")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
  expect(await screen.findByRole("switch", { name: "Recetas y costo por plato" })).toBeInTheDocument();
});

/** Como `abrir`, para cuando la cabecera no llega a tener estado (falló la carga). */
async function abrirSinEstado() {
  render(
    <MemoryRouter>
      <TarjetaRecetas />
    </MemoryRouter>,
  );
  await waitFor(() => expect(api.configRecetas).toHaveBeenCalled());
  await act(async () => {});
  fireEvent.click(screen.getByRole("button", { name: /Recetas y costo por plato/ }));
}

describe("«Preparaciones y producción» (29-nov)", () => {
  // Desde el 1-dic dice también que sirve para repartir lo comprado (los 30
  // pollos en brasa y broaster): el dueño lo buscaba y no sabía que era esto.
  const PRODUCCION =
    "Para lo que dejás listo antes de vender (pollo marinado, llajua, silpancho empanizado) o para repartir lo que comprás: de 30 pollos, 15 a la brasa y 15 broaster. Lo preparás con tus insumos, el sistema descuenta lo que usaste y los platos gastan lo preparado, cada uno el suyo. Suma «Producción» al menú de Inventario.";

  it("con las recetas prendidas, un ajuste más, apagado de fábrica; prenderlo llega a la sesión", async () => {
    guardada = { ...PRENDIDAS, produccion: false };
    await abrir();
    const interruptor = screen.getByRole("switch", { name: "Preparaciones y producción" });
    expect(interruptor).toHaveAttribute("aria-checked", "false");
    expect(screen.getByText(PRODUCCION)).toBeInTheDocument();

    fireEvent.click(interruptor);
    await waitFor(() => expect(api.cambiarConfigRecetas).toHaveBeenCalledWith({ produccion: true }));
    expect(sesion.fijarRecetas).toHaveBeenLastCalledWith({ activas: true, elegirPresa: false, puroDoble: true, produccion: true });
    expect(await screen.findByRole("switch", { name: "Preparaciones y producción" })).toHaveAttribute("aria-checked", "true");
  });

  it("con las recetas apagadas no se ve (vive dentro de sus ajustes)", async () => {
    guardada = { ...DE_FABRICA, produccion: false };
    await abrir();
    expect(screen.queryByRole("switch", { name: "Preparaciones y producción" })).not.toBeInTheDocument();
  });

  it("un backend que no conoce el ajuste no lo manda: la tarjeta queda como antes", async () => {
    guardada = PRENDIDAS;
    await abrir();
    expect(screen.queryByRole("switch", { name: "Preparaciones y producción" })).not.toBeInTheDocument();
    // Y la sesión no recibe un dato que no llegó.
    fireEvent.click(screen.getByRole("switch", { name: "Preguntar la presa al tocar el plato" }));
    await waitFor(() => expect(sesion.fijarRecetas).toHaveBeenCalled());
    expect(sesion.fijarRecetas.mock.lastCall?.[0]).not.toHaveProperty("produccion");
  });
});

it("fuera del restaurante (si la pantalla se abriera) dice que es sólo para restaurantes", async () => {
  guardada = { ...DE_FABRICA, sePuede: false };
  await abrir();
  expect(screen.getByText("Las recetas por plato son sólo para restaurantes.")).toBeInTheDocument();
  expect(screen.queryByRole("switch")).not.toBeInTheDocument();
});

describe("«Bolsa para llevar» (8-dic)", () => {
  it("un backend que no la conoce no la muestra", async () => {
    guardada = PRENDIDAS;
    await abrir();
    expect(screen.queryByRole("switch", { name: "Una sola bolsa por pedido" })).not.toBeInTheDocument();
  });

  it("viene apagada con la lista vacia y apagarla lo guardado manda []", async () => {
    guardada = { ...PRENDIDAS, bolsas: [] };
    await abrir();
    expect(screen.getByRole("switch", { name: "Una sola bolsa por pedido" })).toHaveAttribute("aria-checked", "false");
  });

  it("apagar una lista guardada manda bolsas: []", async () => {
    guardada = { ...PRENDIDAS, bolsas: [{ insumoId: 1, nombre: "Bolsa chica", hasta: 1 }] };
    await abrir();
    fireEvent.click(screen.getByRole("switch", { name: "Una sola bolsa por pedido" }));
    await waitFor(() => expect(api.cambiarConfigRecetas).toHaveBeenCalledWith({ bolsas: [] }));
  });

  it("si el backend rechaza la lista, muestra el aviso de siempre", async () => {
    guardada = { ...PRENDIDAS, bolsas: [{ insumoId: 1, nombre: "Bolsa chica", hasta: 1 }] };
    vi.mocked(api.cambiarConfigRecetas).mockRejectedValueOnce(new Error("Esa bolsa ya está en la lista."));
    await abrir();
    fireEvent.click(screen.getByText("Guardar bolsas"));
    expect(await screen.findByText("Esa bolsa ya está en la lista.")).toBeInTheDocument();
  });
});
