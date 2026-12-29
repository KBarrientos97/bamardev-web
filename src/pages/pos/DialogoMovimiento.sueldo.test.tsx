import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El motivo Sueldo del cuadro de movimiento (Kevin, 13-dic): en vez del monto
 * libre, el bloque que arma el total (sueldo del día + horas extra).
 */

vi.mock("../../lib/api", async () => {
  class ApiError extends Error {
    status: number;
    codigo?: string;
    constructor(mensaje: string, status: number, extra?: Record<string, unknown>) {
      super(mensaje);
      this.status = status;
      this.codigo = extra?.codigo as string | undefined;
    }
  }
  return { api: { crearMovimientoCaja: vi.fn(), resumenCaja: vi.fn() }, ApiError, qs: () => "", request: vi.fn() };
});
vi.mock("../billar/sueldos/apiSueldos", () => ({ apiSueldos: { personal: vi.fn() } }));
vi.mock("../finanzas/socios/apiSocios", () => ({ apiSocios: { paraRetiro: vi.fn().mockResolvedValue([]) } }));

import { api, ApiError } from "../../lib/api";
import { apiSueldos, type PersonaSueldo } from "../billar/sueldos/apiSueldos";
import DialogoMovimiento from "./DialogoMovimiento";
import { MOTIVOS_BILLAR } from "./motivosMovimiento";

const persona = (id: number, nombre: string, extra: Partial<PersonaSueldo> = {}): PersonaSueldo => ({
  id,
  nombre,
  cargo: null,
  conUsuario: true,
  activo: true,
  forma: "DIA",
  montoBs: 80,
  porDia: [],
  deHoy: null,
  cada: "SEMANA",
  horaExtraBs: 10,
  pagadoHoy: 0,
  pagadoAparte: null,
  ...extra,
});

async function abrir(lista: PersonaSueldo[]) {
  vi.mocked(apiSueldos.personal).mockResolvedValue(lista);
  render(<DialogoMovimiento cajaId={7} onClose={vi.fn()} onGuardado={vi.fn()} motivos={MOTIVOS_BILLAR} motivoInicial="Sueldo" />);
  await act(async () => {});
  return screen.getByRole("dialog");
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.crearMovimientoCaja).mockResolvedValue({ id: 1 } as never);
});

describe("pagar un sueldo desde el cuadro", () => {
  it("no hay campo de monto libre y el sueldo del día arranca vacío, aunque la ficha lo tenga", async () => {
    const d = await abrir([persona(1, "Rosa")]);
    expect(within(d).queryByLabelText("Monto")).toBeNull();
    fireEvent.click(within(d).getByRole("button", { name: "Rosa" }));
    const campo = within(d).getByLabelText("Sueldo del día") as HTMLInputElement;
    expect(campo.value).toBe("");
    // Se propone con el chip; no se rellena solo.
    expect(within(d).getByRole("button", { name: "Bs 80 · su sueldo del día" })).toBeInTheDocument();
  });

  it("el total es el sueldo más las horas extra y viaja con el detalle del pago", async () => {
    const d = await abrir([persona(1, "Rosa")]);
    fireEvent.click(within(d).getByRole("button", { name: "Rosa" }));
    fireEvent.click(within(d).getByRole("button", { name: "Bs 80 · su sueldo del día" }));
    const mas = within(d).getByRole("button", { name: "Una media hora más" });
    for (let i = 0; i < 4; i++) fireEvent.click(mas);
    expect(within(d).getByLabelText("Precio de la hora extra")).toHaveValue("10,00");
    expect(within(d).getByText("= Bs 20,00")).toBeInTheDocument();
    expect(within(d).getByTestId("total-sueldo").textContent).toMatch(/100,00/);
    await act(async () => {
      fireEvent.click(within(d).getByRole("button", { name: "Registrar" }));
    });
    expect(api.crearMovimientoCaja).toHaveBeenCalledWith(7, {
      tipo: "EGRESO",
      monto: 100,
      descripcion: "Sueldo",
      origen: "SUELDO",
      sueldo: { personalId: 1, sueldoBs: 80, horasExtra: 2 },
    });
  });

  it("avisa que hoy ya se le pagó, pero deja pagar de nuevo", async () => {
    const d = await abrir([persona(1, "Rosa", { pagadoHoy: 80 })]);
    fireEvent.click(within(d).getByRole("button", { name: "Rosa" }));
    expect(within(d).getByText(/Hoy ya se le pagó Bs 80/)).toBeInTheDocument();
  });

  it("avisa que lo de hoy ya está pagado con la plata guardada", async () => {
    const d = await abrir([persona(1, "Rosa", { pagadoAparte: "semana 21 al 27 dic" })]);
    fireEvent.click(within(d).getByRole("button", { name: "Rosa" }));
    expect(within(d).getByText(/Lo de hoy ya está pagado con la plata guardada \(semana 21 al 27 dic\)/)).toBeInTheDocument();
  });

  it("la hora extra se puede pagar a otro precio: 5 h a Bs 15, sin tocar su ficha", async () => {
    const d = await abrir([persona(1, "Rosa", { horaExtraBs: null })]);
    fireEvent.click(within(d).getByRole("button", { name: "Rosa" }));
    expect(within(d).getByText(/Cargá su precio en Mesas de billar → Personal/)).toBeInTheDocument();
    for (let i = 0; i < 10; i++) fireEvent.click(within(d).getByRole("button", { name: "Una media hora más" }));
    await act(async () => {
      fireEvent.click(within(d).getByRole("button", { name: "Registrar" }));
    });
    expect(screen.getByText("Poné a cuánto es la hora extra.")).toBeInTheDocument();
    fireEvent.change(within(d).getByLabelText("Precio de la hora extra"), { target: { value: "15" } });
    expect(within(d).getByTestId("total-sueldo").textContent).toMatch(/75,00/);
    await act(async () => {
      fireEvent.click(within(d).getByRole("button", { name: "Registrar" }));
    });
    expect(api.crearMovimientoCaja).toHaveBeenCalledExactlyOnceWith(
      7,
      expect.objectContaining({ monto: 75, sueldo: { personalId: 1, sueldoBs: 0, horasExtra: 5, valorHoraExtraBs: 15 } }),
    );
  });

  it("a quien gana por hora le pide las horas, con su precio puesto", async () => {
    const d = await abrir([persona(1, "Beto", { forma: "HORA", montoBs: 12.5 })]);
    fireEvent.click(within(d).getByRole("button", { name: "Beto" }));
    expect(within(d).queryByLabelText("Sueldo del día")).toBeNull();
    expect(within(d).getByLabelText("Bs por hora")).toHaveValue("12,50");
    fireEvent.change(within(d).getByLabelText("Horas trabajadas"), { target: { value: "8" } });
    expect(within(d).getByTestId("total-sueldo").textContent).toMatch(/100,00/);
    await act(async () => {
      fireEvent.click(within(d).getByRole("button", { name: "Registrar" }));
    });
    expect(api.crearMovimientoCaja).toHaveBeenCalledWith(
      7,
      expect.objectContaining({ monto: 100, sueldo: { personalId: 1, sueldoBs: 100, horasExtra: 0, horas: 8, tarifaBs: 12.5 } }),
    );
  });

  it("sin elegir a nadie no manda nada", async () => {
    const d = await abrir([persona(1, "Rosa")]);
    await act(async () => {
      fireEvent.click(within(d).getByRole("button", { name: "Registrar" }));
    });
    expect(screen.getByText("Elegí a quién se le paga.")).toBeInTheDocument();
    expect(api.crearMovimientoCaja).not.toHaveBeenCalled();
  });

  it("si el valor de la hora cambió (409 SUELDO_CAMBIO) trae la lista de nuevo y muestra el mensaje del servidor", async () => {
    const d = await abrir([persona(1, "Rosa")]);
    fireEvent.click(within(d).getByRole("button", { name: "Rosa" }));
    fireEvent.click(within(d).getByRole("button", { name: "Bs 80 · su sueldo del día" }));
    fireEvent.click(within(d).getByRole("button", { name: "Una media hora más" }));
    vi.mocked(api.crearMovimientoCaja).mockRejectedValue(
      new (ApiError as unknown as new (m: string, s: number, e: object) => Error)("El valor de su hora extra cambió: ahora son Bs 12", 409, { codigo: "SUELDO_CAMBIO" }),
    );
    vi.mocked(apiSueldos.personal).mockResolvedValue([persona(1, "Rosa", { horaExtraBs: 12 })]);
    await act(async () => {
      fireEvent.click(within(d).getByRole("button", { name: "Registrar" }));
    });
    expect(screen.getByText("El valor de su hora extra cambió: ahora son Bs 12")).toBeInTheDocument();
    expect(apiSueldos.personal).toHaveBeenCalledTimes(2);
    // El total nuevo queda a la vista antes de reintentar.
    expect(within(d).getByTestId("total-sueldo").textContent).toMatch(/86,00/);
  });

  it("con 8 personas o menos no hace falta buscador", async () => {
    const d = await abrir(Array.from({ length: 8 }, (_, i) => persona(i + 1, `Persona ${i + 1}`)));
    expect(within(d).queryByLabelText("Buscar a quién se le paga")).toBeNull();
  });

  it("con más de 8 personas hay buscador, y al elegir queda el nombre con «Cambiar»", async () => {
    const lista = Array.from({ length: 9 }, (_, i) => persona(i + 1, `Persona ${i + 1}`));
    lista[4] = persona(5, "Lucía");
    const d = await abrir(lista);
    expect(within(d).getByLabelText("Buscar a quién se le paga")).toBeInTheDocument();
    fireEvent.change(within(d).getByLabelText("Buscar a quién se le paga"), { target: { value: "lucia" } });
    fireEvent.click(within(d).getByRole("button", { name: "Lucía" }));
    expect(within(d).getByText("Lucía")).toBeInTheDocument();
    expect(within(d).getByRole("button", { name: "Cambiar" })).toBeInTheDocument();
  });
});
