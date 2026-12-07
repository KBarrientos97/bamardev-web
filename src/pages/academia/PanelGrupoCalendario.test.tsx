import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GrupoEnCalendario } from "../../lib/academia/tipos";
import { CAMILA, grupoDetalle, MATEO } from "../../test/academiaFixtures";

/**
 * Las acciones de cada fila de «Estudiantes» del panel del grupo: en la compu
 * un ícono por acción (mover, congelar, retirar) y en el celular un «⋯» con
 * las mismas tres. Congelar tiene que estar en los dos: antes sólo se podía
 * retirar desde la tabla.
 */

vi.mock("../../store/AuthContext", async () => {
  const { SESION_SECRETARIA: s } = await import("../../test/academiaFixtures");
  return { useAuth: () => ({ ...s, puede: () => true }) };
});

vi.mock("../../lib/academia/apiAcademia", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../lib/academia/apiAcademia")>();
  return {
    ...real,
    apiAcademia: {
      grupo: vi.fn(),
      alumnosDelGrupo: vi.fn(),
    },
  };
});

import { apiAcademia } from "../../lib/academia/apiAcademia";
import PanelGrupoCalendario from "./PanelGrupoCalendario";

const GRUPO: GrupoEnCalendario = {
  grupoId: 7,
  nombre: "Barbería · L-V 10:00",
  carrera: { id: 3, nombre: "Barbería y Peluquería" },
  modulo: { orden: 2, nombre: "Degradados", total: 3 },
  ultimo: false,
  dias: [1, 2, 3, 4, 5],
  aula: "Aula 2",
  docente: { personalId: 9, nombre: "Marco Rojas" },
  inscritos: 28,
  cupo: 30,
  inscripcionAbierta: true,
  pagaronModulo: 22,
};

function montar(alumnos = [CAMILA, MATEO]) {
  vi.mocked(apiAcademia.grupo).mockResolvedValue(grupoDetalle());
  vi.mocked(apiAcademia.alumnosDelGrupo).mockResolvedValue({ items: alumnos, total: alumnos.length, page: 1, pageSize: 20 });
  return render(
    <MemoryRouter>
      <PanelGrupoCalendario
        grupo={GRUPO}
        inicio="10:00"
        fin="12:00"
        mes="2026-10"
        mesActual="2026-10"
        carreras={[]}
        inscribe
        cobra
        onCerrar={() => undefined}
        onInscribir={() => undefined}
        onCambio={() => undefined}
      />
    </MemoryRouter>,
  );
}

describe("Acciones de cada estudiante en el panel del grupo", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("la compu tiene un ícono para mover, congelar y retirar", async () => {
    montar();
    expect(await screen.findByRole("button", { name: "Mover de grupo a Bustillos Rek, Camila" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Congelar a Bustillos Rek, Camila" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retirar a Bustillos Rek, Camila" })).toBeInTheDocument();
  });

  it("congelar desde la tabla abre el pedido del motivo", async () => {
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Congelar a Bustillos Rek, Camila" }));
    expect(await screen.findByText("Congelar a Camila")).toBeInTheDocument();
  });

  it("el «⋯» del celular ofrece mover, congelar y retirar", async () => {
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Más acciones de Bustillos Rek, Camila" }));
    await waitFor(() => expect(screen.getByRole("menuitem", { name: /Mover de grupo/ })).toBeInTheDocument());
    expect(screen.getByRole("menuitem", { name: /Congelar/ })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /Retirar/ })).toBeInTheDocument();
  });

  it("un estudiante ajeno (de otro docente) sólo se puede mover, no congelar ni retirar", async () => {
    montar([{ ...CAMILA, propio: false }]);
    fireEvent.click(await screen.findByRole("button", { name: "Más acciones de Bustillos Rek, Camila" }));
    await waitFor(() => expect(screen.getByRole("menuitem", { name: /Mover de grupo/ })).toBeInTheDocument());
    expect(screen.queryByRole("menuitem", { name: /Congelar/ })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: /Retirar/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Congelar a / })).toBeNull();
  });
});
