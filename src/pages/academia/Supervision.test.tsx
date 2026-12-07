import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FilaSupervision, Supervision as DatosSupervision } from "../../lib/academia/tipos";
import { CAMILA, grupoDetalle, MATEO } from "../../test/academiaFixtures";

/**
 * Supervisión (7-dic): números claros, un grupo a elegir y, de ese grupo, su
 * docente y cada estudiante con su pago, su uniforme y sus movimientos.
 */

vi.mock("../../store/AuthContext", async () => {
  const { SESION_ADMIN: s } = await import("../../test/academiaFixtures");
  return { useAuth: () => ({ ...s, puede: () => true }) };
});

vi.mock("../../lib/academia/useFiltroSede", () => ({ useFiltroSede: () => ({ sucursalId: null, selector: null }) }));

vi.mock("../../lib/academia/apiAcademia", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../lib/academia/apiAcademia")>();
  return { ...real, apiAcademia: { supervision: vi.fn(), grupo: vi.fn(), alumnosDelGrupo: vi.fn() } };
});

import { apiAcademia } from "../../lib/academia/apiAcademia";
import Supervision from "./Supervision";

function fila(id: number, carrera: string, docente: string | null, extra: Partial<FilaSupervision> = {}): FilaSupervision {
  return {
    grupoId: id,
    nombre: `${carrera} grupo`,
    carrera: { id, nombre: carrera },
    sede: null,
    dias: [1, 2, 3, 4, 5],
    horaInicio: "10:00",
    horaFin: "12:00",
    aula: "Aula 2",
    aulaId: 2,
    cupo: 30,
    inscripcionAbierta: true,
    modulo: { orden: 2, nombre: "Degradados", total: 3 },
    ultimo: false,
    mesLiquidacion: "2026-10",
    enCurso: true,
    docente: docente ? { personalId: id * 10, nombre: docente } : null,
    hoy: { estado: "SIN_CLASE", hora: null, presentes: 0, total: 0, llegada: null, da: null },
    asistenciaPct: 90,
    inscritos: 28,
    pagaron: 22,
    deben: 6,
    conUniforme: 20,
    ...extra,
  };
}

const DATOS: DatosSupervision = {
  fecha: "2026-12-07",
  resumen: { clasesHoy: 2, sinLista: 0, asistenciaPct: 90, estudiantes: 56, deben: 11, montoDebe: 4320, sinUniforme: 16, congelados: 2 },
  atencion: [],
  grupos: [fila(7, "Barbería", "Marco Rojas"), fila(8, "Tatuaje", "Marco Rojas"), fila(9, "Cosmetología", null)],
};

function montar() {
  vi.mocked(apiAcademia.supervision).mockResolvedValue(DATOS);
  vi.mocked(apiAcademia.grupo).mockResolvedValue(grupoDetalle());
  vi.mocked(apiAcademia.alumnosDelGrupo).mockImplementation(async (_id, filtro) => filtro === "congelados" ? {
    items: [{ ...MATEO, inscripcionId: 160, estado: "CONGELADA", alumno: { ...MATEO.alumno, id: 91, apellidos: "Rojas", nombres: "Luz" } }],
    total: 1,
    page: 1,
    pageSize: 50,
  } : {
    items: [
      { ...CAMILA, estadoPago: "SIN_PAGAR", uniforme: false, modulosFuera: [{ materiaOrden: 2, grupo: "Tatuaje L-V 10:00" }] },
      { ...MATEO, estadoPago: "PAGADO", uniforme: true, vinoDe: "Cosmetología Sábados" },
      { ...MATEO, inscripcionId: 150, alumno: { ...MATEO.alumno, id: 90, apellidos: "Zárate", nombres: "Ana" }, estadoPago: "PAGADO", uniforme: true, propio: false, grupoPropioId: 8, modulosAca: [2] },
    ],
    total: 3,
    page: 1,
    pageSize: 50,
  });
  return render(
    <MemoryRouter>
      <Supervision />
    </MemoryRouter>,
  );
}

describe("Supervisión", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("sin elegir grupo muestra los números, una fila por grupo y los docentes con sus grupos", async () => {
    montar();
    expect(await screen.findByText("56")).toBeInTheDocument();
    expect(screen.getByText("Deben el módulo")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Ver Barbería/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Ver Cosmetología/ })).toBeInTheDocument();
    // Marco lleva dos grupos (en la tabla y en «Docentes y sus grupos»); el grupo sin docente se avisa.
    expect(screen.getByText(/Docentes? y sus grupos|s y sus grupos/)).toBeInTheDocument();
    expect(screen.getAllByText("Marco Rojas").length).toBeGreaterThanOrEqual(3);
    expect(screen.getAllByText(/sin docente/i).length).toBeGreaterThan(0);
  });

  it("elegir un grupo muestra su docente y cada estudiante con pago, uniforme y movimientos", async () => {
    montar();
    await screen.findByText("56");
    fireEvent.change(screen.getByLabelText("Grupo"), { target: { value: "7" } });
    await waitFor(() => expect(screen.getByRole("list", { name: /del grupo/ })).toBeInTheDocument());
    const lista = screen.getByRole("list", { name: /del grupo/ });
    const camila = within(lista).getByText("Bustillos Rek, Camila").closest("li") as HTMLElement;
    expect(within(camila).getByText("No pagó")).toBeInTheDocument();
    expect(within(camila).getByText("No tiene")).toBeInTheDocument();
    expect(within(camila).getByText(/M2 lo cursa en Tatuaje/)).toBeInTheDocument();
    const mateo = within(lista).getByText("Andrade Villca, Mateo").closest("li") as HTMLElement;
    expect(within(mateo).getByText("Pagó")).toBeInTheDocument();
    expect(within(mateo).getByText("Tiene")).toBeInTheDocument();
    expect(within(mateo).getByText("Lo movieron desde Cosmetología Sábados")).toBeInTheDocument();
    // Los congelados también salen, marcados.
    const luz = within(lista).getByText("Rojas, Luz").closest("li") as HTMLElement;
    expect(within(luz).getByText("Congelado")).toBeInTheDocument();
    const ana = within(lista).getByText("Zárate, Ana").closest("li") as HTMLElement;
    expect(within(ana).getByText(/Viene de Tatuaje/)).toBeInTheDocument();
    // El docente del grupo (módulo en curso y por módulo).
    expect(screen.getAllByText("Marco Rojas").length).toBeGreaterThan(0);
    expect(apiAcademia.alumnosDelGrupo).toHaveBeenCalledWith(7, "todos", expect.objectContaining({ pageSize: 50 }));
  });

  it("tocar un docente lleva a su grupo", async () => {
    montar();
    await screen.findByText("56");
    const botones = screen.getAllByRole("button", { name: /Tatuaje/ });
    fireEvent.click(botones[botones.length - 1]);
    await waitFor(() => expect(screen.getByRole("list", { name: /del grupo/ })).toBeInTheDocument());
    expect(apiAcademia.alumnosDelGrupo).toHaveBeenCalledWith(8, "todos", expect.anything());
  });
});
