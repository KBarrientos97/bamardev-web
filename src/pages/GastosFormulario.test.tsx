import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { avisaAlCerrar, historialDePrueba } from "../test/historial";
import type { CategoriaGasto, Gasto } from "../types";

/**
 * El formulario de un gasto (3-dic): el de Finanzas › Gastos, el mismo que usan
 * «Día a día» y la farmacia. Con el dedo el concepto no toma el foco solo, y
 * salir con algo escrito (o cambiado en una edición) pregunta «Salir sin
 * guardar»: la X, Cancelar, Escape y el atrás del navegador.
 */

vi.setConfig({ testTimeout: 30_000 });

vi.mock("../store/AuthContext", () => ({
  useAuth: () => ({
    usuario: { id: 1, sucursalId: null, sucursal: null, permisos: ["gastos.gestionar"] },
    negocio: { id: 1, tipoNegocio: "RESTAURANTE", features: [] },
    rubro: "RESTAURANTE",
    puede: () => true,
  }),
}));

vi.mock("../lib/api", () => ({
  api: { getSucursales: vi.fn(async () => []), crearGasto: vi.fn(), actualizarGasto: vi.fn() },
}));

import { FormGasto } from "./Gastos";

const GAS = { codigo: "GAS", nombre: "Gas", tipoCosto: "VARIABLE" } as CategoriaGasto;

const GARRAFA: Gasto = {
  id: 7,
  concepto: "Garrafa",
  categoria: "GAS",
  categoriaNombre: "Gas",
  tipoCosto: "VARIABLE",
  monto: 120,
  pagado: 0,
  saldo: 120,
  estado: "PENDIENTE",
  fecha: "2026-12-01",
  fechaVencimiento: null,
  vencido: false,
  diasAtraso: 0,
  diasParaVencer: 0,
  metodoPago: null,
  beneficiario: null,
  nota: null,
  sucursalId: null,
  sucursal: null,
  recurrente: false,
  numeroFactura: null,
  nit: null,
} as Gasto;

/** Como lo abre Finanzas › Gastos: sin decir nada del foco. */
function abrir(gasto: Gasto | null = null) {
  const onCerrar = vi.fn();
  render(
    <MemoryRouter>
      <FormGasto gasto={gasto} categorias={[GAS]} sucursalSugerida={null} onCerrar={onCerrar} onGuardado={vi.fn()} />
    </MemoryRouter>,
  );
  return { onCerrar, form: screen.getByRole("dialog", { name: gasto ? "Editar gasto" : "Nuevo gasto" }) };
}

const concepto = (form: HTMLElement) => within(form).getByRole("textbox", { name: "Concepto" });
const pregunta = () => screen.queryByRole("dialog", { name: "Salir sin guardar" });

afterEach(() => vi.unstubAllGlobals());

describe("«Nuevo gasto»: el foco", () => {
  it("con mouse, el concepto toma el foco al abrir (como siempre)", () => {
    const { form } = abrir();
    expect(concepto(form)).toHaveFocus();
  });

  it("con el dedo, ningún campo toma el foco solo (el teclado no sube)", () => {
    vi.stubGlobal("matchMedia", (q: string) => ({
      matches: q === "(hover: none) and (pointer: coarse)",
      media: q,
      addEventListener() {},
      removeEventListener() {},
    }));
    const { form } = abrir();
    expect(concepto(form)).not.toHaveFocus();
    expect(document.activeElement?.tagName).not.toBe("INPUT");
  });
});

describe("salir sin guardar", () => {
  it("un alta vacía cierra directo; con algo escrito pregunta, y Escape cierra sólo la pregunta", () => {
    const { onCerrar, form } = abrir();
    fireEvent.click(within(form).getByRole("button", { name: "Cancelar" }));
    expect(onCerrar).toHaveBeenCalledTimes(1);
    expect(pregunta()).not.toBeInTheDocument();

    fireEvent.change(concepto(form), { target: { value: "Garrafa" } });
    fireEvent.click(within(form).getByRole("button", { name: "Cancelar" }));
    expect(onCerrar).toHaveBeenCalledTimes(1);
    expect(within(pregunta()!).getByText("Tenés un gasto a medio cargar. Si salís ahora, se pierde lo que escribiste.")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(pregunta()).not.toBeInTheDocument();
    expect(onCerrar).toHaveBeenCalledTimes(1);
    expect(concepto(form)).toHaveValue("Garrafa");

    // La X también pregunta; «Salir sin guardar» cierra.
    fireEvent.click(within(form).getAllByRole("button", { name: "Cerrar" })[0]);
    fireEvent.click(within(pregunta()!).getByRole("button", { name: "Salir sin guardar" }));
    expect(onCerrar).toHaveBeenCalledTimes(2);
  });

  it("una edición sin tocar cierra directo; con un cambio pregunta", () => {
    const { onCerrar, form } = abrir(GARRAFA);
    fireEvent.click(within(form).getByRole("button", { name: "Cancelar" }));
    expect(onCerrar).toHaveBeenCalledTimes(1);

    fireEvent.change(within(form).getByRole("textbox", { name: "Nota (opcional)" }), { target: { value: "La del sábado" } });
    fireEvent.click(within(form).getByRole("button", { name: "Cancelar" }));
    expect(onCerrar).toHaveBeenCalledTimes(1);
    expect(within(pregunta()!).getByText("Tenés cambios en el gasto que todavía no guardaste. Si salís ahora, se pierden.")).toBeInTheDocument();
  });

  describe("el atrás del navegador", () => {
    let h: ReturnType<typeof historialDePrueba>;
    beforeEach(() => {
      h = historialDePrueba(5);
    });
    afterEach(() => h.limpiar());

    it("con algo escrito se queda y pregunta; «Salir sin guardar» cierra el gasto sin repetir el viaje", () => {
      const { onCerrar, form } = abrir();
      fireEvent.change(concepto(form), { target: { value: "Garrafa" } });
      h.viajar(4);
      expect(h.go).toHaveBeenCalledWith(1);
      h.viajar(5);
      expect(h.router).not.toHaveBeenCalled();
      fireEvent.click(within(pregunta()!).getByRole("button", { name: "Salir sin guardar" }));
      expect(onCerrar).toHaveBeenCalledTimes(1);
      expect(h.go).toHaveBeenCalledTimes(1);
    });

    it("sin nada escrito el atrás hace lo de siempre, y cerrar la pestaña avisa sólo con algo escrito", () => {
      const { onCerrar, form } = abrir();
      expect(avisaAlCerrar()).toBe(false);
      h.viajar(4);
      expect(h.router).toHaveBeenCalledTimes(1);
      expect(onCerrar).not.toHaveBeenCalled();
      fireEvent.change(concepto(form), { target: { value: "Garrafa" } });
      expect(avisaAlCerrar()).toBe(true);
    });
  });
});
