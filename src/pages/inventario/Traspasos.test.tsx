import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProductoTraspaso, SucursalesTraspaso, Traspaso } from "../../lib/traspasos/apiTraspasos";

/**
 * Traspasos (27-dic-2026): mandar a otra sucursal lo que allá falta. Lo que se
 * cuida: la recepción saca sólo de la suya, no se manda más de lo que hay, el
 * reintento va con la misma clave y al cambiar de sucursal lo elegido se vacía.
 */

const sesion = vi.hoisted(() => ({ movimientos: false }));
vi.mock("../../store/AuthContext", () => ({
  useAuth: () => ({ puede: (s: string) => s === "movimientos" && sesion.movimientos }),
}));
vi.mock("../../lib/traspasos/apiTraspasos", () => ({
  apiTraspasos: { sucursales: vi.fn(), productos: vi.fn(), historial: vi.fn(), crear: vi.fn() },
}));

import { ApiError } from "../../lib/api";
import { apiTraspasos } from "../../lib/traspasos/apiTraspasos";
import Traspasos from "./Traspasos";

const api = vi.mocked(apiTraspasos);

const SUCURSALES: SucursalesTraspaso = {
  origenFijo: null,
  sucursales: [
    { id: 1, nombre: "Centro", esPrincipal: true },
    { id: 2, nombre: "Norte", esPrincipal: false },
  ],
};
const prod = (id: number, nombre: string, extra: Partial<ProductoTraspaso> = {}): ProductoTraspaso => ({
  id,
  nombre,
  codBarra: null,
  icono: null,
  esInsumo: false,
  categoria: "Higiene",
  unidad: "Unidad",
  stockOrigen: 10,
  stockDestino: 5,
  minimo: 0,
  falta: false,
  sugerido: 0,
  ...extra,
});
const PRODUCTOS = [
  prod(7, "Champú", { stockDestino: 1, minimo: 4, falta: true, sugerido: 3 }),
  prod(8, "Correa", { stockOrigen: 2 }),
];
const HECHO: Traspaso = {
  id: 90,
  fecha: "2026-12-27T15:00:00.000Z",
  estado: "APROBADO",
  nota: "Lo lleva Ana",
  origen: { id: 1, nombre: "Centro" },
  destino: { id: 2, nombre: "Norte" },
  usuario: "Ana Rojas",
  lineas: [{ productoId: 7, nombre: "Champú", unidad: "Unidad", cantidad: 3 }],
};

async function abrir(ruta = "/inventario/traspasos") {
  render(
    <MemoryRouter initialEntries={[ruta]}>
      <Traspasos />
    </MemoryRouter>,
  );
  await screen.findByText("Champú");
}
/** El de la barra de abajo: el primero con ese nombre es la pestaña. */
const tocarTraspasar = () => fireEvent.click(screen.getAllByRole("button", { name: "Traspasar" }).at(-1)!);
const fila = (id: number) => within(document.querySelector(`li[data-producto="${id}"]`) as HTMLElement);

beforeEach(() => {
  vi.clearAllMocks();
  sesion.movimientos = false;
  api.sucursales.mockResolvedValue(SUCURSALES);
  api.productos.mockResolvedValue({ controlaStock: true, productos: PRODUCTOS });
  api.historial.mockResolvedValue([HECHO]);
  api.crear.mockResolvedValue(HECHO);
});

describe("Traspasos", () => {
  it("abre en lo que le falta a la otra, con cuánto conviene mandar", async () => {
    await abrir();
    expect(api.productos).toHaveBeenCalledWith(1, 2);
    expect(screen.queryByText("Correa")).toBeNull();
    fireEvent.click(fila(7).getByRole("button", { name: "Mandar 3" }));
    expect(screen.getByText("1 producto · 3 en total")).toBeTruthy();
    expect(fila(7).getByText("Quedan 7 en Centro")).toBeTruthy();
  });

  it("no deja mandar más de lo que hay", async () => {
    await abrir();
    fireEvent.click(screen.getByRole("button", { name: "Todos (2)" }));
    fireEvent.change(fila(8).getByLabelText("Cantidad de Correa"), { target: { value: "50" } });
    expect(screen.getByText("1 producto · 2 en total")).toBeTruthy();
    expect((fila(8).getByRole("button", { name: "Más Correa" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("confirma, avisa y vuelve a pedir el stock", async () => {
    await abrir();
    fireEvent.click(fila(7).getByRole("button", { name: "Mandar 3" }));
    tocarTraspasar();
    const hoja = within(await screen.findByRole("dialog"));
    fireEvent.change(hoja.getByLabelText(/Nota/), { target: { value: " Lo lleva Ana " } });
    fireEvent.click(hoja.getByRole("button", { name: "Mandar a Norte" }));
    await screen.findByText("Listo: «Champú» pasó de Centro a Norte.");
    expect(api.crear).toHaveBeenCalledWith({
      origenId: 1,
      destinoId: 2,
      nota: "Lo lleva Ana",
      clienteRequestId: expect.any(String),
      lineas: [{ productoId: 7, cantidad: 3 }],
    });
    expect(api.productos).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("1 producto · 3 en total")).toBeNull();
  });

  it("si falla lo dice tal cual, y el reintento va con la misma clave", async () => {
    api.crear.mockRejectedValueOnce(new ApiError('No hay suficiente "Champú" para transferir', 400));
    await abrir();
    fireEvent.click(fila(7).getByRole("button", { name: "Mandar 3" }));
    tocarTraspasar();
    const hoja = within(await screen.findByRole("dialog"));
    fireEvent.click(hoja.getByRole("button", { name: "Mandar a Norte" }));
    await hoja.findByText('No hay suficiente "Champú" para transferir');
    fireEvent.click(hoja.getByRole("button", { name: "Mandar a Norte" }));
    await waitFor(() => expect(api.crear).toHaveBeenCalledTimes(2));
    expect(api.crear.mock.calls[1][0].clienteRequestId).toBe(api.crear.mock.calls[0][0].clienteRequestId);
  });

  it("dar vuelta las sucursales vacía lo elegido y pide el otro stock", async () => {
    await abrir();
    fireEvent.click(fila(7).getByRole("button", { name: "Mandar 3" }));
    fireEvent.click(screen.getByRole("button", { name: /Dar vuelta/ }));
    await waitFor(() => expect(api.productos).toHaveBeenLastCalledWith(2, 1));
    expect(screen.queryByText("1 producto · 3 en total")).toBeNull();
  });

  it("quien es de una sucursal saca sólo de la suya", async () => {
    api.sucursales.mockResolvedValue({ ...SUCURSALES, origenFijo: 2 });
    await abrir();
    expect(api.productos).toHaveBeenCalledWith(2, 1);
    expect(screen.queryByLabelText("Sale de")).toBeNull();
    expect(screen.queryByRole("button", { name: /Dar vuelta/ })).toBeNull();
  });

  it("con una sola sucursal lo explica en vez de mostrar un formulario vacío", async () => {
    api.sucursales.mockResolvedValue({ origenFijo: null, sucursales: SUCURSALES.sucursales.slice(0, 1) });
    render(
      <MemoryRouter>
        <Traspasos />
      </MemoryRouter>,
    );
    await screen.findByText("Hay una sola sucursal");
    expect(api.productos).not.toHaveBeenCalled();
  });

  it("desde el detalle de un artículo llega con su nombre buscado", async () => {
    render(
      <MemoryRouter initialEntries={["/inventario/traspasos?producto=Correa"]}>
        <Traspasos />
      </MemoryRouter>,
    );
    await screen.findByText("Correa");
    expect(screen.queryByText("Champú")).toBeNull();
  });

  it("los últimos traspasos, y dónde anularlos sólo a quien puede", async () => {
    await abrir();
    fireEvent.click(screen.getByRole("button", { name: "Últimos traspasos" }));
    await screen.findByText("Centro → Norte");
    expect(screen.getByText("3 unidades")).toBeTruthy();
    expect(screen.getByText("Lo lleva Ana")).toBeTruthy();
    expect(screen.queryByText(/Te equivocaste/)).toBeNull();
  });
});
