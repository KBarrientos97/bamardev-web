import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ArticuloProduccion } from "../../lib/pasteleria/produccion";
import Produccion from "./Produccion";

/**
 * La pantalla de «Cargar producción»: campos vacíos al abrir, Guardar sólo con
 * algo escrito, una clave por carga (un reintento no suma dos veces) y los
 * números que vuelven del servidor.
 */

const llamadas = vi.hoisted(() => ({
  listar: vi.fn(),
  cargar: vi.fn(),
  historial: vi.fn(),
  anular: vi.fn(),
  candidatos: vi.fn(),
  marcar: vi.fn(),
}));

vi.mock("../../store/AuthContext", () => {
  const auth = { negocio: { id: 36, tipoNegocio: "PASTELERIA" }, usuario: { id: 1, rol: "ADMIN" }, rubro: "PASTELERIA", puede: () => true };
  return { useAuth: () => auth };
});
vi.mock("../../lib/useSucursales", () => ({
  useSucursales: () => ({ sucursalId: null, elegir: false, sucursales: [], setSucursalId: vi.fn() }),
}));
vi.mock("../../lib/pasteleria/produccion", async (original) => {
  const real = await original<typeof import("../../lib/pasteleria/produccion")>();
  return { ...real, apiProduccion: llamadas };
});

const art = (id: number, nombre: string, stock: number, extra: Partial<ArticuloProduccion> = {}): ArticuloProduccion => ({
  id,
  nombre,
  icono: null,
  categoria: { id: 1, nombre: "Vitrina" },
  unidad: { nombre: "Unidad", abreviatura: "und" },
  stock,
  cargadoHoy: 0,
  vendidoHoy: 0,
  ...extra,
});

const LISTADO = {
  almacen: { id: 15, nombre: "Principal" },
  hoy: "2026-12-10",
  articulos: [art(407, "Alfajor", 5, { cargadoHoy: 20 }), art(410, "Flan", 0), art(411, "Cuñapé", -2)],
};

function abrir() {
  return render(
    <MemoryRouter>
      <Produccion />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  llamadas.listar.mockResolvedValue(LISTADO);
});

describe("Cargar producción", () => {
  it("abre con los campos vacíos, sin foco y con Guardar apagado", async () => {
    abrir();
    const alfajor = await screen.findByLabelText("Cuánto salió de Alfajor");
    expect(alfajor).toHaveValue("");
    expect(document.activeElement).not.toBe(alfajor);
    expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();
    expect(screen.getByText("Nada escrito todavía")).toBeInTheDocument();
  });

  it("dice cuánto hay: «Hay 5 · hoy +20», «Agotado» y negativo con signo", async () => {
    abrir();
    await screen.findByLabelText("Cuánto salió de Alfajor");
    expect(screen.getByText("Hay 5")).toBeInTheDocument();
    expect(screen.getByText(/hoy \+20/)).toBeInTheDocument();
    expect(screen.getByText("Agotado")).toBeInTheDocument();
    expect(screen.getByText("Hay −2")).toBeInTheDocument();
  });

  it("el buscador no distingue tildes", async () => {
    abrir();
    await screen.findByLabelText("Cuánto salió de Alfajor");
    fireEvent.change(screen.getByLabelText("Buscar un producto o una categoría"), { target: { value: "cuñape" } });
    expect(screen.queryByLabelText("Cuánto salió de Alfajor")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Cuánto salió de Cuñapé")).toBeInTheDocument();
  });

  it("Enter pasa al campo siguiente", async () => {
    abrir();
    const alfajor = await screen.findByLabelText("Cuánto salió de Alfajor");
    fireEvent.keyDown(alfajor, { key: "Enter" });
    expect(document.activeElement).toBe(screen.getByLabelText("Cuánto salió de Flan"));
  });

  it("guarda con una clave, vacía los campos y avisa; la clave cambia para la carga siguiente", async () => {
    llamadas.cargar.mockResolvedValue({
      carga: { id: 1, unidades: 15, lineas: [{}, {}] },
      articulos: [art(407, "Alfajor", 15), art(410, "Flan", 5), art(411, "Cuñapé", -2)],
    });
    abrir();
    fireEvent.change(await screen.findByLabelText("Cuánto salió de Alfajor"), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText("Cuánto salió de Flan"), { target: { value: "5" } });
    expect(screen.getByText("2 productos · 15 u.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await screen.findByText("Listo: se sumaron 15 u. de 2 productos.");
    const cuerpo = llamadas.cargar.mock.calls[0][0];
    expect(cuerpo.lineas).toEqual([
      { productoId: 407, cantidad: 10 },
      { productoId: 410, cantidad: 5 },
    ]);
    expect(cuerpo.clienteRequestId).toBeTruthy();
    expect(screen.getByLabelText("Cuánto salió de Alfajor")).toHaveValue("");
    expect(screen.getByText("Hay 15")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Cuánto salió de Alfajor"), { target: { value: "1" } });
    llamadas.cargar.mockRejectedValueOnce(new Error("sin red"));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(llamadas.cargar).toHaveBeenCalledTimes(2));
    expect(llamadas.cargar.mock.calls[1][0].clienteRequestId).not.toBe(cuerpo.clienteRequestId);
  });

  it("si falla, los números escritos se quedan y el error se ve; el reintento usa la MISMA clave", async () => {
    llamadas.cargar.mockRejectedValueOnce(new Error("No se pudo guardar")).mockResolvedValueOnce({
      carga: { id: 2, unidades: 3, lineas: [{}] },
      articulos: LISTADO.articulos,
    });
    abrir();
    fireEvent.change(await screen.findByLabelText("Cuánto salió de Alfajor"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await screen.findByText("No se pudo guardar");
    expect(screen.getByLabelText("Cuánto salió de Alfajor")).toHaveValue("3");

    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(llamadas.cargar).toHaveBeenCalledTimes(2));
    expect(llamadas.cargar.mock.calls[1][0].clienteRequestId).toBe(llamadas.cargar.mock.calls[0][0].clienteRequestId);
  });

  it("una cantidad que el servidor rechazaría frena Guardar", async () => {
    abrir();
    fireEvent.change(await screen.findByLabelText("Cuánto salió de Alfajor"), { target: { value: "20000" } });
    expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();
    expect(screen.getByText("Hay una cantidad que no se puede guardar.")).toBeInTheDocument();
  });

  it("sin artículos de Producción explica qué hacer y ofrece elegirlos", async () => {
    llamadas.listar.mockResolvedValue({ ...LISTADO, articulos: [] });
    abrir();
    expect(await screen.findByText("Todavía no hay artículos de Producción.")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Elegir artículos" }).length).toBeGreaterThan(0);
  });
});

describe("Lo cargado", () => {
  const CARGA = {
    id: 12,
    fecha: "2026-12-10T12:15:00.000Z",
    estado: "HECHA",
    usuario: "Yessica Becerra",
    nota: "Tanda de la tarde",
    anuladaEn: null,
    anuladaPor: null,
    unidades: 25,
    lineas: [{ productoId: 407, nombre: "Alfajor", cantidad: 10, unidad: "und" }],
  };

  it("muestra el resumen y las cargas, y anular pide confirmación con el aviso de lo que pasa", async () => {
    llamadas.historial.mockResolvedValue({
      desde: "2026-12-10",
      hasta: "2026-12-10",
      cargas: [CARGA],
      resumen: [{ productoId: 407, nombre: "Alfajor", categoria: "Vitrina", cargado: 20, vendido: 15, stock: 5 }],
    });
    llamadas.anular.mockResolvedValue({ carga: { ...CARGA, estado: "ANULADA" }, articulos: [] });
    abrir();
    await screen.findByLabelText("Cuánto salió de Alfajor");
    fireEvent.click(screen.getByRole("button", { name: "Lo cargado" }));

    expect(await screen.findByText("Resumen")).toBeInTheDocument();
    expect(screen.getByText("Tanda de la tarde")).toBeInTheDocument();
    expect(screen.getByText(/Yessica Becerra · 25 u\./)).toBeInTheDocument();
    expect(llamadas.historial).toHaveBeenCalledWith({ desde: "2026-12-10", hasta: "2026-12-10", sucursalId: null });

    fireEvent.click(screen.getByRole("button", { name: "Anular" }));
    expect(screen.getByText("Se resta del stock lo que sumó.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Anular carga" }));
    await waitFor(() => expect(llamadas.anular).toHaveBeenCalledWith(12));
  });

  it("«Ayer» pide el día anterior y sin cargas lo dice", async () => {
    llamadas.historial.mockResolvedValue({ desde: "2026-12-09", hasta: "2026-12-09", cargas: [], resumen: [] });
    abrir();
    await screen.findByLabelText("Cuánto salió de Alfajor");
    fireEvent.click(screen.getByRole("button", { name: "Lo cargado" }));
    fireEvent.click(await screen.findByRole("button", { name: "Ayer" }));
    await waitFor(() =>
      expect(llamadas.historial).toHaveBeenLastCalledWith({ desde: "2026-12-09", hasta: "2026-12-09", sucursalId: null }),
    );
    expect(await screen.findByText("No se cargó nada este día.")).toBeInTheDocument();
  });

  it("una carga anulada se ve marcada, sin botón de anular", async () => {
    llamadas.historial.mockResolvedValue({
      desde: "2026-12-10",
      hasta: "2026-12-10",
      cargas: [{ ...CARGA, estado: "ANULADA", anuladaEn: "2026-12-10T13:02:00.000Z", anuladaPor: "Yessica Becerra" }],
      resumen: [],
    });
    abrir();
    await screen.findByLabelText("Cuánto salió de Alfajor");
    fireEvent.click(screen.getByRole("button", { name: "Lo cargado" }));
    expect(await screen.findByText("Anulada")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Anular" })).not.toBeInTheDocument();
  });
});

describe("Elegir artículos", () => {
  it("guarda el conjunto marcado y avisa cuántos quedaron", async () => {
    llamadas.candidatos.mockResolvedValue({
      articulos: [
        { id: 407, nombre: "Alfajor", icono: null, categoria: { id: 1, nombre: "Vitrina" }, produccion: true, stock: 5 },
        { id: 410, nombre: "Flan", icono: null, categoria: { id: 1, nombre: "Vitrina" }, produccion: false, stock: 0 },
      ],
    });
    llamadas.marcar.mockResolvedValue({
      marcados: 1,
      desmarcados: 0,
      articulos: [
        { id: 407, produccion: true },
        { id: 410, produccion: true },
      ],
    });
    abrir();
    await screen.findByLabelText("Cuánto salió de Alfajor");
    fireEvent.click(screen.getByRole("button", { name: "Elegir artículos" }));
    fireEvent.click(await screen.findByRole("checkbox", { name: /Flan/ }));
    fireEvent.click(screen.getAllByRole("button", { name: "Guardar" }).at(-1)!);
    await waitFor(() => expect(llamadas.marcar).toHaveBeenCalledWith([407, 410]));
    expect(await screen.findByText("Listo: 2 artículos de Producción.")).toBeInTheDocument();
  });

  it("el 400 por stock se muestra tal cual, arriba del botón", async () => {
    llamadas.candidatos.mockResolvedValue({
      articulos: [{ id: 407, nombre: "Alfajor", icono: null, categoria: null, produccion: true, stock: 5 }],
    });
    llamadas.marcar.mockRejectedValue(new Error("Para sacarlos de Producción tienen que quedar en 0: Alfajor (5)."));
    abrir();
    await screen.findByLabelText("Cuánto salió de Alfajor");
    fireEvent.click(screen.getByRole("button", { name: "Elegir artículos" }));
    fireEvent.click(await screen.findByRole("checkbox", { name: /Alfajor/ }));
    fireEvent.click(screen.getAllByRole("button", { name: "Guardar" }).at(-1)!);
    expect(await screen.findByText("Para sacarlos de Producción tienen que quedar en 0: Alfajor (5).")).toBeInTheDocument();
  });
});
