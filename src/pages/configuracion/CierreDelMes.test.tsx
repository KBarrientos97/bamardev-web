import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Configuración › Cierre del mes: se guarda al elegir y la sesión se entera en el momento. */

const guardar = vi.hoisted(() => vi.fn());
const fijar = vi.hoisted(() => vi.fn());
const auth = vi.hoisted(() => ({ negocio: { tipoNegocio: "BILLAR", diaCierreMes: 0 } }));
vi.mock("../reportes/api", () => ({ apiReportes: { guardarCierreMes: guardar } }));
vi.mock("../../store/AuthContext", () => ({ useAuth: () => ({ ...auth, fijarDiaCierreMes: fijar }) }));

import CierreDelMes from "./CierreDelMes";

beforeEach(() => {
  guardar.mockReset();
  fijar.mockReset();
  auth.negocio.diaCierreMes = 0;
});

describe("Cierre del mes", () => {
  it("de fábrica cierra a fin de mes; elegir el 10 lo guarda y lo pone en la sesión", async () => {
    guardar.mockResolvedValue({ diaCierreMes: 10 });
    render(<CierreDelMes />);
    const campo = screen.getByLabelText("Día en que cierra el mes") as HTMLSelectElement;
    expect(campo.value).toBe("0");
    expect(campo.options).toHaveLength(29);
    fireEvent.change(campo, { target: { value: "10" } });
    expect(await screen.findByText("Guardado")).toBeInTheDocument();
    expect(guardar).toHaveBeenCalledWith(10);
    expect(fijar).toHaveBeenCalledWith(10);
  });

  it("dice de qué día a qué día va el mes", () => {
    auth.negocio.diaCierreMes = 10;
    render(<CierreDelMes />);
    expect(screen.getAllByText(/^del 11 de \w+ al 10 de \w+$/)).toHaveLength(2);
  });

  it("si ya se repartió un mes, muestra por qué no se puede y no cambia la sesión", async () => {
    guardar.mockRejectedValue(new Error("Ya cerraste un mes en Reparto entre socios con las fechas de antes."));
    render(<CierreDelMes />);
    fireEvent.change(screen.getByLabelText("Día en que cierra el mes"), { target: { value: "10" } });
    expect(await screen.findByText(/Ya cerraste un mes/)).toBeInTheDocument();
    expect(fijar).not.toHaveBeenCalled();
  });
});
