import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CierreApi } from "../api";

/** Reportes › «Comida que sobró» (1-ene-2027): todo lo que se perdió en el período, y en qué turno. */

const cierres = vi.hoisted(() => vi.fn());
const puede = vi.hoisted(() => vi.fn(() => false));
vi.mock("../api", () => ({ apiReportes: { cierres } }));
vi.mock("../../../store/AuthContext", () => ({ useAuth: () => ({ rubro: "RESTAURANTE", puede }) }));

import { gruposVisibles } from "../catalogo";
import { ContextoReporte, type DatosReporte } from "../contexto";
import Cierres from "./Cierres";
import { hojaCierres } from "./Cierres.datos";
import ComidaQueSobro from "./ComidaQueSobro";
import { hojasSobras, resumenSobras } from "./ComidaQueSobro.datos";

const turno = (id: number, dia: number, items: [string, number][] | null, por = "Ana"): CierreApi => ({
  id,
  fecha: `${dia} ene`,
  fechaApertura: new Date(2027, 0, dia, 10).toISOString(),
  fechaCierre: new Date(2027, 0, dia, 23).toISOString(),
  cajero: "Luz",
  duracion: "13 h",
  totalDia: 100,
  apertura: 0,
  efectivo: 100,
  qr: 0,
  esperado: 100,
  conteo: 100,
  ...(items ? { sobras: { items: items.map(([nombre, cantidad]) => ({ nombre, cantidad })), por, en: 0 } } : {}),
});

const HISTORIAL = [
  turno(3, 3, [["pierna", 2], ["Arroz (porción)", 0.1], ["Ala", 0]]),
  turno(2, 2, null),
  turno(1, 1, [["Pierna", 3], ["Arroz (porción)", 0.2]]),
];

const contexto = {
  periodo: { preset: "mes", desde: "2027-01-01", hasta: "2027-01-03", cierre: 0 },
  rango: { desde: "2027-01-01", hasta: "2027-01-03" },
  sucursalNombre: "",
  sucursalArchivo: null,
  variasSucursales: false,
  registrarExportacion: () => {},
  veReporte: () => true,
} as unknown as DatosReporte;

const mostrar = (Vista: typeof ComidaQueSobro) =>
  render(
    <MemoryRouter>
      <ContextoReporte.Provider value={contexto}>
        <Vista />
      </ContextoReporte.Provider>
    </MemoryRouter>,
  );

beforeEach(() => {
  cierres.mockReset().mockResolvedValue({ performance: [], historial: HISTORIAL });
  puede.mockReset().mockReturnValue(false);
});

describe("el total del período", () => {
  it("suma cada cosa de todos los turnos, sin mezclarlas, de la que más sobró a la que menos", () => {
    const r = resumenSobras(HISTORIAL);
    expect(r).toMatchObject({ anotados: 2, turnos: 3 });
    expect(r.cosas.map((c) => [c.nombre, c.cantidad, c.turnos])).toEqual([
      ["pierna", 5, 2],
      // 0,1 + 0,2 no es 0,30000000000000004.
      ["Arroz (porción)", 0.3, 2],
    ]);
  });

  it("el Excel lleva el total y el detalle de cada turno, con los que nadie anotó", () => {
    const [total, porTurno] = hojasSobras(HISTORIAL);
    expect(total.filas).toEqual([
      ["Qué", "Cantidad", "Turnos"],
      ["pierna", 5, 2],
      ["Arroz (porción)", 0.3, 2],
    ]);
    expect(porTurno.filas).toHaveLength(4);
    expect(porTurno.filas[2]).toContain("Sin anotar");
  });
});

describe("la pantalla", () => {
  it("muestra el total, quién anotó y los turnos sin anotar", async () => {
    mostrar(ComidaQueSobro);
    const total = await screen.findByRole("region", { name: "Total del período" });
    expect(within(total).getByText("pierna")).toBeInTheDocument();
    expect(within(total).getByText("5")).toBeInTheDocument();
    expect(screen.getByText("2 de 3")).toBeInTheDocument();
    const turnos = screen.getByRole("region", { name: "Turno por turno" });
    expect(within(turnos).getByText("3 Pierna · 0,2 Arroz (porción)")).toBeInTheDocument();
    expect(within(turnos).getByText("Sin anotar")).toBeInTheDocument();
    expect(within(turnos).getAllByText("Anotó Ana")).toHaveLength(2);
    expect(screen.queryByRole("link", { name: "Mermas" })).toBeNull();
  });

  it("con las mermas de stock a la vista, dice dónde están", async () => {
    puede.mockReturnValue(true);
    mostrar(ComidaQueSobro);
    expect(await screen.findByRole("link", { name: "Mermas" })).toHaveAttribute("href", "/inventario/mermas");
  });

  it("si nadie anotó, lo dice en vez de mostrar ceros", async () => {
    cierres.mockResolvedValue({ performance: [], historial: [turno(1, 1, null)] });
    mostrar(ComidaQueSobro);
    expect(await screen.findByText("Nadie anotó lo que sobró")).toBeInTheDocument();
  });
});

describe("en la lista de Cierres de caja", () => {
  it("cada turno dice lo que sobró; el que no se anotó queda como siempre", async () => {
    mostrar(Cierres);
    expect(await screen.findByText("Comida que sobró: 3 Pierna · 0,2 Arroz (porción)")).toBeInTheDocument();
    expect(screen.getAllByText(/^Comida que sobró/)).toHaveLength(2);
  });

  it("en el Excel va una columna, sólo si alguien la anotó", () => {
    expect(hojaCierres(HISTORIAL).filas[0]).toContain("Comida que sobró");
    expect(hojaCierres([HISTORIAL[1]]).filas[0]).not.toContain("Comida que sobró");
  });
});

describe("quién ve el reporte", () => {
  const ids = (usaSobras: boolean | undefined, permisos = ["reportes.ver"]) =>
    gruposVisibles({ rubro: "RESTAURANTE", permisos, puede: () => true, incluye: () => true, usaSobras }).flatMap((g) =>
      g.fichas.map((f) => f.id),
    );
  it("sólo el negocio que la anota, y quien ve los cierres", () => {
    expect(ids(true)).toContain("comida-que-sobro");
    expect(ids(undefined)).not.toContain("comida-que-sobro");
    expect(ids(true, [])).not.toContain("comida-que-sobro");
  });
});
