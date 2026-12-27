import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HorarioLocal } from "../../lib/agenda/horarioLocal";

/**
 * El local abre y nadie atiende (27-dic-2026: «se quiso reservar un domingo y
 * no salían las horas»). Lo que se cuida: se dice por qué, se arregla de un
 * toque, con varios se elige a quién y la recepción no ve el botón.
 */

const sesion = vi.hoisted(() => ({ configura: true }));
vi.mock("../../store/AuthContext", () => ({
  useAuth: () => ({
    puede: (s: string) => s === "agenda_config" && sesion.configura,
    negocio: { features: ["agenda"] },
  }),
}));
vi.mock("../../lib/agenda/apiConfigAgenda", () => ({
  apiConfigAgenda: { horarioLocal: vi.fn(), completarHorario: vi.fn() },
}));

import { apiConfigAgenda } from "../../lib/agenda/apiConfigAgenda";
import { AvisoHorarioLocal, DiaSinEquipo } from "./AvisoHorarioLocal";

const api = vi.mocked(apiConfigAgenda);
const DOMINGO = "2026-12-27";
const ANA = { id: 1, nombre: "Ana" };
const BETO = { id: 2, nombre: "Beto" };

const local = (extra: Partial<HorarioLocal> = {}): HorarioLocal => ({
  sucursalId: 5,
  sucursal: "Centro",
  horario: [{ dia: 7, desde: "09:00", hasta: "19:00" }],
  faltan: [{ dia: 7, nadie: true, tramos: [{ desde: "09:00", hasta: "19:00" }] }],
  equipo: [ANA],
  ...extra,
});
const listo = (extra = {}) => ({ actualizados: [ANA], omitidos: [], sucursal: local({ faltan: [] }), ...extra });
const ver = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

beforeEach(() => {
  vi.clearAllMocks();
  sesion.configura = true;
  api.horarioLocal.mockResolvedValue([local()]);
  api.completarHorario.mockResolvedValue(listo());
});

describe("el aviso en la configuración", () => {
  it("dice qué falta y, con una sola persona, lo suma de un toque", async () => {
    const onCompletado = vi.fn();
    ver(<AvisoHorarioLocal onCompletado={onCompletado} />);
    expect(await screen.findByText(/Domingo: el local abre, pero no atiende nadie/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Sumar esas horas" }));
    expect(await screen.findByText(/ya se puede reservar en esas horas con Ana/)).toBeInTheDocument();
    expect(api.completarHorario).toHaveBeenCalledWith(5, {});
    expect(onCompletado).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Faltan horas para reservar")).not.toBeInTheDocument();
  });

  it("si coinciden no se ve nada", async () => {
    api.horarioLocal.mockResolvedValue([local({ faltan: [] })]);
    const { container } = ver(<AvisoHorarioLocal />);
    await waitFor(() => expect(api.horarioLocal).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("con varios se elige quién, y al que ya atiende en otra sede se lo nombra", async () => {
    api.horarioLocal.mockResolvedValue([local({ equipo: [ANA, BETO] })]);
    api.completarHorario.mockResolvedValue(
      listo({ actualizados: [], omitidos: [{ ...BETO, motivo: "ya atiende" }] }),
    );
    ver(<AvisoHorarioLocal />);
    fireEvent.click(await screen.findByRole("button", { name: "Sumar esas horas" }));
    fireEvent.click(await screen.findByRole("checkbox", { name: "Ana" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByText(/Beto: a esa hora ya atiende en otra sucursal/)).toBeInTheDocument();
    expect(api.completarHorario).toHaveBeenCalledWith(5, { recursoIds: [2] });
  });

  it("una punta (cierra antes) no pregunta a quién", async () => {
    api.horarioLocal.mockResolvedValue([
      local({
        equipo: [ANA, BETO],
        faltan: [{ dia: 6, nadie: false, tramos: [{ desde: "18:00", hasta: "19:00" }] }],
      }),
    ]);
    ver(<AvisoHorarioLocal />);
    expect(await screen.findByText("Sábado: de 18:00 a 19:00 no atiende nadie.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Sumar esas horas" }));
    await waitFor(() => expect(api.completarHorario).toHaveBeenCalledWith(5, {}));
  });
});

describe("el día sin horas al agendar", () => {
  it("el dueño lo abre ahí mismo, sólo ese día", async () => {
    const onAbierto = vi.fn();
    ver(<DiaSinEquipo fecha={DOMINGO} sucursalId={5} onAbierto={onAbierto} />);
    fireEvent.click(await screen.findByRole("button", { name: "Atender los domingos" }));
    await waitFor(() => expect(onAbierto).toHaveBeenCalledWith(expect.stringContaining("con Ana")));
    expect(api.completarHorario).toHaveBeenCalledWith(5, { dias: [7] });
    expect(screen.getByText("El local abre de 9:00 a 19:00.", { exact: false })).toBeInTheDocument();
  });

  it("la recepción ve por qué, sin botón ni consulta", () => {
    sesion.configura = false;
    ver(<DiaSinEquipo fecha={DOMINGO} sucursalId={5} onAbierto={vi.fn()} />);
    expect(screen.getByText("No hay horas porque los domingos no atiende nadie.")).toBeInTheDocument();
    expect(screen.getByText(/pedile a quien administra/)).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(api.horarioLocal).not.toHaveBeenCalled();
  });

  it("si el local tampoco abre, manda al horario; y con alguien elegido, lo nombra", async () => {
    api.horarioLocal.mockResolvedValue([local({ faltan: [] })]);
    ver(<DiaSinEquipo fecha={DOMINGO} sucursalId={5} quien="Ana" onAbierto={vi.fn()} />);
    expect(screen.getByText("No hay horas porque Ana no atiende los domingos.")).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "Cargar el horario" })).toBeInTheDocument();
  });
});
