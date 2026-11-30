import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { CursoPublico, GrupoPublico } from "../../lib/academia/tipos";
import type { TonosPagina } from "../../lib/pagina/estilosPagina";
import CursosPagina from "./CursosPagina";

const grupo = (id: number, cuposLibres: number | null): GrupoPublico => ({
  id,
  sede: { id: 1, nombre: "Central" },
  dias: [1, 3, 5],
  horaInicio: `${String(7 + id).padStart(2, "0")}:00`,
  horaFin: "23:00",
  fechaInicio: "2099-01-11",
  cuposLibres,
});

const curso: CursoPublico = {
  id: 1,
  nombre: "Tatuajes",
  descripcion: null,
  horasTotales: 0,
  fotoUrl: null,
  materias: ["M1"],
  desde: 500,
  grupos: [grupo(1, 6), grupo(2, 5), grupo(3, 1), grupo(4, 0), grupo(5, null)],
};

describe("CursosPagina: el aviso de cupos", () => {
  it("avisa sólo cuando quedan 5 o menos", () => {
    render(<CursosPagina cursos={[curso]} t={{} as TonosPagina} colorBoton="#05584D" radio={12} titulo={null} escritorio={false} />);
    expect(screen.getAllByText(/^quedan \d+$|^lleno$/).map((e) => e.textContent)).toEqual(["quedan 5", "quedan 1", "lleno"]);
  });
});
