import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Marcado, MiMarcado } from "../../lib/marcado/apiMarcado";

/**
 * «Marcar asistencia» (PLAN-MARCADO-QR M4 y §0.8): qué toca, el toque desde
 * la PC de la recepción y la pregunta del doble escaneo.
 */

const sesion = vi.hoisted(() => ({ permisos: [] as string[] }));
vi.mock("../../store/AuthContext", () => ({
  useAuth: () => ({
    usuario: { id: 1, username: "ana", nombre: "Ana Quispe", permisos: sesion.permisos },
    puede: () => true,
    logout: () => undefined,
  }),
}));
/** El lector de mentira: la prueba «lee» un QR llamando a lo que le pasó la pantalla. */
const lector = vi.hoisted(() => ({ alLeer: null as ((qr: string) => void) | null, activo: false }));
vi.mock("../../lib/marcado/useLectorQr", () => ({
  useLectorQr: (_video: unknown, activo: boolean, alLeer: (qr: string) => void) => {
    lector.activo = activo;
    lector.alLeer = alLeer;
    return { error: null, otroQr: false };
  },
}));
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

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  sesion.permisos = [];
});
afterEach(() => {
  Object.defineProperty(navigator, "geolocation", { value: undefined, configurable: true });
  vi.useRealTimers();
});

type Exito = (p: { coords: { latitude: number; longitude: number; accuracy: number } }) => void;
const conGps = (contestar: (ok: Exito, mal: (e: { code: number }) => void) => void) =>
  Object.defineProperty(navigator, "geolocation", { value: { getCurrentPosition: vi.fn(contestar) }, configurable: true });

/** Abre el lector (pasando por la explicación si toca) y lee un QR. */
async function escanearYLeer() {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: /Escanear el QR/ }));
  });
  const explica = screen.queryByRole("button", { name: /Entendido, escanear/ });
  if (explica) {
    await act(async () => {
      fireEvent.click(explica);
    });
  }
  expect(lector.activo).toBe(true);
  await act(async () => {
    lector.alLeer?.("BMDM1.abc");
  });
}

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

  describe("la ubicación al leer el QR (17-dic-2026)", () => {
    it("la primera vez explica para qué, y manda dónde está el celular", async () => {
      conGps((ok) => ok({ coords: { latitude: -17.7825, longitude: -63.1737, accuracy: 14.6 } }));
      api.yo.mockResolvedValue(yo());
      api.marcarConQr.mockResolvedValue(marcado("ENTRADA", "Entrada 08:01"));
      await abrir();
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: /Escanear el QR/ }));
      });
      expect(screen.getByText(/guardamos dónde estás; sólo se compara con el local/)).toBeTruthy();
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: /Entendido, escanear/ }));
      });
      await act(async () => {
        lector.alLeer?.("BMDM1.abc");
      });
      expect(api.marcarConQr).toHaveBeenCalledWith(
        expect.objectContaining({ qr: "BMDM1.abc", ubicacion: { latitud: -17.7825, longitud: -63.1737, precisionM: 15 } }),
      );
      expect(screen.getByRole("status").textContent).toContain("Entrada 08:01");
      // La segunda vez ya no explica: va directo al lector.
      fireEvent.click(screen.getByRole("button", { name: "Listo" }));
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: /Escanear el QR/ }));
      });
      expect(screen.queryByRole("button", { name: /Entendido, escanear/ })).toBeNull();
      expect(lector.activo).toBe(true);
      // Nada de distancias para el empleado.
      expect(document.body.textContent).not.toMatch(/ m del local|metros/);
    });

    it("si no da el permiso, marca igual sin ubicación", async () => {
      conGps((_ok, mal) => mal({ code: 1 }));
      api.yo.mockResolvedValue(yo());
      api.marcarConQr.mockResolvedValue(marcado("ENTRADA", "Entrada 08:01"));
      await abrir();
      await escanearYLeer();
      expect(api.marcarConQr).toHaveBeenCalledTimes(1);
      expect(api.marcarConQr.mock.calls[0][0].ubicacion).toBeNull();
      expect(screen.getByRole("status").textContent).toContain("Entrada 08:01");
    });

    it("si el GPS no contesta, no deja a nadie en la puerta: marca sin ubicación", async () => {
      conGps(() => undefined);
      api.yo.mockResolvedValue(yo());
      api.marcarConQr.mockResolvedValue(marcado("ENTRADA", "Entrada 08:01"));
      await abrir();
      vi.useFakeTimers();
      await escanearYLeer();
      expect(api.marcarConQr).not.toHaveBeenCalled();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(6000);
      });
      expect(api.marcarConQr).toHaveBeenCalledTimes(1);
      expect(api.marcarConQr.mock.calls[0][0].ubicacion).toBeNull();
    });

    it("quien sólo marca no tiene a dónde volver: «Salir»", async () => {
      api.yo.mockResolvedValue(yo());
      await abrir();
      expect(screen.getByRole("button", { name: /Salir/ })).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Volver" })).toBeNull();
    });

    it("quien tiene otras pantallas sigue con «Volver»", async () => {
      sesion.permisos = ["ventas.vender"];
      api.yo.mockResolvedValue(yo());
      await abrir();
      expect(screen.getByRole("button", { name: "Volver" })).toBeTruthy();
      expect(screen.queryByRole("button", { name: /Salir/ })).toBeNull();
    });
  });
});
