import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogoSeguimiento } from "../../../lib/nutricion/seguimiento/tipos";

vi.mock("../../../lib/nutricion/seguimiento/api", () => ({
  apiSeguimiento: { iniciar: vi.fn(), cambiarTratamiento: vi.fn() },
  hojaDesactualizada: () => false,
  tratamientoQueYaTiene: () => null,
}));

import { apiSeguimiento } from "../../../lib/nutricion/seguimiento/api";
import HojaTratamiento from "./HojaTratamiento";

const api = vi.mocked(apiSeguimiento);

const CATALOGO = {
  ajustes: { pagoCadaSemanas: 4, avisarPagos: false, puedeCambiarlos: false },
  unidades: ["UI", "mg", "ml"],
  uiPorMl: 100,
  tratamientos: [{ nombre: "Tirzepatida", pasosMg: [2.5], presentaciones: [{ mg: 15, ml: 0.5 }] }],
} as unknown as CatalogoSeguimiento;

function abrir(modo: "iniciar" | "editar" = "iniciar") {
  const onGuardado = vi.fn();
  render(
    <MemoryRouter>
      <HojaTratamiento
        modo={modo}
        pacienteId={7}
        pacienteNombre="Ana Paz"
        catalogo={CATALOGO}
        tratamiento={
          modo === "editar"
            ? ({ id: 1, nombre: "Tirzepatida", unidadDosis: "UI", presentacion: { mg: 15, ml: 0.5, mgPorMl: 30, mgPorUi: 0.3 }, cambiosDeProducto: 0, registros: [] } as never)
            : null
        }
        ultimoControl={null}
        onCerrar={() => {}}
        onGuardado={onGuardado}
      />
    </MemoryRouter>,
  );
  return { onGuardado };
}

const escribir = (etiqueta: string | RegExp, valor: string) => fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: valor } });
const iniciar = () => fireEvent.click(screen.getByRole("button", { name: /^Iniciar tratamiento/ }));

beforeEach(() => api.iniciar.mockReset());

describe("Iniciar tratamiento: ¿Cuántos viales compró?", () => {
  it("es opcional y ninguno viene marcado", () => {
    abrir();
    expect(screen.getByText("¿Cuántos viales compró?")).toBeInTheDocument();
    for (const n of ["1", "2", "3", "4", "Otro"]) {
      expect(screen.getByRole("button", { name: n })).toHaveAttribute("aria-pressed", "false");
    }
    expect(screen.getByText("Para ir descontando cada dosis y saber cuánto le queda.")).toBeInTheDocument();
  });

  it("otro toque sobre el marcado lo desmarca", () => {
    abrir();
    fireEvent.click(screen.getByRole("button", { name: "3" }));
    expect(screen.getByRole("button", { name: "3" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "3" }));
    expect(screen.getByRole("button", { name: "3" })).toHaveAttribute("aria-pressed", "false");
  });

  it("manda vialesComprados junto con el vial", async () => {
    api.iniciar.mockResolvedValue({ id: 1, nombre: "Tirzepatida" } as never);
    const { onGuardado } = abrir();
    escribir(/^Tratamiento$/, "Tirzepatida");
    escribir("Miligramos del vial", "15");
    escribir("Mililitros del vial", "0,5");
    fireEvent.click(screen.getByRole("radio", { name: "UI" }));
    fireEvent.click(screen.getByRole("button", { name: "4" }));
    iniciar();
    await waitFor(() => expect(onGuardado).toHaveBeenCalled());
    expect(api.iniciar).toHaveBeenCalledWith(7, expect.objectContaining({ nombre: "Tirzepatida", vialMg: 15, vialMl: 0.5, vialesComprados: 4 }));
  });

  it("sin elegir cuántos, no manda nada de viales", async () => {
    api.iniciar.mockResolvedValue({ id: 1, nombre: "Tirzepatida" } as never);
    abrir();
    escribir(/^Tratamiento$/, "Tirzepatida");
    fireEvent.click(screen.getByRole("radio", { name: "UI" }));
    iniciar();
    await waitFor(() => expect(api.iniciar).toHaveBeenCalled());
    expect(api.iniciar.mock.calls[0][1]).not.toHaveProperty("vialesComprados");
  });

  it("con viales elegidos y sin los mg del vial, marca el error y no guarda", () => {
    abrir();
    escribir(/^Tratamiento$/, "Tirzepatida");
    fireEvent.click(screen.getByRole("radio", { name: "UI" }));
    fireEvent.click(screen.getByRole("button", { name: "4" }));
    iniciar();
    expect(screen.getByText("Para contar los viales, poné de cuántos mg es el vial.")).toBeInTheDocument();
    expect(api.iniciar).not.toHaveBeenCalled();
  });

  it("en «Editar tratamiento» no sale", () => {
    abrir("editar");
    expect(screen.queryByText("¿Cuántos viales compró?")).toBeNull();
  });
});
