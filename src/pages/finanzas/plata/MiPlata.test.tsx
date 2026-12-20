import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * «Lo que movió la plata» por período (Mi plata, Kevin, 20-dic): arranca en
 * el mes, como Reportes, con los totales por tipo arriba de la lista
 * («compras de mercadería», «saqué para mí»), y cambia con los chips.
 */

const estado = vi.hoisted(() => vi.fn());
const movimientos = vi.hoisted(() => vi.fn());
vi.mock("./apiPlata", () => ({ apiPlata: { estado, movimientos } }));

import MiPlata from "./MiPlata";

const cuadre = { id: 1, en: "2026-12-20T18:00:00.000Z", saldo: 0 };
const ESTADO = {
  iniciado: true,
  fondoFijo: 55,
  corteMin: 360,
  qr: { saldo: 739, cuadre: { ...cuadre, saldo: 889 } },
  efectivo: { saldo: 55, guardado: 55, enCajas: 0, cuadre: { ...cuadre, saldo: 55 } },
  total: 794,
  cajasAbiertas: [],
  aPasar: null,
  hechos: [],
  cuadres: [],
};

const compra = {
  clave: "mov-1",
  tipo: "MANUAL",
  en: "2026-12-20T19:00:00.000Z",
  dia: null,
  titulo: "Compra de mercadería",
  detalle: "reponer cerveza",
  qr: -150,
  efectivo: 0,
  movimientoId: 1,
  anulado: false,
};

const periodo = (hechos: unknown[], totales: unknown[]) => ({
  desde: "2026-12-01",
  hasta: "2026-12-20",
  corteMin: 360,
  recortado: false,
  hechos,
  totales,
});

beforeEach(() => {
  sessionStorage.clear();
  estado.mockReset();
  movimientos.mockReset();
  estado.mockResolvedValue(ESTADO);
});

describe("Mi plata: lo que movió la plata, por período", () => {
  it("arranca en el mes y muestra los totales y lo que se anotó", async () => {
    movimientos.mockResolvedValue(
      periodo(
        [compra],
        [{ grupo: "PROVEEDOR", titulo: "Compras de mercadería", qr: -150, efectivo: 0, cantidad: 1 }],
      ),
    );
    render(<MiPlata />);
    expect(await screen.findByText("Compras de mercadería")).toBeInTheDocument();
    expect(screen.getByText("En este período")).toBeInTheDocument();
    expect(screen.getByText(/reponer cerveza/)).toBeInTheDocument();
    expect(screen.getAllByText("QR −Bs 150,00")).toHaveLength(2);
    const [desde, hasta] = movimientos.mock.calls[0] as [string, string];
    expect(desde).toMatch(/^\d{4}-\d{2}-01$/);
    expect(hasta >= desde).toBe(true);
  });

  it("con «Hoy» pide un solo día; sin nada en el período, lo dice", async () => {
    movimientos.mockResolvedValue(periodo([], []));
    render(<MiPlata />);
    expect(await screen.findByText("No pasó nada en este período.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Hoy" }));
    await waitFor(() => expect(movimientos).toHaveBeenCalledTimes(2));
    const [desde, hasta] = movimientos.mock.calls[1] as [string, string];
    expect(desde).toBe(hasta);
  });
});
