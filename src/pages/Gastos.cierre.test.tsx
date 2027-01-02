import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Gastos operativos con el mes que cierra el 10 (Kevin, 1-ene-2027): el 1 de enero no arranca de cero. */

const resumen = vi.hoisted(() => vi.fn());
const lista = vi.hoisted(() => vi.fn());
const negocio = vi.hoisted(() => ({ tipoNegocio: "BILLAR", diaCierreMes: 10 }));
vi.mock("../lib/api", async (original) => ({
  ...(await original<typeof import("../lib/api")>()),
  api: {
    getResumenGastos: resumen,
    getGastos: lista,
    getCategoriasGasto: () => Promise.resolve([]),
    getPlantillasGasto: () => Promise.resolve([]),
  },
}));
vi.mock("../store/AuthContext", () => ({ useAuth: () => ({ negocio, rubro: negocio.tipoNegocio, puede: (s: string) => s === "cierre_mes" }) }));
vi.mock("../lib/useSucursalGasto", () => ({
  useFiltroSucursalGasto: () => ({ suc: { elegir: false, mostrarColumna: () => false }, sucursalId: null, sinSucursal: false }),
  useSucursalDelGasto: () => ({ elegir: false }),
}));
vi.mock("../lib/academia/usePalabras", () => ({ usePalabras: () => ({ Sede: "Sucursal" }) }));

import Gastos from "./Gastos";

const abrir = () =>
  render(
    <MemoryRouter>
      <Gastos />
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2027, 0, 1, 19) });
  negocio.diaCierreMes = 10;
  lista.mockReset().mockResolvedValue([]);
  resumen.mockReset().mockResolvedValue({ total: 433, pagado: 33, pendiente: 400, vencido: 0, cantidad: 4, cantidadVencidos: 0, ventasPeriodo: 5812 });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("Gastos operativos por el mes del negocio", () => {
  it("el 1 de enero muestra del 11 de diciembre al 10 de enero, y las flechas pasan de mes", async () => {
    abrir();
    expect(await screen.findByText("11 dic – 10 ene 2027")).toBeInTheDocument();
    expect(screen.getByText("Este mes")).toBeInTheDocument();
    expect(resumen).toHaveBeenLastCalledWith(expect.objectContaining({ desde: "2026-12-11", hasta: "2027-01-11" }));
    expect(lista).toHaveBeenLastCalledWith(expect.objectContaining({ desde: "2026-12-11", hasta: "2027-01-11" }));
    fireEvent.click(screen.getByRole("button", { name: "Mes anterior" }));
    expect(screen.getByText("11 nov – 10 dic 2026")).toBeInTheDocument();
    await waitFor(() => expect(resumen).toHaveBeenLastCalledWith(expect.objectContaining({ desde: "2026-11-11", hasta: "2026-12-11" })));
    expect(screen.getByRole("link", { name: "Cambiar el cierre" })).toHaveAttribute("href", "/configuracion/cierre-mes");
  });

  it("sin cierre propio, el mes del calendario y el campo de siempre", async () => {
    negocio.diaCierreMes = 0;
    abrir();
    expect(await screen.findByDisplayValue("2027-01")).toBeInTheDocument();
    expect(resumen).toHaveBeenLastCalledWith(expect.objectContaining({ desde: "2027-01-01", hasta: "2027-02-01" }));
    expect(screen.queryByText("Cambiar el cierre")).toBeNull();
  });
});
