import { act, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AsistenciaDelDia, PersonaDelDia, PuntoDelTramo } from "../../lib/marcado/apiMarcado";

const sesion = vi.hoisted(() => ({ ve: true }));
vi.mock("../../store/AuthContext", () => ({
  useAuth: () => ({ puede: (s: string) => s === "marcado_hoy" && sesion.ve }),
}));
vi.mock("../../lib/marcado/apiMarcado", async (original) => {
  const real = await original<typeof import("../../lib/marcado/apiMarcado")>();
  return { ...real, apiMarcado: { hoy: vi.fn() } };
});

import { apiMarcado } from "../../lib/marcado/apiMarcado";
import TarjetaAsistenciaHoy from "./TarjetaAsistenciaHoy";

/** La asistencia de hoy dentro de la Supervisión (17-dic-2026). */

const hoy = vi.mocked(apiMarcado.hoy);

const punto = (hhmm: string): PuntoDelTramo => ({
  marcaId: 1,
  momento: new Date(`2026-12-17T${hhmm}:00`).toISOString(),
  metodo: "QR",
  equipo: null,
  banderas: [],
  revisada: false,
});

const persona = (id: number, nombre: string, p: Partial<PersonaDelDia>): PersonaDelDia => ({
  personalId: id,
  nombre,
  cargo: null,
  tramos: [],
  minutos: 0,
  estado: "SIN_MARCAR",
  sueleLlegar: null,
  falta: false,
  horario: [{ desde: "09:00", hasta: "18:00" }],
  atrasoMin: 0,
  salidaAntesMin: 0,
  ...p,
});

const tablero: AsistenciaDelDia = {
  fecha: "2026-12-17",
  ahora: new Date().toISOString(),
  paraRevisar: [],
  sucursales: [
    {
      id: 1,
      nombre: "Centro",
      personas: [
        persona(1, "Ana", { estado: "TRABAJANDO", tramos: [{ entrada: punto("09:12"), salida: null }], atrasoMin: 12 }),
        persona(2, "Beto", { estado: "SALIO", tramos: [{ entrada: punto("08:55"), salida: punto("13:00") }] }),
        persona(3, "Carla", { falta: true }),
      ],
    },
    { id: 2, nombre: "Norte", personas: [persona(4, "Dario", { estado: "TRABAJANDO", tramos: [{ entrada: punto("10:00"), salida: null }] })] },
  ],
};

async function pintar(sucursalId?: number) {
  await act(async () => {
    render(
      <MemoryRouter>
        <TarjetaAsistenciaHoy sucursalId={sucursalId} />
      </MemoryRouter>,
    );
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  sesion.ve = true;
  hoy.mockResolvedValue(tablero);
});

describe("Asistencia de hoy en la Supervisión", () => {
  it("a qué hora entró, si se fue, el atraso y la falta, de la sucursal que se mira", async () => {
    await pintar(1);
    expect(screen.getByText("Asistencia de hoy")).toBeTruthy();
    expect(screen.getByText("2 marcaron · 1 falta")).toBeTruthy();
    expect(screen.getByText("Entró 09:12 · Trabajando")).toBeTruthy();
    expect(screen.getByText("Atraso 12 min")).toBeTruthy();
    expect(screen.getByText("Entró 08:55 · Salió 13:00")).toBeTruthy();
    expect(screen.getByText("Falta")).toBeTruthy();
    expect(screen.queryByText("Dario")).toBeNull();
    expect(screen.getByRole("link", { name: /asistencia completa/ }).getAttribute("href")).toBe("/asistencia");
  });

  it("sin el módulo o sin `marcado.ver` no pide nada ni dibuja nada", async () => {
    sesion.ve = false;
    await pintar(1);
    expect(hoy).not.toHaveBeenCalled();
    expect(screen.queryByText("Asistencia de hoy")).toBeNull();
  });

  it("si el pedido falla, la Supervisión sigue sin la tarjeta", async () => {
    hoy.mockRejectedValue(new Error("403"));
    await pintar(1);
    expect(screen.queryByText("Asistencia de hoy")).toBeNull();
  });
});
