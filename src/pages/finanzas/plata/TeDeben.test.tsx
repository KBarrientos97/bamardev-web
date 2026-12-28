import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

/** «Te deben» y «Ya me pagó» (Mi plata, Kevin, 27-dic). */

const yaMePago = vi.hoisted(() => vi.fn());
vi.mock("./apiPlata", () => ({ apiPlata: { yaMePago } }));

import { TeDeben } from "./TeDeben";

const CELULAR = {
  id: 9,
  en: "2026-12-27T03:00:00.000Z",
  titulo: "Mesa 3 · 6 Paceña",
  monto: 183,
  nota: "dejó el celular en prenda",
};

beforeEach(() => {
  yaMePago.mockReset();
  yaMePago.mockResolvedValue({ iniciado: true });
});

it("sin deudas no se ve", () => {
  const { container } = render(<TeDeben deudas={[]} onListo={vi.fn()} />);
  expect(container).toBeEmptyDOMElement();
});

it("dice quién debe y cuánto; «Ya me pagó» pregunta cómo y lo anota", async () => {
  const onListo = vi.fn();
  render(<TeDeben deudas={[CELULAR]} onListo={onListo} />);
  expect(screen.getByRole("heading", { name: "Te deben Bs 183,00" })).toBeInTheDocument();
  expect(screen.getByText("Mesa 3 · 6 Paceña")).toBeInTheDocument();
  expect(screen.getByText(/dejó el celular en prenda/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Ya me pagó" }));
  expect(yaMePago).not.toHaveBeenCalled();
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Efectivo" }));
  });
  expect(yaMePago).toHaveBeenCalledExactlyOnceWith(9, "EFECTIVO");
  expect(onListo).toHaveBeenCalledWith({ iniciado: true }, "Anotado: te pagaron Bs 183,00 en efectivo.");
});
