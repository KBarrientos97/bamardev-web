import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const resolverAnticipo = vi.fn();
vi.mock("../../lib/agenda/apiAgenda", () => ({
  apiAgenda: { resolverAnticipo: (...a: unknown[]) => resolverAnticipo(...a) },
  mensajeDe: (e: unknown) => (e as Error).message,
}));

import { ResolverAnticipo } from "./DecisionAnticipo";

function montar(monto = 50) {
  const onResuelto = vi.fn();
  render(<ResolverAnticipo citaId={7} monto={monto} onResuelto={onResuelto} />);
  return onResuelto;
}

describe("ResolverAnticipo: la decisión del negocio sobre un anticipo sin resolver", () => {
  beforeEach(() => {
    resolverAnticipo.mockReset();
    resolverAnticipo.mockResolvedValue({ id: 7 });
  });

  it("arranca sin opción elegida y no deja guardar", () => {
    // Una opción marcada de antemano se confirmaría sin leerla: es plata del cliente.
    montar();
    expect(screen.getByText("¿Qué hacés con el anticipo de Bs 50?")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Guardar decisión" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByLabelText("Monto que se le devuelve")).toBeNull();
  });

  it("«Devolverle todo» manda sólo la decisión", async () => {
    const onResuelto = montar();
    fireEvent.click(screen.getByLabelText("Devolverle todo (Bs 50)"));
    fireEvent.click(screen.getByRole("button", { name: "Guardar decisión" }));
    await waitFor(() => expect(onResuelto).toHaveBeenCalled());
    expect(resolverAnticipo).toHaveBeenCalledWith(7, { decision: "DEVOLVER_TODO" });
  });

  it("«Se lo queda el negocio» manda RETENER", async () => {
    montar();
    fireEvent.click(screen.getByLabelText("Se lo queda el negocio"));
    fireEvent.click(screen.getByRole("button", { name: "Guardar decisión" }));
    await waitFor(() => expect(resolverAnticipo).toHaveBeenCalledWith(7, { decision: "RETENER" }));
  });

  it("una parte válida manda el monto (con coma) y dice cuánto se queda el negocio", async () => {
    montar();
    fireEvent.click(screen.getByLabelText("Devolverle una parte"));
    fireEvent.change(screen.getByLabelText("Monto que se le devuelve"), { target: { value: "20,5" } });
    expect(screen.getByText("El negocio se queda con Bs 29,50")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Guardar decisión" }));
    await waitFor(() =>
      expect(resolverAnticipo).toHaveBeenCalledWith(7, { decision: "DEVOLVER_PARTE", montoDevuelto: 20.5 }),
    );
  });

  it("una parte que no es mayor que cero y menor que el anticipo no sale", () => {
    // MONTO_DEVOLUCION_INVALIDO del backend, atajado antes de la red.
    montar();
    fireEvent.click(screen.getByLabelText("Devolverle una parte"));
    for (const valor of ["0", "50", "70"]) {
      fireEvent.change(screen.getByLabelText("Monto que se le devuelve"), { target: { value: valor } });
      fireEvent.click(screen.getByRole("button", { name: "Guardar decisión" }));
      expect(screen.getByText(/más que cero y menos que el anticipo \(Bs 50\)/)).toBeTruthy();
    }
    expect(resolverAnticipo).not.toHaveBeenCalled();
  });

  it("si el backend rechaza (ya resuelto), muestra el mensaje y no da la cita por resuelta", async () => {
    resolverAnticipo.mockRejectedValue(new Error("Ese anticipo ya se resolvió."));
    const onResuelto = montar();
    fireEvent.click(screen.getByLabelText("Se lo queda el negocio"));
    fireEvent.click(screen.getByRole("button", { name: "Guardar decisión" }));
    expect(await screen.findByText("Ese anticipo ya se resolvió.")).toBeTruthy();
    expect(onResuelto).not.toHaveBeenCalled();
  });
});
