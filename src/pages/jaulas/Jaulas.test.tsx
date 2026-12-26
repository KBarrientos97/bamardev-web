import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Tablero } from "../../lib/jaulas/apiJaulas";

/**
 * El tablero de las jaulas (26-dic-2026): lo que se ve de cada jaula, lo que
 * llega hoy, y los tres caminos que el backend puede cortar —la jaula chica
 * («Meter igual»), la mascota ya retirada (silencio) y cualquier otro error
 * (el mensaje tal cual)—.
 */

const sesion = vi.hoisted(() => ({ permisos: ["jaulas.ver", "jaulas.gestionar"] as string[] }));
vi.mock("../../store/AuthContext", () => ({
  useAuth: () => ({
    usuario: { id: 1, nombre: "Ana Rojas", permisos: sesion.permisos },
    negocio: { id: 38, features: ["agenda", "clientes", "jaulas"] },
    puede: () => false,
  }),
}));
vi.mock("../../lib/agenda/useSucursalAgenda", () => ({
  useSucursalAgenda: () => ({
    sucursalId: 51,
    setSucursalId: () => undefined,
    sucursales: [],
    elegir: false,
    listo: true,
    nombre: "Cementerio General",
  }),
}));
vi.mock("../../lib/jaulas/apiJaulas", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../lib/jaulas/apiJaulas")>();
  return {
    ...real,
    apiJaulas: { tablero: vi.fn(), ingresar: vi.fn(), cambiarEstadia: vi.fn(), mover: vi.fn(), retirar: vi.fn() },
    apiMascotas: { buscar: vi.fn(), delCliente: vi.fn(), crear: vi.fn(), editar: vi.fn() },
  };
});

vi.mock("../../lib/agenda/apiAgenda", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../lib/agenda/apiAgenda")>();
  return { ...real, apiAgenda: { buscarClientes: vi.fn(), crearCliente: vi.fn() } };
});

import { ApiError } from "../../lib/api";
import { apiAgenda } from "../../lib/agenda/apiAgenda";
import { apiJaulas, apiMascotas } from "../../lib/jaulas/apiJaulas";
import Jaulas from "./Jaulas";

const api = vi.mocked(apiJaulas);
const mascotas = vi.mocked(apiMascotas);
const agenda = vi.mocked(apiAgenda);

const tablero = (): Tablero => ({
  ahora: 1766750000000,
  sucursal: { id: 51, nombre: "Cementerio General" },
  jaulas: [
    { id: 1, nombre: "Chica 1", tamano: "CHICO", orden: 0, estadia: null },
    { id: 2, nombre: "Mediana 1", tamano: "MEDIANO", orden: 1, estadia: null },
    {
      id: 3,
      nombre: "Grande 1",
      tamano: "GRANDE",
      orden: 2,
      estadia: {
        id: 10,
        jaulaId: 3,
        estado: "EN_ESPERA",
        notas: "Correa roja",
        citaId: 55,
        ingresoEn: 1766749000000,
        estadoEn: 1766749000000,
        minutos: 16,
        mascota: { id: 7, nombre: "Rocky", especie: "PERRO", tamano: "GRANDE", raza: "Labrador", notas: "Muerde si le tocan las patas" },
        cliente: { id: 12, nombre: "Luis Vaca" },
      },
    },
  ],
  citasHoy: [
    {
      id: 55,
      inicio: 1766748000000,
      estado: "CONFIRMADA",
      cliente: { id: 12, nombre: "Luis Vaca" },
      mascotas: [
        { id: 7, nombre: "Rocky", especie: "PERRO", tamano: "GRANDE", enJaula: "Grande 1", yaPaso: false, sugerida: null },
        { id: 8, nombre: "Toby", especie: "PERRO", tamano: "MEDIANO", enJaula: null, yaPaso: false, sugerida: 2 },
        { id: 9, nombre: "Mishi", especie: "GATO", tamano: "CHICO", enJaula: null, yaPaso: true, sugerida: null },
      ],
    },
    { id: 56, inicio: 1766752000000, estado: "CONFIRMADA", cliente: { id: 13, nombre: "Rosa Pérez" }, mascotas: [] },
  ],
});

async function abrir() {
  render(
    <MemoryRouter>
      <Jaulas />
    </MemoryRouter>,
  );
  await screen.findByText("Rocky", { selector: "p" });
}

const tarjeta = (id: number) => document.querySelector(`li[data-jaula="${id}"]`) as HTMLElement;

beforeEach(() => {
  vi.clearAllMocks();
  sesion.permisos = ["jaulas.ver", "jaulas.gestionar"];
  api.tablero.mockResolvedValue(tablero());
});

describe("el tablero de las jaulas", () => {
  it("cada jaula dice si está libre o quién está, en qué estado, hace cuánto y sus notas", async () => {
    await abrir();
    expect(within(tarjeta(1)).getByText("Libre")).toBeInTheDocument();
    const grande = within(tarjeta(3));
    expect(grande.getByText("Grande")).toBeInTheDocument();
    expect(grande.getByText("Labrador · Grande · Luis Vaca")).toBeInTheDocument();
    expect(grande.getByText("Esperando", { selector: "span" })).toBeInTheDocument();
    expect(grande.getByText("hace 16 min")).toBeInTheDocument();
    expect(grande.getByText("Muerde si le tocan las patas")).toBeInTheDocument();
    expect(grande.getByText("Hoy: Correa roja")).toBeInTheDocument();
    expect(grande.getByText("Perro")).toBeInTheDocument();
    expect(api.tablero).toHaveBeenCalledWith(51);
  });

  it("lo que llega hoy: la que ya está, la que ya se fue, la que falta y el dueño sin mascotas", async () => {
    await abrir();
    const llegan = within(screen.getByRole("region", { name: "Llegan hoy" }));
    expect(llegan.getByText("En Grande 1")).toBeInTheDocument();
    expect(llegan.getByText("Ya se retiró")).toBeInTheDocument();
    expect(llegan.getAllByRole("button", { name: "Meter en jaula" })).toHaveLength(1);
    expect(llegan.getByText("Sin mascotas cargadas")).toBeInTheDocument();
    expect(llegan.getByRole("button", { name: "+ Agregar mascota" })).toBeInTheDocument();
  });

  it("«Meter en jaula» trae la sugerida marcada, manda la cita y ante la jaula chica ofrece «Meter igual»", async () => {
    api.ingresar
      .mockRejectedValueOnce(new ApiError("Toby es mediano y la Chica 1 es chica.", 409, { codigo: "JAULA_CHICA" }))
      .mockResolvedValueOnce(tablero().jaulas[2].estadia!);
    await abrir();
    fireEvent.click(screen.getByRole("button", { name: "Meter en jaula" }));
    const hoja = within(screen.getByRole("dialog", { name: "Meter en jaula" }));
    expect(hoja.getByRole("radio", { name: /Mediana 1/ })).toHaveAttribute("aria-checked", "true");
    // Elige la chica igual: el backend avisa que le queda chica.
    fireEvent.click(hoja.getByRole("radio", { name: /Chica 1/ }));
    fireEvent.click(hoja.getByRole("button", { name: "Meter en jaula" }));
    expect(await hoja.findByText("Toby es mediano y la Chica 1 es chica.")).toBeInTheDocument();
    expect(api.ingresar).toHaveBeenLastCalledWith(1, { mascotaId: 8, citaId: 55 });

    fireEvent.click(hoja.getByRole("button", { name: "Meter igual" }));
    await waitFor(() => expect(api.ingresar).toHaveBeenLastCalledWith(1, { mascotaId: 8, citaId: 55, forzar: true }));
    expect(await screen.findByText("Toby quedó en Chica 1.")).toBeInTheDocument();
  });

  it("cambiar el estado manda el nuevo y refresca", async () => {
    api.cambiarEstadia.mockResolvedValue(tablero().jaulas[2].estadia!);
    await abrir();
    fireEvent.click(within(tarjeta(3)).getByRole("button", { name: "En baño" }));
    await waitFor(() => expect(api.cambiarEstadia).toHaveBeenCalledWith(10, { estado: "EN_SERVICIO" }));
    await waitFor(() => expect(api.tablero).toHaveBeenCalledTimes(2));
  });

  it("retirar una que ya retiraron desde otra PC no muestra error: sólo refresca", async () => {
    api.retirar.mockRejectedValue(new ApiError("Esa mascota ya se retiró.", 409, { codigo: "YA_RETIRADA" }));
    await abrir();
    fireEvent.click(within(tarjeta(3)).getByRole("button", { name: "Retirar" }));
    const confirmar = within(screen.getByRole("dialog", { name: "¿Retirar a Rocky?" }));
    fireEvent.click(confirmar.getByRole("button", { name: "Retirar" }));
    await waitFor(() => expect(api.tablero).toHaveBeenCalledTimes(2));
    expect(screen.queryByText("Esa mascota ya se retiró.")).not.toBeInTheDocument();
  });

  it("otro error se muestra tal cual lo manda el servidor", async () => {
    api.cambiarEstadia.mockRejectedValue(new ApiError("No tenés permiso para esto.", 403, {}));
    await abrir();
    fireEvent.click(within(tarjeta(3)).getByRole("button", { name: "Lista para retirar" }));
    expect(await screen.findByText("No tenés permiso para esto.")).toBeInTheDocument();
  });

  it("«Ingresar mascota»: si no está, alta del dueño y la mascota, y la jaula sugerida es la libre más chica donde entra", async () => {
    mascotas.buscar.mockResolvedValue([]);
    agenda.buscarClientes.mockResolvedValue([
      { id: 13, nombre: "Rosa Pérez", telefono: null, fechaNacimiento: null, alergias: null, notas: null, noShows: 0, bloqueadoOnline: false, ultimaVisita: null, creadoEn: "2026-12-01" },
    ]);
    mascotas.crear.mockResolvedValue({
      id: 20, nombre: "Luna", especie: "GATO", tamano: "MEDIANO", raza: null, notas: null, activa: true,
      cliente: { id: 13, nombre: "Rosa Pérez" }, enJaula: null,
    });
    api.ingresar.mockResolvedValue(tablero().jaulas[2].estadia!);
    await abrir();
    fireEvent.click(screen.getByRole("button", { name: "Ingresar mascota" }));
    let hoja = within(screen.getByRole("dialog", { name: "Ingresar mascota" }));
    fireEvent.change(hoja.getByRole("textbox", { name: "Buscar mascota" }), { target: { value: "Luna" } });
    // La búsqueda espera a que se deje de tipear: margen de sobra para la demora.
    expect(await hoja.findByText("No encontramos ninguna mascota con «Luna».", undefined, { timeout: 4000 })).toBeInTheDocument();
    fireEvent.click(hoja.getByRole("button", { name: /cargar mascota nueva/ }));

    hoja = within(screen.getByRole("dialog", { name: "¿De quién es?" }));
    fireEvent.change(hoja.getByRole("textbox", { name: "Buscar dueño" }), { target: { value: "Rosa" } });
    fireEvent.click(await hoja.findByRole("button", { name: "Rosa Pérez" }, { timeout: 4000 }));

    hoja = within(screen.getByRole("dialog", { name: "Mascota nueva" }));
    fireEvent.change(hoja.getByRole("textbox", { name: "Nombre de la mascota" }), { target: { value: "Luna" } });
    fireEvent.click(hoja.getByRole("radio", { name: "Gato" }));
    fireEvent.click(hoja.getByRole("radio", { name: "Mediano" }));
    fireEvent.click(hoja.getByRole("button", { name: "Guardar y elegir jaula" }));
    await waitFor(() =>
      expect(mascotas.crear).toHaveBeenCalledWith({ clienteId: 13, nombre: "Luna", especie: "GATO", tamano: "MEDIANO", raza: null, notas: null }),
    );

    hoja = within(await screen.findByRole("dialog", { name: "Meter en jaula" }));
    // La Chica 1 le queda chica; la Mediana 1 es la libre más chica donde entra.
    expect(hoja.getByRole("radio", { name: /Mediana 1/ })).toHaveAttribute("aria-checked", "true");
    expect(within(hoja.getByRole("radio", { name: /Chica 1/ })).getByText("Le queda chica")).toBeInTheDocument();
    fireEvent.click(hoja.getByRole("button", { name: "Meter en jaula" }));
    await waitFor(() => expect(api.ingresar).toHaveBeenCalledWith(2, { mascotaId: 20 }));
  });

  it("quien sólo mira no tiene botones", async () => {
    sesion.permisos = ["jaulas.ver"];
    await abrir();
    expect(screen.queryByRole("button", { name: "Ingresar mascota" })).not.toBeInTheDocument();
    expect(within(tarjeta(3)).queryByRole("button", { name: "Retirar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Meter en jaula" })).not.toBeInTheDocument();
  });
});
