import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * «Anotar un movimiento» (Mi plata, 20-dic): sin precarga no viene nada
 * elegido, para que un pase o un retiro no se anote sin querer; desde «Ya lo
 * pasé» llega listo con el pase al QR y lo sugerido.
 */

const anotar = vi.hoisted(() => vi.fn());
vi.mock("./apiPlata", () => ({ apiPlata: { anotar } }));

import { DialogoMovimiento } from "./DialogosPlata";

const guardar = () => screen.getByRole("button", { name: /Guardar/ });

beforeEach(() => {
  anotar.mockReset();
  anotar.mockResolvedValue({});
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
