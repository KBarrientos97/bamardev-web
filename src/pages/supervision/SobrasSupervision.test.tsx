import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SobrasDeCaja } from "../../lib/sobras";

const anotarSobras = vi.hoisted(() => vi.fn());
vi.mock("../../lib/api", async (original) => {
  const real = await original<typeof import("../../lib/api")>();
  return { ...real, api: { ...real.api, anotarSobras } };
});

import SobrasSupervision from "./SobrasSupervision";

/** El encargado la ve y la anota cuando el cajero se olvidó, también con la caja cerrada. */

const AHORA = Date.now();
const onCambio = vi.fn();
const montar = (sobras: SobrasDeCaja) =>
  render(<SobrasSupervision sobras={sobras} cajaId={9} cajero="Ericka" ahora={AHORA} onCambio={onCambio} />);

beforeEach(() => {
  vi.clearAllMocks();
  anotarSobras.mockResolvedValue({ lista: ["Pierna"], anotado: null });
});

describe("Supervisión: comida que sobró", () => {
  it("sin anotar, lo dice y deja anotarla en ESA caja", async () => {
    montar({ lista: ["Pierna"], anotado: null });
    expect(screen.getByText(/Todavía no se anotó en la caja de Ericka/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Anotar" }));
    const d = screen.getByRole("dialog");
    expect(d).toHaveTextContent("Caja de Ericka");
    fireEvent.click(within(d).getByRole("button", { name: "Agregar uno de Pierna" }));
    fireEvent.click(within(d).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(onCambio).toHaveBeenCalledTimes(1));
    expect(anotarSobras).toHaveBeenCalledWith(9, [{ nombre: "Pierna", cantidad: 1 }]);
  });

  it("anotada, muestra qué sobró y quién lo anotó; corregir parte de lo que está", () => {
    montar({
      lista: ["Pierna", "Ala"],
      anotado: { items: [{ nombre: "Pierna", cantidad: 3 }, { nombre: "Ala", cantidad: 0 }], por: "Ericka", en: AHORA - 60_000 },
    });
    expect(screen.getByText("Pierna")).toBeInTheDocument();
    expect(screen.queryByText("Ala")).not.toBeInTheDocument();
    expect(screen.getByText(/la anotó Ericka/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Corregir" }));
    expect(screen.getByLabelText("Cuánto sobró de Pierna")).toHaveValue("3");
  });

  it("todo en 0 es «No sobró nada», no «sin anotar»", () => {
    montar({ lista: ["Pierna"], anotado: { items: [{ nombre: "Pierna", cantidad: 0 }], por: null, en: AHORA } });
    expect(screen.getByText("No sobró nada")).toBeInTheDocument();
  });
});
