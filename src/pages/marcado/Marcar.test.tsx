import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Marcado, MiMarcado } from "../../lib/marcado/apiMarcado";

/**
 * «Marcar asistencia» (PLAN-MARCADO-QR M4 y §0.8): qué toca, el toque desde
 * la PC de la recepción y la pregunta del doble escaneo.
 */

vi.mock("../../store/AuthContext", () => ({
  useAuth: () => ({ usuario: { id: 1, username: "ana", nombre: "Ana Quispe", permisos: [] }, puede: () => true }),
}));
vi.mock("../../lib/marcado/useLectorQr", () => ({ useLectorQr: () => ({ error: null, otroQr: false }) }));
vi.mock("../../lib/marcado/apiMarcado", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../lib/marcado/apiMarcado")>();
  return {
    ...real,
    apiMarcado: { yo: vi.fn(), marcarConQr: vi.fn(), marcarDesdeEquipo: vi.fn(), personas: vi.fn(), manual: vi.fn() },
  };
});

import { ApiError } from "../../lib/api";
import { apiMarcado } from "../../lib/marcado/apiMarcado";
import Marcar from "./Marcar";

const api = vi.mocked(apiMarcado);

const yo = (p: Partial<MiMarcado> = {}): MiMarcado => ({
  nombre: "Ana Quispe",
  marcas: "AMBAS",
  toca: "ENTRADA",
  yaMarco: null,
  hoy: [],
  minutosHoy: 0,
  equipo: null,
  equipoInvalido: false,
  ...p,
});

const marcado = (tipo: "ENTRADA" | "SALIDA", mensaje: string): Marcado => ({
  marca: { id: 7, tipo, momento: "2026-11-09T12:01:00Z", fecha: "2026-11-09", metodo: "EQUIPO", sucursal: "Centro" },
  mensaje,
  minutosHoy: 0,
});

async function abrir() {
  await act(async () => {
    render(
      <MemoryRouter>
        <Marcar />
      </MemoryRouter>,
    );
  });
}

beforeEach(() => vi.clearAllMocks());

describe("Marcar asistencia", () => {
  it("con el celular: dice qué toca y ofrece escanear", async () => {
    api.yo.mockResolvedValue(yo());
    await abrir();
    expect(screen.getByText("Te toca marcar tu entrada")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Escanear el QR/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Marcar mi entrada/ })).toBeNull();
  });

  it("en la PC de la recepción marca con un toque", async () => {
    api.yo.mockResolvedValue(yo({ equipo: { id: 3, nombre: "PC de recepción", sucursal: "Centro" } }));
    api.marcarDesdeEquipo.mockResolvedValue(marcado("ENTRADA", "Entrada 08:01"));
    await abrir();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Marcar mi entrada/ }));
    });
    expect(api.marcarDesdeEquipo).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status").textContent).toContain("Entrada 08:01");
  });

  it("el doble escaneo pregunta y «Sí, me voy» repite el mismo pedido confirmando", async () => {
    api.yo.mockResolvedValue(
      yo({ toca: "SALIDA", equipo: { id: 3, nombre: "PC de recepción", sucursal: "Centro" } }),
    );
    api.marcarDesdeEquipo
      .mockRejectedValueOnce(
        new ApiError("Ya marcaste tu entrada a las 08:01. ¿Te estás yendo?", 409, { codigo: "CONFIRMAR_SALIDA" }),
      )
      .mockResolvedValueOnce(marcado("SALIDA", "Salida 08:03"));
    await abrir();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Marcar mi salida/ }));
    });
    expect(screen.getByText("¿Te estás yendo?")).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Sí, me voy" }));
    });
    const [primero, segundo] = api.marcarDesdeEquipo.mock.calls.map((c) => c[0]);
    expect(segundo).toMatchObject({ confirmarSalida: true, clienteRequestId: primero.clienteRequestId });
    expect(screen.getByRole("status").textContent).toContain("Salida 08:03");
  });

  it("si ya marcó lo único del día, no ofrece marcar", async () => {
    api.yo.mockResolvedValue(
      yo({ marcas: "ENTRADA", toca: null, yaMarco: { tipo: "ENTRADA", momento: "2026-11-09T12:01:00Z" } }),
    );
    await abrir();
    expect(screen.getByText("Ya marcaste por hoy")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Escanear el QR/ })).toBeNull();
  });
});
