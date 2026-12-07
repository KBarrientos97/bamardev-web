import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CambioDeHorario, GrupoDetalle } from "../../lib/academia/tipos";
import { grupoDetalle } from "../../test/academiaFixtures";

/**
 * Pasar un módulo a otros días: se mira primero qué cambia y recién al
 * confirmar se manda `confirmar`. Los módulos terminados no se ofrecen.
 */

vi.mock("../../store/AuthContext", async () => {
  const { SESION_SECRETARIA: s } = await import("../../test/academiaFixtures");
  return { useAuth: () => ({ ...s, puede: () => true }) };
});

vi.mock("../../lib/academia/apiAcademia", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../lib/academia/apiAcademia")>();
  return { ...real, apiAcademia: { horarioDelModulo: vi.fn() } };
});

import { apiAcademia } from "../../lib/academia/apiAcademia";
import HorarioModulo from "./HorarioModulo";

/** M1 terminado; M2 y M3 por cursar. */
function grupo(): GrupoDetalle {
  const g = grupoDetalle({ dias: [1, 3, 5] });
  const fechas = [
    ["2020-01-01", "2020-01-31"],
    ["2099-02-01", "2099-02-28"],
    ["2099-03-01", "2099-03-31"],
  ];
  return { ...g, materiasGrupo: g.materiasGrupo.map((m, i) => ({ ...m, desde: fechas[i][0], hasta: fechas[i][1] })) };
}

const PREVIA: CambioDeHorario = {
  modulo: { orden: 3, nombre: "Barba y color" },
  antes: { dias: [1, 3, 5], horaInicio: "10:00", horaFin: "12:00" },
  despues: { dias: [2, 4, 6], horaInicio: "10:00", horaFin: "12:00" },
  desde: "2099-03-02",
  hasta: "2099-03-31",
  clasesQueSeQuitan: 13,
  clasesNuevas: 12,
  estudiantes: 18,
  avisos: ["El aula ya tiene clase el martes 10:00."],
  aplicado: false,
};

function montar(g = grupo()) {
  const onCambiado = vi.fn();
  render(<HorarioModulo grupo={g} orden={3} onCerrar={() => undefined} onCambiado={onCambiado} />);
  return onCambiado;
}

const dia = (nombre: string) => fireEvent.click(screen.getByRole("button", { name: nombre }));

describe("Cambiar el horario de un módulo", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("no ofrece los módulos terminados y sin cambios no deja seguir", () => {
    montar();
    expect(screen.queryByRole("option", { name: /M1 / })).toBeNull();
    expect(screen.getByRole("option", { name: /M3 Barba y color/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ver qué cambia" })).toBeDisabled();
  });

  it("muestra qué cambia antes de hacerlo y recién ahí confirma", async () => {
    vi.mocked(apiAcademia.horarioDelModulo)
      .mockResolvedValueOnce(PREVIA)
      .mockResolvedValueOnce({ ...PREVIA, aplicado: true });
    const onCambiado = montar();
    ["Lunes", "Miércoles", "Viernes", "Martes", "Jueves", "Sábado"].forEach(dia);
    fireEvent.click(screen.getByRole("button", { name: "Ver qué cambia" }));

    expect(await screen.findByText("Martes, jueves y sábados, 10:00 a 12:00")).toBeInTheDocument();
    expect(screen.getByText(/Se quitan 13 clases y se ponen 12/)).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("El aula ya tiene clase");
    expect(vi.mocked(apiAcademia.horarioDelModulo).mock.calls[0][2]).not.toHaveProperty("confirmar");
    expect(onCambiado).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(onCambiado).toHaveBeenCalled());
    expect(apiAcademia.horarioDelModulo).toHaveBeenLastCalledWith(7, 33, {
      dias: [2, 4, 6],
      horaInicio: "10:00",
      horaFin: "12:00",
      confirmar: true,
    });
  });

  it("un módulo con horario propio puede volver al del grupo", async () => {
    vi.mocked(apiAcademia.horarioDelModulo).mockResolvedValue(PREVIA);
    const g = grupo();
    g.materiasGrupo[2] = { ...g.materiasGrupo[2], horario: { dias: [2, 4, 6], horaInicio: "10:00", horaFin: "12:00" } };
    montar(g);
    fireEvent.click(screen.getByRole("button", { name: "Volver al horario del grupo" }));
    await waitFor(() => expect(apiAcademia.horarioDelModulo).toHaveBeenCalledWith(7, 33, { delGrupo: true }));
  });
});
