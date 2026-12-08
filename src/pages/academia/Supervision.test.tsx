import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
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
  return { ...real, apiAcademia: { supervision: vi.fn(), grupo: vi.fn(), alumnosDelGrupo: vi.fn(), control: vi.fn() } };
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
    docente: docente ? { personalId: 9, nombre: docente } : null,
    hoy: { estado: "SIN_CLASE", hora: null, presentes: 0, total: 0, llegada: null, da: null },
    asistenciaPct: 90,
    inscritos: 28,
    pagaron: 22,
    deben: 6,
    enDeuda: 6,
    debeModulo: 1200,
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
      { ...CAMILA, estadoPago: "SIN_PAGAR", debeModulo: 200, venceModulo: "2026-12-15", uniforme: false, modulosFuera: [{ materiaOrden: 2, grupo: "Tatuaje L-V 10:00" }] },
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

  it("al entrar muestra los números del instituto y una tarjeta por grupo", async () => {
    montar();
    expect(await screen.findByText("56")).toBeInTheDocument();
    expect(screen.getAllByText("En deuda").length).toBeGreaterThan(0);
    // 3 grupos × 6.
    expect(screen.getByText("18")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Ver Barbería/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Ver Cosmetología/ })).toBeInTheDocument();
    expect(screen.getAllByText(/sin asignar/).length).toBeGreaterThan(0);
  });

  it("abrir un grupo no se rompe aunque el desplazamiento devuelva una promesa (Chrome)", async () => {
    const antes = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = vi.fn(() => Promise.resolve()) as never;
    try {
      montar();
      fireEvent.click(await screen.findByRole("button", { name: /Ver Barbería/ }));
      expect(await screen.findByRole("region", { name: "En deuda" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Todos los grupos" }));
      expect(await screen.findByText("56")).toBeInTheDocument();
    } finally {
      Element.prototype.scrollIntoView = antes;
    }
  });

  it("al tocar un grupo la pantalla es sólo de ese grupo, con los estudiantes separados por pago", async () => {
    montar();
    fireEvent.click(await screen.findByRole("button", { name: /Ver Barbería/ }));
    const enDeuda = await screen.findByRole("region", { name: "En deuda" });
    // Los números del instituto ya no están: no se mezclan con los del grupo.
    expect(screen.queryByText("56")).toBeNull();

    const camila = within(enDeuda).getByText("Bustillos Rek, Camila").closest("li") as HTMLElement;
    expect(within(camila).getByText("Sin uniforme")).toBeInTheDocument();
    expect(camila.textContent).toMatch(/Debe Bs 200/);
    expect(camila.textContent).toMatch(/vence/);
    expect(within(camila).getByText(/M2 lo cursa en Tatuaje/)).toBeInTheDocument();

    const alDia = screen.getByRole("region", { name: "Al día" });
    const mateo = within(alDia).getByText("Andrade Villca, Mateo").closest("li") as HTMLElement;
    expect(within(mateo).getByText("Con uniforme")).toBeInTheDocument();
    expect(within(mateo).getByText("Antes estaba en Cosmetología Sábados")).toBeInTheDocument();
    // A quien debe se le cobra desde acá; a quien está al día, no.
    const cobrar = within(camila).getByRole("link", { name: "Cobrar a Bustillos Rek, Camila" });
    expect(cobrar.getAttribute("href")).toMatch(/\/academia\/cobranza\/cobrar\?inscripcion=\d+&monto=200/);
    expect(within(alDia).queryByRole("link", { name: /Cobrar/ })).toBeNull();
    const ana = within(alDia).getByText("Zárate, Ana").closest("li") as HTMLElement;
    expect(within(ana).getByText(/Viene de Tatuaje/)).toBeInTheDocument();

    expect(within(screen.getByRole("region", { name: "Congelados" })).getByText("Rojas, Luz")).toBeInTheDocument();
    expect(screen.getAllByText("Marco Rojas").length).toBeGreaterThan(0);
    expect(apiAcademia.alumnosDelGrupo).toHaveBeenCalledWith(7, "todos", expect.objectContaining({ pageSize: 50 }));

    fireEvent.click(screen.getByRole("button", { name: "Todos los grupos" }));
    expect(await screen.findByText("56")).toBeInTheDocument();
  });

  it("la pestaña de docentes lista sus grupos y tocar uno lo abre", async () => {
    montar();
    await screen.findByText("56");
    fireEvent.click(screen.getByRole("button", { name: /^Docentes/ }));
    expect(screen.getByRole("heading", { name: /Marco Rojas/ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Sin docente/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Tatuaje · 28/ }));
    await screen.findByRole("region", { name: "En deuda" });
    expect(apiAcademia.alumnosDelGrupo).toHaveBeenCalledWith(8, "todos", expect.anything());
  });

  it("la pestaña Control trae lo que estaba en el Panel de control", async () => {
    vi.mocked(apiAcademia.control).mockResolvedValue({
      fotosPorRevisar: [],
      sobrecupos: [],
      gruposSinDocente: [],
      asistenSinPagar: [{ alumno: { id: 1, nombre: "Camila Rek" }, grupo: "Barbería", asistencias: 4, estadoPago: "SIN_PAGAR", inscritoPor: "Recepción" }],
      pagaronNoVienen: [],
      descuentosConPin: [],
      ventasAnuladas: [],
      inscripcionesPorUsuario: [],
    } as never);
    montar();
    await screen.findByText("56");
    fireEvent.click(screen.getByRole("button", { name: "Control" }));
    expect(await screen.findByText("Camila Rek")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Inscripciones por persona/ })).toBeInTheDocument();
    expect(screen.queryByText("56")).toBeNull();
  });
});
