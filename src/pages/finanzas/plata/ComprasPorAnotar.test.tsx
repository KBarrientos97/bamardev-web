import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * «¿Cómo la pagaste?» (Mi plata, Kevin, 27-dic): cada compra de Inventario se
 * anota de un toque, sin volver a escribir el monto ni qué era.
 */

const pagarCompra = vi.hoisted(() => vi.fn());
vi.mock("./apiPlata", () => ({ apiPlata: { pagarCompra } }));

import type { CompraPorAnotar } from "./apiPlata";
import { ComprasPorAnotar } from "./ComprasPorAnotar";

const compra = (id: number, titulo: string, total: number, mas: Partial<CompraPorAnotar> = {}): CompraPorAnotar => ({
  id,
  dia: "2026-12-26",
  titulo,
  total,
  falta: total,
  contada: { qr: false, efectivo: false },
  ...mas,
});
const PACENA = compra(1, "24 Paceña", 392);
const onListo = vi.fn();
const tocar = (el: HTMLElement) =>
  act(async () => {
    fireEvent.click(el);
  });

beforeEach(() => {
  onListo.mockReset();
  pagarCompra.mockReset();
  pagarCompra.mockResolvedValue({ iniciado: true });
});

describe("ComprasPorAnotar", () => {
  it("sin compras pendientes no se ve nada", () => {
    const { container } = render(<ComprasPorAnotar compras={[]} onListo={onListo} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("muestra el día, qué era y cuánto, y con un toque queda anotada", async () => {
    render(<ComprasPorAnotar compras={[PACENA]} onListo={onListo} />);
    expect(screen.getByText("¿Cómo pagaste esta compra?")).toBeInTheDocument();
    expect(screen.getByText("24 Paceña")).toBeInTheDocument();
    expect(screen.getByText("Bs 392,00")).toBeInTheDocument();
    await tocar(screen.getByRole("button", { name: "Efectivo" }));
    expect(pagarCompra).toHaveBeenCalledExactlyOnceWith(1, 392, 0);
    expect(onListo).toHaveBeenCalledWith({ iniciado: true }, "Anotado: 24 Paceña, Bs 392,00 en efectivo.");
  });

  it("por QR va todo por QR, y dos toques seguidos mandan uno solo", async () => {
    render(<ComprasPorAnotar compras={[PACENA]} onListo={onListo} />);
    const qr = screen.getByRole("button", { name: "QR" });
    await act(async () => {
      fireEvent.click(qr);
      fireEvent.click(qr);
    });
    expect(pagarCompra).toHaveBeenCalledExactlyOnceWith(1, 0, 392);
  });

  it("una parte y una parte: se escribe el efectivo y el resto va por QR", async () => {
    render(<ComprasPorAnotar compras={[PACENA]} onListo={onListo} />);
    fireEvent.click(screen.getByRole("button", { name: "Una parte y una parte" }));
    const campo = screen.getByPlaceholderText("0,00");
    const guardar = screen.getByRole("button", { name: "Guardar" });
    expect(guardar).toBeDisabled();
    fireEvent.change(campo, { target: { value: "392" } });
    expect(guardar).toBeDisabled();
    fireEvent.change(campo, { target: { value: "380" } });
    expect(screen.getByRole("status")).toHaveTextContent("El resto, por QR: Bs 12,00");
    await tocar(guardar);
    expect(pagarCompra).toHaveBeenCalledExactlyOnceWith(1, 380, 12);
  });

  it("si ya se contó la plata después, avisa que no se resta otra vez; y lo que falta de una anotada a medias", () => {
    render(
      <ComprasPorAnotar
        compras={[
          compra(1, "24 Paceña", 392, { falta: 380, contada: { qr: false, efectivo: true } }),
          compra(2, "12 Coca", 80, { contada: { qr: true, efectivo: true } }),
        ]}
        onListo={onListo}
      />,
    );
    expect(screen.getByText("Falta anotar esto de Bs 392,00")).toBeInTheDocument();
    expect(screen.getByText(/Si fue en efectivo, ya lo contaste después/)).toBeInTheDocument();
    expect(screen.getByText(/Ya contaste la plata después de esta compra/)).toBeInTheDocument();
  });

  it("con muchas, las tres más nuevas y las otras a un toque", () => {
    const cinco = [1, 2, 3, 4, 5].map((n) => compra(n, `Compra ${n}`, n * 10));
    render(<ComprasPorAnotar compras={cinco} onListo={onListo} />);
    expect(screen.getByText(/Son 5 por Bs 150,00/)).toBeInTheDocument();
    expect(within(screen.getByRole("list")).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      expect.stringContaining("Compra 5"),
      expect.stringContaining("Compra 4"),
      expect.stringContaining("Compra 3"),
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Ver las otras 2" }));
    expect(screen.getByText("Compra 1")).toBeInTheDocument();
  });

  it("si no se pudo guardar lo dice y se puede tocar de nuevo", async () => {
    pagarCompra.mockRejectedValueOnce(new Error("Esa compra ya tiene anotado con qué se pagó"));
    render(<ComprasPorAnotar compras={[PACENA]} onListo={onListo} />);
    await tocar(screen.getByRole("button", { name: "QR" }));
    expect(screen.getByText("Esa compra ya tiene anotado con qué se pagó")).toBeInTheDocument();
    expect(onListo).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "QR" })).toBeEnabled();
  });
});
