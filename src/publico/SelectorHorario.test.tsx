import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El cliente eligiendo día (27-dic-2026): un día cerrado se veía tachado igual
 * que uno lleno. Ahora se dice, y el sábado y el domingo con lugar se eligen
 * como cualquier otro.
 */
vi.mock("./apiReserva", () => ({ apiReserva: { disponibilidad: vi.fn() } }));

import { apiReserva } from "./apiReserva";
import SelectorHorario from "./SelectorHorario";

const pedir = vi.mocked(apiReserva.disponibilidad);
// Viernes 1 de enero de 2027: sábado 2 y domingo 3 quedan a la vista.
const HOY = "2027-01-01";
const dia = (n: number, inicios: string[] = [], cerrado?: boolean) => ({
  fecha: `2027-01-0${n}`,
  inicios,
  ...(cerrado ? { cerrado } : {}),
});
const ver = () =>
  render(
    <SelectorHorario
      sub="spa"
      sucursal="centro"
      servicioIds={[1]}
      profesionales={[]}
      profesional={null}
      onProfesional={vi.fn()}
      inicio={null}
      onInicio={vi.fn()}
      primeraFecha={HOY}
      ultimaFecha="2027-02-01"
    />,
  );

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-01T12:00:00Z") });
  pedir.mockReset();
});
afterEach(() => vi.useRealTimers());

describe("elegir el día", () => {
  it("el domingo cerrado dice «cerrado» y el lleno, «sin lugar»", async () => {
    pedir.mockResolvedValue({
      dias: [dia(1), dia(2, ["2027-01-02T13:00:00Z"]), dia(3, [], true), dia(4, ["2027-01-04T13:00:00Z"])],
    } as never);
    ver();
    expect(await screen.findByRole("button", { name: "Domingo 3 de enero, cerrado" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Viernes 1 de enero, sin lugar" })).toBeInTheDocument();
    expect(screen.getByText("Cerrado: domingo 3 de enero.")).toBeInTheDocument();
  });

  it("sábado y domingo con lugar muestran sus horas", async () => {
    pedir.mockResolvedValue({
      dias: [dia(2, ["2027-01-02T13:00:00Z"]), dia(3, ["2027-01-03T14:30:00Z"])],
    } as never);
    ver();
    fireEvent.click(await screen.findByRole("button", { name: "Domingo 3 de enero" }));
    expect(await screen.findByRole("button", { name: /10:30/ })).toBeInTheDocument();
    expect(screen.queryByText(/Cerrado/)).not.toBeInTheDocument();
  });
});
