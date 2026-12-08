import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BolsaConfigRecetas } from "../../types";

vi.mock("../../lib/recetas/api", () => ({ apiRecetas: { insumos: vi.fn() } }));

import { apiRecetas } from "../../lib/recetas/api";
import BolsaPedido from "./BolsaPedido";

const INSUMOS = [
  { id: 1, nombre: "Bolsa chica" },
  { id: 2, nombre: "Bolsa medio" },
  { id: 3, nombre: "Bolsa grande" },
] as never;

const GUARDADAS: BolsaConfigRecetas[] = [
  { insumoId: 1, nombre: "Bolsa chica", hasta: 1 },
  { insumoId: 3, nombre: "Bolsa grande", hasta: 10 },
];

const onGuardar = vi.fn(async (_b: { insumoId: number; hasta: number }[]) => true);

function montar(guardadas: BolsaConfigRecetas[]) {
  return render(<BolsaPedido guardadas={guardadas} ocupado={false} onGuardar={onGuardar} />);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(apiRecetas.insumos).mockResolvedValue(INSUMOS);
});

describe("Bolsa para llevar", () => {
  it("viene apagado si el backend no tiene ninguna y no muestra filas", () => {
    montar([]);
    expect(screen.getByRole("switch", { name: "Una sola bolsa por pedido" })).toHaveAttribute("aria-checked", "false");
    expect(screen.queryByText("Agregar bolsa")).toBeNull();
  });

  it("prenderlo agrega una fila VACIA, sin bolsa ni numero, y no guarda nada", () => {
    montar([]);
    fireEvent.click(screen.getByRole("switch", { name: "Una sola bolsa por pedido" }));
    expect(screen.getByText("Elegir la bolsa")).toBeInTheDocument();
    expect(screen.getByLabelText("Platos que le entran a la bolsa 1")).toHaveValue("");
    expect(onGuardar).not.toHaveBeenCalled();
  });

  it("muestra lo guardado y el como queda", () => {
    montar(GUARDADAS);
    expect(screen.getByLabelText("Platos que le entran a la bolsa 2")).toHaveValue("10");
    const queda = screen.getByLabelText("Cómo queda");
    expect(within(queda).getByText("2 a 10 platos → Bolsa grande")).toBeInTheDocument();
  });

  it("no guarda con una fila sin completar y dice que falta", () => {
    montar([]);
    fireEvent.click(screen.getByRole("switch", { name: "Una sola bolsa por pedido" }));
    fireEvent.click(screen.getByText("Guardar bolsas"));
    expect(screen.getByText(/Elegí la bolsa/)).toBeInTheDocument();
    expect(onGuardar).not.toHaveBeenCalled();
  });

  it("elige la bolsa del selector, completa el numero y guarda ordenado", async () => {
    montar([]);
    fireEvent.click(screen.getByRole("switch", { name: "Una sola bolsa por pedido" }));
    fireEvent.click(screen.getByRole("button", { name: /Bolsa 1: sin elegir/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Bolsa medio" }));
    fireEvent.change(screen.getByLabelText("Platos que le entran a la bolsa 1"), { target: { value: "3" } });
    fireEvent.click(screen.getByText("Guardar bolsas"));
    await waitFor(() => expect(onGuardar).toHaveBeenCalledWith([{ insumoId: 2, hasta: 3 }]));
    // Es el único botón «Guardar» de la tarjeta: sin el aviso no se sabía si había quedado.
    expect(await screen.findByText("Bolsas guardadas.")).toBeInTheDocument();
  });

  it("si el backend no la acepta no dice que se guardó", async () => {
    onGuardar.mockResolvedValueOnce(false);
    montar(GUARDADAS);
    fireEvent.click(screen.getByText("Guardar bolsas"));
    await waitFor(() => expect(onGuardar).toHaveBeenCalled());
    expect(screen.queryByText("Bolsas guardadas.")).toBeNull();
  });

  it("el selector no ofrece una bolsa que ya esta en otra fila", async () => {
    montar(GUARDADAS);
    fireEvent.click(screen.getByRole("button", { name: /Bolsa 1:/ }));
    await screen.findByRole("button", { name: "Bolsa medio" });
    expect(screen.queryByRole("button", { name: "Bolsa grande" })).toBeNull();
  });

  it("apagarlo con algo guardado manda la lista vacia", () => {
    montar(GUARDADAS);
    fireEvent.click(screen.getByRole("switch", { name: "Una sola bolsa por pedido" }));
    expect(onGuardar).toHaveBeenCalledWith([]);
  });

  it("dos con el mismo numero no se mandan", () => {
    montar([
      { insumoId: 1, nombre: "Bolsa chica", hasta: 1 },
      { insumoId: 2, nombre: "Bolsa medio", hasta: 3 },
    ]);
    fireEvent.change(screen.getByLabelText("Platos que le entran a la bolsa 2"), { target: { value: "1" } });
    fireEvent.click(screen.getByText("Guardar bolsas"));
    expect(screen.getByText("Dos bolsas no pueden llevar la misma cantidad de platos.")).toBeInTheDocument();
    expect(onGuardar).not.toHaveBeenCalled();
  });
});
