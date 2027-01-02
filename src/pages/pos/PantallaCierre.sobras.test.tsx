import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caja, ResumenCaja } from "../../types";

/** «Comida que sobró» en el cierre (1-ene-2027): la anota el cajero antes de contar la plata. */

vi.mock("../../store/AuthContext", async () => {
  const { permisosDe } = await import("../../test/sesiones");
  return {
    useAuth: () => ({
      rubro: "RESTAURANTE",
      incluye: () => false,
      puede: () => false,
      negocio: {},
      usuario: { rol: "CAJERO", nombre: "Ericka", username: "ericka", ...permisosDe("CAJERO") },
    }),
  };
});
vi.mock("../../lib/menuDigital/useReciboNegocio", () => ({ useReciboNegocio: () => null }));
vi.mock("../../lib/api", () => ({ api: { resumenCaja: vi.fn(), cerrarCaja: vi.fn(), anotarSobras: vi.fn() } }));

import { api } from "../../lib/api";
import PantallaCierre, { CierreOk } from "./PantallaCierre";

const LISTA = ["Pierna", "Ala", "Arroz (porción)"];
const resumen = (extra: Partial<ResumenCaja> = {}): ResumenCaja => ({
  cajaId: 1,
  estado: "ABIERTA",
  montoApertura: 100,
  cantidadVentas: 0,
  totalVentas: 0,
  anuladas: 0,
  porFormaPago: [],
  efectivo: 0,
  cambioEntregado: 0,
  ingresos: 0,
  egresos: 0,
  movimientos: [],
  creditoOtorgado: 0,
  abonosCredito: 0,
  abonosEfectivo: 0,
  abonosPorFormaPago: [],
  saldoEsperado: 100,
  ...extra,
});

async function montar(r: ResumenCaja) {
  vi.mocked(api.resumenCaja).mockResolvedValue(r);
  render(
    <PantallaCierre
      caja={{ id: 7, fechaApertura: "2027-01-01T12:00:00.000Z", montoApertura: 100 } as Caja}
      onAtras={() => {}}
      onCerrada={() => {}}
    />,
  );
  await act(async () => {});
}
const boton = () => screen.getByRole("button", { name: /Comida que sobró/ });
const contar = () => fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "100" } });

beforeEach(() => vi.clearAllMocks());

describe("cierre: comida que sobró", () => {
  it("apagada (lo de fábrica), el cierre es el de siempre", async () => {
    await montar(resumen());
    expect(screen.queryByText("Comida que sobró")).not.toBeInTheDocument();
    contar();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar caja" }));
    expect(screen.getByText(/^Contaste/)).toBeInTheDocument();
  });

  it("se anota con + o escribiendo, y queda dicho en el botón sin perder lo contado", async () => {
    await montar(resumen({ sobras: { lista: LISTA, anotado: null } }));
    expect(boton()).toHaveTextContent("Todavía no la anotaste");
    contar();
    fireEvent.click(boton());
    const d = screen.getByRole("dialog");
    const mas = within(d).getByRole("button", { name: "Agregar uno de Pierna" });
    fireEvent.click(mas);
    fireEvent.click(mas);
    fireEvent.click(mas);
    fireEvent.change(within(d).getByLabelText("Cuánto sobró de Arroz (porción)"), { target: { value: "1,5" } });
    const items = [
      { nombre: "Pierna", cantidad: 3 },
      { nombre: "Ala", cantidad: 0 },
      { nombre: "Arroz (porción)", cantidad: 1.5 },
    ];
    vi.mocked(api.anotarSobras).mockResolvedValue({ lista: LISTA, anotado: { items, por: "Ericka", en: 1 } });
    fireEvent.click(within(d).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(api.anotarSobras).toHaveBeenCalledWith(7, items);
    expect(boton()).toHaveTextContent("3 Pierna · 1,5 Arroz (porción)");
    expect(screen.getByPlaceholderText("0,00")).toHaveValue("100");
    expect(api.resumenCaja).toHaveBeenCalledTimes(1);
  });

  it("con todo en 0 el botón dice «No sobró nada», y si falla no se cierra", async () => {
    await montar(resumen({ sobras: { lista: LISTA, anotado: null } }));
    fireEvent.click(boton());
    vi.mocked(api.anotarSobras).mockRejectedValue(new Error("La caja ya está cerrada"));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "No sobró nada" }));
    expect(await screen.findByText("La caja ya está cerrada")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(api.anotarSobras).toHaveBeenCalledWith(7, LISTA.map((nombre) => ({ nombre, cantidad: 0 })));
  });

  it("«Otra cosa» pide el nombre", async () => {
    await montar(resumen({ sobras: { lista: LISTA, anotado: null } }));
    fireEvent.click(boton());
    const d = screen.getByRole("dialog");
    fireEvent.click(within(d).getByRole("button", { name: "+ Otra cosa" }));
    fireEvent.click(within(d).getByRole("button", { name: "Agregar uno de otra cosa" }));
    fireEvent.click(within(d).getByRole("button", { name: "Guardar" }));
    expect(within(d).getByText("Escribí qué es lo que sobró.")).toBeInTheDocument();
    expect(api.anotarSobras).not.toHaveBeenCalled();
  });

  it("al cerrar sin anotarla lo recuerda, pero no lo frena; anotada, no dice nada", async () => {
    await montar(resumen({ sobras: { lista: LISTA, anotado: null } }));
    contar();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar caja" }));
    expect(screen.getByText(/^Todavía no anotaste la comida que sobró\. Contaste/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sí, cerrar caja" })).toBeEnabled();
  });

  it("«Caja cerrada» dice lo que sobró", () => {
    const caja = {
      id: 7,
      fechaApertura: "2027-01-01T12:00:00.000Z",
      fechaCierre: "2027-01-02T01:00:00.000Z",
      montoApertura: 100,
      montoCierre: 100,
      montoDiferencia: 0,
      resumen: resumen({
        sobras: { lista: LISTA, anotado: { items: [{ nombre: "Pierna", cantidad: 3 }, { nombre: "Ala", cantidad: 0 }], por: "Ericka", en: 1 } },
      }),
    } as unknown as Caja;
    render(<CierreOk caja={caja} onSalir={() => {}} />);
    const s = screen.getByRole("region", { name: "Comida que sobró" });
    expect(s).toHaveTextContent("Pierna3");
    expect(s).not.toHaveTextContent("Ala");
  });
});
