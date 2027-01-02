import { fireEvent, render as renderizar, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Configuración › Cierre del mes: se guarda al elegir y la sesión se entera en el momento. */

const guardar = vi.hoisted(() => vi.fn());
const fijar = vi.hoisted(() => vi.fn());
const auth = vi.hoisted(() => ({ rubro: "BILLAR", negocio: { tipoNegocio: "BILLAR", diaCierreMes: 0 } }));
vi.mock("../reportes/api", () => ({ apiReportes: { guardarCierreMes: guardar } }));
vi.mock("../../store/AuthContext", () => ({ useAuth: () => ({ ...auth, fijarDiaCierreMes: fijar }) }));

import CierreDelMes from "./CierreDelMes";

beforeEach(() => {
  guardar.mockReset();
  fijar.mockReset();
  auth.rubro = auth.negocio.tipoNegocio = "BILLAR";
  auth.negocio.diaCierreMes = 0;
});

const render = (ui: ReactElement) => renderizar(<MemoryRouter>{ui}</MemoryRouter>);

describe("Cierre del mes", () => {
  it("en el restaurante vuelve a la lista de Configuración y nombra sus pantallas", () => {
    auth.rubro = auth.negocio.tipoNegocio = "RESTAURANTE";
    auth.negocio.diaCierreMes = 10;
    render(<CierreDelMes />);
    expect((screen.getByLabelText("Día en que cierra el mes") as HTMLSelectElement).value).toBe("10");
    expect(screen.getByLabelText("Volver a Configuración")).toBeInTheDocument();
    expect(screen.getByText(/Gastos operativos, Día a día y el Reparto/)).toBeInTheDocument();
    expect(screen.queryByText(/Mi plata/)).toBeNull();
  });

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
