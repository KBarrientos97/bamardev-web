import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La apertura de caja con la sucursal que propone la pantalla de atrás (el
 * tablero del billar, 13-oct). El POS no la pasa y sigue igual: la principal.
 */

const suc = vi.hoisted(() => ({ elegir: true, rubro: "BILLAR" }));
const abrirCaja = vi.hoisted(() => vi.fn());

vi.mock("../../lib/api", async (original) => ({
  ...(await original<typeof import("../../lib/api")>()),
  api: { abrirCaja },
}));

vi.mock("../../lib/useSucursales", () => ({
  useSucursales: () => ({
    elegir: suc.elegir,
    sucursales: [
      { id: 1, nombre: "Centro", esPrincipal: true },
      { id: 2, nombre: "Norte", esPrincipal: false },
    ],
    sugerida: { id: 1, nombre: "Centro", esPrincipal: true },
  }),
}));

vi.mock("../../store/AuthContext", () => ({
  useAuth: () => ({
    rubro: suc.rubro,
    // El instituto con sus features (sin salón ni reparto); la lista vacía falla abierta.
    negocio: { alias: "prueba", features: suc.rubro === "ACADEMIA" ? ["pos", "caja", "academia"] : [] },
    usuario: { nombre: "Dueña", sucursalId: null, permisos: [] },
  }),
}));

vi.mock("../../lib/qrPago", () => ({
  leerQr: vi.fn(() => null),
  borrarQr: vi.fn(),
  guardarQr: vi.fn(),
  quitarQrDelNegocio: vi.fn(),
  sincronizarQr: vi.fn(async () => null),
  subirQr: vi.fn(),
}));

import AperturaCaja from "./AperturaCaja";

async function abrirCon(props: Partial<Parameters<typeof AperturaCaja>[0]> = {}) {
  const onAbierta = vi.fn();
  render(<AperturaCaja onAbierta={onAbierta} {...props} />);
  await act(async () => {});
  fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "100" } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: /Abrir caja/ }));
  });
  return onAbierta;
}

beforeEach(() => {
  suc.elegir = true;
  suc.rubro = "BILLAR";
  abrirCaja.mockReset();
  abrirCaja.mockImplementation(async (input: { almacenId?: number }) => ({ id: 5, almacenId: input.almacenId ?? 1 }));
});

describe("AperturaCaja: la sucursal", () => {
  it("sin propuesta, la principal, como siempre", async () => {
    await abrirCon();
    expect(abrirCaja).toHaveBeenCalledWith(expect.objectContaining({ almacenId: 1 }));
  });

  it("propone la del tablero que se estaba mirando, y avisa en cuál quedó la caja", async () => {
    const onAbierta = await abrirCon({ sucursalInicial: 2 });
    expect(screen.getByRole("combobox")).toHaveValue("2");
    expect(abrirCaja).toHaveBeenCalledWith(expect.objectContaining({ almacenId: 2 }));
    expect(onAbierta).toHaveBeenCalledWith({ id: 5, almacenId: 2 });
  });

  it("una propuesta que ya no está en la lista (se desactivó) cae en la principal", async () => {
    await abrirCon({ sucursalInicial: 99 });
    expect(abrirCaja).toHaveBeenCalledWith(expect.objectContaining({ almacenId: 1 }));
  });

  it("con un solo local no se elige ni se manda nada", async () => {
    suc.elegir = false;
    await abrirCon({ sucursalInicial: 1 });
    expect(abrirCaja.mock.calls[0][0]).not.toHaveProperty("almacenId");
  });
});

describe("el vocabulario del rubro", () => {
  it("en un instituto la sucursal es la sede, y el QR no nombra meseros ni reparto", async () => {
    suc.rubro = "ACADEMIA";
    render(<AperturaCaja onAbierta={vi.fn()} />);
    await act(async () => {});
    expect(screen.getByText("Sede")).toBeInTheDocument();
    expect(screen.queryByText("Sucursal")).not.toBeInTheDocument();
    expect(screen.queryByText(/Lo reciben también/)).not.toBeInTheDocument();
  });

  it("en los demás rubros, la sucursal de siempre", async () => {
    render(<AperturaCaja onAbierta={vi.fn()} />);
    await act(async () => {});
    expect(screen.getByText("Sucursal")).toBeInTheDocument();
  });
});

describe("BUG-caja-4: el conteo por billetes se descarta si el monto se corrige", () => {
  it("con un atajo (o tecleando), la cabecera del conteo no puede seguir diciendo otro monto", async () => {
    // El conteo prometía descartarse y nadie lo hacía: decía Bs 40 con Bs 100
    // en el monto, y el billete siguiente sumaba sobre los 40 viejos.
    render(<AperturaCaja onAbierta={vi.fn()} />);
    await act(async () => {});
    fireEvent.click(screen.getByText("Contar por denominación"));
    fireEvent.click(screen.getByLabelText("Agregar un Bs 20,00"));
    fireEvent.click(screen.getByLabelText("Agregar un Bs 20,00"));
    const campo = screen.getByPlaceholderText("0,00") as HTMLInputElement;
    expect(campo.value).toBe("40,00");
    const cabecera = screen.getByText("Contar por denominación").closest("button")!;
    expect(cabecera).toHaveTextContent("Bs 40,00");

    fireEvent.click(screen.getByRole("button", { name: "Bs 100,00" }));
    expect(campo.value).toBe("100,00");
    expect(cabecera).not.toHaveTextContent("Bs 40,00");
    expect(screen.getByLabelText("Cantidad de Bs 20,00")).toHaveValue(null);

    // Abre con lo que dice el campo, no con el conteo descartado.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Abrir caja/ }));
    });
    expect(abrirCaja).toHaveBeenCalledWith(expect.objectContaining({ montoApertura: 100 }));
  });
});

describe("Mi plata (20-dic): el fondo fijo del billar", () => {
  it("con fondo fijo, el monto arranca en él y va primero en los atajos", async () => {
    render(<AperturaCaja onAbierta={vi.fn()} fondoFijo={55} />);
    await act(async () => {});
    expect((screen.getByPlaceholderText("0,00") as HTMLInputElement).value).toBe("55,00");
    expect(screen.getByText(/El fondo fijo es Bs 55,00/)).toBeInTheDocument();
    const atajos = screen.getAllByRole("button", { name: /^Bs \d/ }).map((b) => b.textContent);
    expect(atajos[0]).toBe("Bs 55,00");
  });

  it("si llega cuando ya se escribió un monto, no lo pisa", async () => {
    const { rerender } = render(<AperturaCaja onAbierta={vi.fn()} />);
    await act(async () => {});
    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "100" } });
    rerender(<AperturaCaja onAbierta={vi.fn()} fondoFijo={55} />);
    await act(async () => {});
    expect((screen.getByPlaceholderText("0,00") as HTMLInputElement).value).toBe("100");
  });

  it("sin fondo fijo, la apertura de siempre", async () => {
    render(<AperturaCaja onAbierta={vi.fn()} />);
    await act(async () => {});
    expect((screen.getByPlaceholderText("0,00") as HTMLInputElement).value).toBe("");
    expect(screen.getByText(/Es el fondo con el que empezás/)).toBeInTheDocument();
  });
});
