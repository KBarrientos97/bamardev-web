import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Las pestañas de Estudiantes y Docentes (7-dic). La bandeja de inscripciones
 * online sólo se ofrece cuando hay algo por atender.
 */

const estado = vi.hoisted(() => ({ porAtender: 0, fotos: false, secciones: [] as string[] }));

vi.mock("../../store/AuthContext", () => ({ useAuth: () => ({ usuario: null, puede: (s: string) => estado.secciones.includes(s) }) }));
vi.mock("../../lib/academia/contadorPreinscripciones", () => ({ useContadorPreinscripciones: () => estado.porAtender }));
vi.mock("../../lib/academia/usePideFotos", () => ({ usePideFotos: () => estado.fotos }));
vi.mock("../../lib/academia/usePalabras", () => ({ usePalabras: () => ({ Alumnos: "Estudiantes", Docente: "Docente" }) }));
vi.mock("../../lib/permisos", () => ({ revisaPagosEnLinea: () => false }));

import { ConPestanasDocentes, ConPestanasEstudiantes } from "./Pestanas";

const TODAS = ["academia_alumnos", "academia_preinscripciones", "academia_control", "personal", "academia_planilla"];

function montar(Pestanas: typeof ConPestanasEstudiantes, ruta: string) {
  return render(
    <MemoryRouter initialEntries={[ruta]}>
      <Pestanas>
        <p>pantalla</p>
      </Pestanas>
    </MemoryRouter>,
  );
}

const nombres = () => within(screen.getByRole("navigation")).getAllByRole("link").map((l) => l.textContent);

describe("pestañas del instituto", () => {
  afterEach(() => {
    cleanup();
    Object.assign(estado, { porAtender: 0, fotos: false, secciones: [] });
  });

  it("sin nada por atender ni fotos, Estudiantes no lleva pestañas", () => {
    estado.secciones = TODAS;
    montar(ConPestanasEstudiantes, "/academia/alumnos");
    expect(screen.getByText("pantalla")).toBeInTheDocument();
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("con inscripciones por atender aparece la bandeja con su número, y las fotos si se piden", () => {
    Object.assign(estado, { porAtender: 3, fotos: true, secciones: TODAS });
    montar(ConPestanasEstudiantes, "/academia/alumnos");
    expect(nombres()).toEqual(["Estudiantes", "Inscripciones online3", "Fotos"]);
  });

  it("estando en la bandeja la pestaña no desaparece al atender la última", () => {
    estado.secciones = TODAS;
    montar(ConPestanasEstudiantes, "/academia/preinscripciones");
    expect(nombres()).toEqual(["Estudiantes", "Inscripciones online"]);
  });

  it("los pagos son una pestaña de Docentes, sólo para quien ve la planilla", () => {
    estado.secciones = TODAS;
    montar(ConPestanasDocentes, "/academia/docentes");
    expect(nombres()).toEqual(["Docentes", "Pagos"]);
    cleanup();
    estado.secciones = ["personal"];
    montar(ConPestanasDocentes, "/academia/docentes");
    expect(screen.queryByRole("navigation")).toBeNull();
  });
});
