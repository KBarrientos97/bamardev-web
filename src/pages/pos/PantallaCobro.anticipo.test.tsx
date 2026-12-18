import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

/**
 * Anticipo por QR de la reserva online (17-dic-2026, Espuma Pet): el cliente
 * ya pagó una parte con el QR del negocio al reservar. Al cobrar la cita, la
 * caja lo pone como un pago por QR ya recibido y cobra sólo el resto: nunca
 * se le vuelve a cobrar lo que ya pagó, y la venta suma su total.
 */

vi.mock("../../store/AuthContext", async () => {
  const { permisosDe } = await import("../../test/sesiones");
  const features = ["pos", "pago_qr_mixto"];
  return {
    useAuth: () => ({
      negocio: { id: 1, tipoNegocio: "MASCOTAS", features },
      usuario: { id: 1, username: "caja", rol: "CAJERO", ...permisosDe("CAJERO") },
      incluye: (f: string) => features.includes(f),
    }),
  };
});

vi.mock("../../lib/belleza/apiExtras", () => ({
  apiExtras: { consultarVale: vi.fn(), formaPagoVale: vi.fn() },
}));

vi.mock("../../components/QrCobro", () => ({
  QrParaCobrar: ({ onConfirmar, sinBoton }: { onConfirmar: () => void; sinBoton?: boolean }) =>
    sinBoton ? <p>Revisá el QR</p> : <button onClick={onConfirmar}>Ya llegó el QR</button>,
}));

import PantallaCobro from "./PantallaCobro";

const FORMAS = [
  { id: 10, nombre: "Efectivo" },
  { id: 11, nombre: "QR" },
];

function montar(total: number, anticipo: number, formas = FORMAS) {
  const onConfirmar = vi.fn();
  render(
    <PantallaCobro
      total={total}
      anticipo={anticipo}
      formasPago={formas}
      onAtras={() => {}}
      onConfirmar={onConfirmar}
      enviando={false}
      error=""
    />,
  );
  return onConfirmar;
}

const confirmar = () => fireEvent.click(screen.getByText(/Confirmar cobro/));

describe("anticipo por QR de la reserva", () => {
  it("dice cuánto ya pagó y cobra sólo el resto", () => {
    const onConfirmar = montar(140, 28);
    expect(screen.getAllByText(/Ya pagado por QR al reservar −Bs.28,00 · resta Bs.112,00/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: /^Bs.112,00$/ }));
    confirmar();
    expect(onConfirmar).toHaveBeenCalledWith([
      { formaPagoId: 11, monto: 28 },
      { formaPagoId: 10, monto: 112, recibido: 112 },
    ]);
  });

  it("si el anticipo cubre todo, no pide nada más", () => {
    const onConfirmar = montar(20, 28);
    confirmar();
    // Nunca más que el total: lo de más se revisa en el cierre.
    expect(onConfirmar).toHaveBeenCalledWith([{ formaPagoId: 11, monto: 20 }]);
  });

  it("sin la forma de pago QR no cobra (el backend lo rechazaría)", () => {
    const onConfirmar = montar(140, 28, [{ id: 10, nombre: "Efectivo" }]);
    fireEvent.click(screen.getByRole("button", { name: /^Bs.112,00$/ }));
    confirmar();
    expect(onConfirmar).not.toHaveBeenCalled();
  });

  it("sin anticipo, el cobro de siempre", () => {
    const onConfirmar = montar(140, 0);
    expect(screen.queryByText(/Ya pagado por QR/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Bs.140,00$/ }));
    confirmar();
    expect(onConfirmar).toHaveBeenCalledWith([{ formaPagoId: 10, monto: 140, recibido: 140 }]);
  });
});
