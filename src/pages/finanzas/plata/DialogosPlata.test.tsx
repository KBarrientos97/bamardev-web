import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * «Anotar un movimiento» (Mi plata, 20-dic): sin precarga no viene nada
 * elegido, para que un pase o un retiro no se anote sin querer; desde «Ya lo
 * pasé» llega listo con el pase al QR y lo sugerido.
 */

const anotar = vi.hoisted(() => vi.fn());
const cuadrar = vi.hoisted(() => vi.fn());
vi.mock("./apiPlata", () => ({ apiPlata: { anotar, cuadrar } }));

import { DialogoCuadre, DialogoMovimiento } from "./DialogosPlata";

const guardar = () => screen.getByRole("button", { name: /Guardar/ });

beforeEach(() => {
  anotar.mockReset();
  anotar.mockResolvedValue({});
  cuadrar.mockReset();
  cuadrar.mockResolvedValue({});
});

/** Cuadrar con la caja abierta (27-dic): los QR del turno entran al cerrar, salvo que ya estén en el banco. */
describe("DialogoCuadre", () => {
  const abrir = (p: Partial<Parameters<typeof DialogoCuadre>[0]> = {}) =>
    render(
      <DialogoCuadre bolsillo="QR" sistema={793} hayCajaAbierta qrDelTurno={190} onClose={vi.fn()} onListo={vi.fn()} {...p} />,
    );
  const escribir = (v: string) => fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: v } });
  const tocarGuardar = () =>
    act(async () => {
      fireEvent.click(guardar());
    });

  it("el sistema no cuenta los QR del turno: con lo del banco, cuadra", async () => {
    abrir();
    expect(screen.getByText("Bs 793,00")).toBeInTheDocument();
    escribir("793");
    expect(screen.getByRole("status")).toHaveTextContent("Cuadra");
    await tocarGuardar();
    expect(cuadrar).toHaveBeenCalledWith([{ bolsillo: "QR", saldoReal: 793 }], undefined);
  });

  it("si sobra justo lo del turno lo dice, y con «Sí, ya están» cuadra y lo manda", async () => {
    abrir();
    escribir("983");
    expect(screen.getByRole("status")).toHaveTextContent("Sobran Bs 190,00");
    expect(screen.getByText(/Es justo lo del turno abierto/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Sí, ya están" }));
    expect(screen.getByText("Bs 983,00")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Cuadra");
    expect(screen.queryByText(/Es justo lo del turno abierto/)).not.toBeInTheDocument();
    await tocarGuardar();
    expect(cuadrar).toHaveBeenCalledWith([{ bolsillo: "QR", saldoReal: 983, turnoIncluido: true }], undefined);
  });

  it("sin QR en el turno, o contando el efectivo, no pregunta nada de eso", () => {
    const { unmount } = abrir({ qrDelTurno: 0 });
    expect(screen.queryByText(/Ya están en tu banco/)).not.toBeInTheDocument();
    unmount();
    abrir({ bolsillo: "EFECTIVO", sistema: 1910 });
    expect(screen.queryByText(/ya están en tu banco/i)).not.toBeInTheDocument();
  });
});

describe("DialogoMovimiento", () => {
  it("sin precarga no hay nada elegido y no se puede guardar", () => {
    render(<DialogoMovimiento onClose={vi.fn()} onListo={vi.fn()} />);
    expect(screen.getByText("Elegí qué pasó con la plata.")).toBeInTheDocument();
    expect(screen.queryAllByRole("button", { pressed: true })).toHaveLength(0);
    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "50" } });
    expect(guardar()).toBeDisabled();
  });

  it("una entrada pide adónde entró antes de guardar, y manda lo elegido", async () => {
    const onListo = vi.fn();
    render(<DialogoMovimiento onClose={vi.fn()} onListo={onListo} />);
    fireEvent.click(screen.getByRole("button", { name: "Puse de mi bolsillo" }));
    expect(screen.getByText("¿Adónde entró?")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "50" } });
    expect(guardar()).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Efectivo" }));
    expect(guardar()).toBeEnabled();
    await act(async () => {
      fireEvent.click(guardar());
    });
    expect(anotar).toHaveBeenCalledWith({ tipo: "APORTE", bolsillo: "EFECTIVO", monto: 50 });
    expect(onListo).toHaveBeenCalled();
  });

  it("desde «Ya lo pasé» llega el pase al QR con el monto, listo para guardar", async () => {
    render(<DialogoMovimiento precarga={{ clave: "pase-al-qr", monto: 60 }} onClose={vi.fn()} onListo={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Pasé efectivo al QR" })).toHaveAttribute("aria-pressed", "true");
    expect((screen.getByPlaceholderText("0,00") as HTMLInputElement).value).toBe("60,00");
    await act(async () => {
      fireEvent.click(guardar());
    });
    expect(anotar).toHaveBeenCalledWith({ tipo: "PASE", bolsillo: "EFECTIVO", monto: 60 });
  });

  it("la compra de mercadería pregunta qué se compró y lo manda en la nota", async () => {
    render(<DialogoMovimiento onClose={vi.fn()} onListo={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Compré mercadería (reponer)" }));
    expect(screen.getByText("¿De dónde salió?")).toBeInTheDocument();
    expect(screen.getByText("¿Qué compraste? (opcional)")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "QR" }));
    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "150" } });
    fireEvent.change(screen.getByPlaceholderText("Ej. reponer cerveza, 2 cajas"), { target: { value: " reponer cerveza " } });
    await act(async () => {
      fireEvent.click(guardar());
    });
    expect(anotar).toHaveBeenCalledWith({ tipo: "PROVEEDOR", bolsillo: "QR", monto: 150, nota: "reponer cerveza" });
  });
});
