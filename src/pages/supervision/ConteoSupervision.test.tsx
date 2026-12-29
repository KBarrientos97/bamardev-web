import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EstadoConteoSucursal } from "../../types";
import ConteoSupervision from "./ConteoSupervision";

/**
 * «Vasos en Porongo»: reponer suma y corregir fija (26-dic). El caso que lo
 * pidió: el dueño puso vasos de más y no tenía cómo restarlos.
 */

const corregirConteo = vi.hoisted(() => vi.fn());
const reponerConteo = vi.hoisted(() => vi.fn());

vi.mock("../../lib/api", async (original) => {
  const real = await original<typeof import("../../lib/api")>();
  return { ...real, api: { ...real.api, corregirConteo, reponerConteo } };
});

const AHORA = Date.now();
const item = (categoriaId: number, nombre: string, quedan: number | null) => ({
  categoriaId,
  nombre,
  contado: quedan,
  contadoEn: quedan == null ? null : AHORA - 60_000,
  repuesto: 0,
  vendido: 0,
  quedan,
});

const conteo: EstadoConteoSucursal = {
  activo: true,
  nombre: "Vasos",
  sucursalId: 4,
  items: [item(1, "C", 0), item(2, "D", 19), item(3, "XL", 34), item(4, "Paletas", null)],
};

const onCambio = vi.fn();
const montar = (c: EstadoConteoSucursal = conteo) =>
  render(<ConteoSupervision conteo={c} sucursal="Porongo" ahora={AHORA} onCambio={onCambio} />);

function abrirCorregir() {
  fireEvent.click(screen.getByRole("button", { name: "Corregir" }));
  return screen.getByRole("dialog");
}
const guardar = (d: HTMLElement) => within(d).getByRole("button", { name: "Guardar" });
const campo = (d: HTMLElement, nombre: string) => within(d).getByLabelText(`Cuántos hay de ${nombre}`);

beforeEach(() => {
  vi.clearAllMocks();
  corregirConteo.mockResolvedValue(conteo);
  reponerConteo.mockResolvedValue(conteo);
});

describe("Supervisión: corregir el conteo", () => {
  it("escribe cuántos hay y manda sólo lo que cambió, al local que mira", async () => {
    montar();
    const d = abrirCorregir();
    expect(within(d).getByText("el sistema dice 19")).toBeInTheDocument();
    fireEvent.change(campo(d, "D"), { target: { value: "15" } });
    expect(within(d).getByText("→ 4 menos")).toBeInTheDocument();
    fireEvent.click(guardar(d));

    await waitFor(() => expect(onCambio).toHaveBeenCalledTimes(1));
    expect(corregirConteo).toHaveBeenCalledWith({ sucursalId: 4, lineas: [{ categoriaId: 2, cantidad: 15 }] });
    expect(reponerConteo).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("Listo: D pasó de 19 a 15.")).toBeInTheDocument();
  });

  it("− y + parten de lo que dice el sistema, no de cero", () => {
    montar();
    const d = abrirCorregir();
    fireEvent.click(within(d).getByRole("button", { name: "Quitar uno de D" }));
    expect(campo(d, "D")).toHaveValue(18);
    fireEvent.click(within(d).getByRole("button", { name: "Agregar uno de XL" }));
    expect(campo(d, "XL")).toHaveValue(35);
    // De 0 no se baja.
    expect(within(d).getByRole("button", { name: "Quitar uno de C" })).toBeDisabled();
  });

  it("no deja guardar si nada cambió; 0 es un cambio y vacío es «no lo toco»", async () => {
    montar();
    const d = abrirCorregir();
    expect(guardar(d)).toBeDisabled();
    fireEvent.change(campo(d, "D"), { target: { value: "19" } });
    expect(guardar(d)).toBeDisabled();
    fireEvent.change(campo(d, "D"), { target: { value: "" } });
    expect(guardar(d)).toBeDisabled();
    fireEvent.change(campo(d, "D"), { target: { value: "0" } });
    expect(guardar(d)).toBeEnabled();
    fireEvent.click(guardar(d));
    await waitFor(() => expect(onCambio).toHaveBeenCalled());
    expect(corregirConteo.mock.calls[0][0].lineas).toEqual([{ categoriaId: 2, cantidad: 0 }]);
  });

  it("lo que nunca se contó y lo que quedó en negativo también se corrigen", async () => {
    montar({ ...conteo, items: [item(3, "XL", -2), item(4, "Paletas", null)] });
    const d = abrirCorregir();
    expect(within(d).getByText("el sistema dice -2")).toBeInTheDocument();
    fireEvent.change(campo(d, "XL"), { target: { value: "0" } });
    fireEvent.change(campo(d, "Paletas"), { target: { value: "33" } });
    fireEvent.click(guardar(d));
    await waitFor(() => expect(onCambio).toHaveBeenCalled());
    expect(corregirConteo.mock.calls[0][0].lineas).toEqual([
      { categoriaId: 3, cantidad: 0 },
      { categoriaId: 4, cantidad: 33 },
    ]);
    expect(screen.getByText("Listo: XL pasó de -2 a 0, Paletas queda en 33.")).toBeInTheDocument();
  });

  it("si el servidor no puede, lo dice y no se pierde lo escrito", async () => {
    corregirConteo.mockRejectedValue(new Error("El conteo por categoría está apagado"));
    montar();
    const d = abrirCorregir();
    fireEvent.change(campo(d, "D"), { target: { value: "15" } });
    fireEvent.click(guardar(d));
    expect(await within(d).findByText("El conteo por categoría está apagado")).toBeInTheDocument();
    expect(campo(d, "D")).toHaveValue(15);
    expect(onCambio).not.toHaveBeenCalled();
  });
});

describe("Supervisión: reponer sigue sumando", () => {
  it("lo escrito se suma a lo que queda y va a reponer, no a corregir", async () => {
    montar();
    fireEvent.click(screen.getByRole("button", { name: "Reponer" }));
    const d = screen.getByRole("dialog");
    fireEvent.change(within(d).getByLabelText("Agregar de D"), { target: { value: "5" } });
    expect(within(d).getByText("→ quedan 24")).toBeInTheDocument();
    fireEvent.click(within(d).getByRole("button", { name: "Reponer 5" }));
    await waitFor(() => expect(onCambio).toHaveBeenCalled());
    expect(reponerConteo).toHaveBeenCalledWith({ sucursalId: 4, lineas: [{ categoriaId: 2, cantidad: 5 }] });
    expect(corregirConteo).not.toHaveBeenCalled();
  });
});
