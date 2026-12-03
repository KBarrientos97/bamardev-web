import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 30_000 });

vi.mock("../../store/AuthContext", () => ({ useAuth: () => ({ rubro: "RESTAURANTE" }) }));
vi.mock("../../store/useCupo", () => ({ useCupo: () => ({ aplica: false, refrescarCupo: () => {} }) }));
vi.mock("../../lib/api", () => ({ api: { anularVenta: vi.fn(), getVenta: vi.fn() } }));

import { DialogoAnular } from "./DialogoAnular";

const VENTA = { id: 5, comprobante: "V-5", total: 40, pagos: [{ formaPago: "Efectivo", monto: 40 }] };

function abrir() {
  render(<DialogoAnular venta={VENTA} detalleCompleto pideUsuario onClose={() => {}} onAnulada={() => {}} />);
  return screen.getByRole("dialog", { name: "Anular venta" });
}

const conDedo = () =>
  vi.stubGlobal("matchMedia", (q: string) => ({
    matches: q === "(hover: none) and (pointer: coarse)",
    media: q,
    addEventListener() {},
    removeEventListener() {},
  }));

afterEach(() => vi.unstubAllGlobals());

describe("Anular venta (4-dic)", () => {
  it("con el dedo ningún campo toma el foco solo", () => {
    conDedo();
    const d = abrir();
    expect(within(d).getByLabelText(/Usuario que autoriza/)).not.toHaveFocus();
    expect(within(d).getByLabelText("PIN de autorización")).not.toHaveFocus();
  });

  it("con mouse, el usuario que autoriza toma el foco como siempre", () => {
    const d = abrir();
    expect(within(d).getByLabelText(/Usuario que autoriza/)).toHaveFocus();
  });

  it("los cuatro motivos se ven, partidos en renglones y no en una fila que se desliza", () => {
    const d = abrir();
    for (const m of ["Devolución del cliente", "Error al cobrar", "Producto equivocado", "Otro"]) {
      const chip = within(d).getByRole("button", { name: m });
      expect(chip.parentElement).not.toHaveClass("overflow-x-auto");
      expect(chip.parentElement).not.toHaveClass("max-md:contents");
    }
    fireEvent.click(within(d).getByRole("button", { name: "Otro" }));
  });
});
