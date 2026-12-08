import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ClaseDelDia } from "../../lib/academia/tipos";

/**
 * 7-dic: con «Marcar la llegada del docente» apagado no se ve nada de su
 * asistencia (botón, chip ni la tolerancia); la lista de estudiantes sigue.
 */

vi.mock("../../store/AuthContext", async () => {
  const { SESION_ADMIN: s } = await import("../../test/academiaFixtures");
  return { useAuth: () => ({ ...s, puede: () => true }) };
});

vi.mock("../../lib/academia/apiAcademia", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../lib/academia/apiAcademia")>();
  return { ...real, apiAcademia: { hoy: vi.fn() } };
});

import { apiAcademia } from "../../lib/academia/apiAcademia";
import ClasesDeHoy from "./ClasesDeHoy";

const CLASE: ClaseDelDia = {
  sesionId: 1,
  grupoId: 7,
  nombre: "L-V 10:00",
  carrera: "Barbería",
  materia: { orden: 2, nombre: "Degradados" },
  horaInicio: "10:00",
  horaFin: "12:00",
  aula: "Aula 2",
  sede: "Central",
  docente: "Marco Rojas",
  inscritos: 28,
  llegadaEn: null,
  atrasoMin: null,
  toleranciaMin: 10,
  lista: { pasada: false, presentes: 0, total: 28 },
};

function montar(extra: Partial<ClaseDelDia>) {
  vi.mocked(apiAcademia.hoy).mockResolvedValue({ fecha: "2026-12-07", sede: null, clases: [{ ...CLASE, ...extra }] } as never);
  return render(
    <MemoryRouter>
      <ClasesDeHoy sucursalId={null} />
    </MemoryRouter>,
  );
}

describe("Clases de hoy y la llegada del docente", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("prendida (o un backend que no lo manda): ofrece marcarla", async () => {
    montar({});
    expect(await screen.findByRole("button", { name: /Marcar llegada/ })).toBeInTheDocument();
    expect(screen.getByText(/Tolerancia: 10 min/)).toBeInTheDocument();
  });

  it("apagada: ni botón, ni estado de la llegada, ni tolerancia; la lista sigue", async () => {
    montar({ marcaLlegada: false });
    expect(await screen.findByRole("link", { name: /Pasar lista/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Marcar llegada/ })).toBeNull();
    expect(screen.queryByText(/llegada|llegó|Tolerancia/i)).toBeNull();
    expect(screen.getByText("Marco Rojas")).toBeInTheDocument();
  });

  it("sin asistencia de estudiantes: ni «Pasar lista» ni la cuenta de la lista", async () => {
    montar({ marcaAsistencia: false });
    expect(await screen.findByText("Marco Rojas")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Pasar lista/ })).toBeNull();
    expect(screen.queryByText(/Lista —/)).toBeNull();
  });
});
