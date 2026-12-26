import { describe, expect, it } from "vitest";
import {
  cercania,
  coincide,
  conCitaCambiada,
  cuantas,
  diasDelCalendario,
  mesDe,
  pasaFiltro,
  porDia,
} from "./reservas";
import type { Cita, EstadoCita } from "./tiposAgenda";

const cita = (id: number, inicio: string | null, estado: EstadoCita = "RESERVADA", extra: Partial<Cita> = {}) =>
  ({
    id,
    codigo: `COD${id}`,
    estado,
    inicio,
    nota: null,
    cliente: { id, nombre: "Kevin Barrientos", telefono: "+591 70490686" },
    lineas: [{ servicio: "Baño y corte grande", recurso: "Profesional 1" }],
    ...extra,
  }) as Cita;

describe("porDia", () => {
  it("agrupa por el día del negocio, no el de UTC, y ordena por hora", () => {
    const dias = porDia([
      cita(1, "2026-12-28T18:30:00.000Z"),
      // 23:30 del domingo en La Paz ya es lunes en UTC.
      cita(2, "2026-12-28T03:30:00.000Z"),
      cita(3, "2026-12-28T13:00:00.000Z"),
      cita(4, null),
    ]);
    expect(dias.map((d) => [d.fecha, d.citas.map((c) => c.id)])).toEqual([
      ["2026-12-27", [2]],
      ["2026-12-28", [3, 1]],
    ]);
  });
});

describe("pasaFiltro", () => {
  it("las que no se hicieron no cuentan como reservas y van en Canceladas", () => {
    for (const e of ["CANCELADA", "RECHAZADA", "EXPIRADA", "ABANDONADA"] as const) {
      expect(pasaFiltro(cita(1, null, e), "todas")).toBe(false);
      expect(pasaFiltro(cita(1, null, e), "canceladas")).toBe(true);
    }
    for (const e of ["RESERVADA", "SOLICITADA", "PENDIENTE_PAGO", "COMPLETADA", "NO_ASISTIO"] as const) {
      expect(pasaFiltro(cita(1, null, e), "todas")).toBe(true);
      expect(pasaFiltro(cita(1, null, e), "canceladas")).toBe(false);
    }
  });

  it("por aprobar y esperando pago son cosas distintas", () => {
    expect(pasaFiltro(cita(1, null, "SOLICITADA"), "aprobar")).toBe(true);
    expect(pasaFiltro(cita(1, null, "PENDIENTE_PAGO"), "aprobar")).toBe(false);
    expect(pasaFiltro(cita(1, null, "PENDIENTE_PAGO"), "pago")).toBe(true);
  });
});

describe("coincide", () => {
  const c = cita(7, null, "RESERVADA", { nota: "Mascota: Luna, caniche" });
  it.each([
    ["", true],
    ["barrientos kevin", true],
    ["BAÑO", true],
    ["bano", true],
    ["luna", true],
    ["cod7", true],
    ["704-90", true],
    ["591 7049", true],
    ["maría", false],
    ["99", false],
    ["999999", false],
  ])("«%s» → %s", (texto, da) => expect(coincide(c, texto)).toBe(da));

  it("sin teléfono a la vista no explota", () => {
    const oculto = cita(8, null, "RESERVADA", { cliente: { ...c.cliente, telefono: null } });
    expect(coincide(oculto, "70490")).toBe(false);
  });
});

describe("el calendario del mes", () => {
  it("son semanas enteras de lunes a domingo que cubren el mes", () => {
    const dic = diasDelCalendario("2026-12-01");
    expect([dic[0], dic.at(-1), dic.length]).toEqual(["2026-11-30", "2027-01-03", 35]);
    // Febrero de 2027 empieza lunes y termina domingo: cuatro semanas justas.
    const feb = diasDelCalendario("2027-02-01");
    expect([feb[0], feb.at(-1), feb.length]).toEqual(["2027-02-01", "2027-02-28", 28]);
  });

  it("pasa de año al ir y volver", () => {
    expect(mesDe("2026-12-26")).toBe("2026-12-01");
    expect(mesDe("2026-12-26", 1)).toBe("2027-01-01");
    expect(mesDe("2027-01-31", -1)).toBe("2026-12-01");
  });
});

it("dice hoy, mañana y cuántas", () => {
  expect(cercania("2026-12-31", "2026-12-31")).toBe("Hoy");
  expect(cercania("2027-01-01", "2026-12-31")).toBe("Mañana");
  expect(cercania("2027-01-02", "2026-12-31")).toBe("");
  expect([cuantas(1), cuantas(3)]).toEqual(["1 reserva", "3 reservas"]);
});

it("una cita cambiada reemplaza a la suya y no agrega otras", () => {
  const d = { citas: [cita(1, null), cita(2, null)] };
  expect(conCitaCambiada(d, cita(2, null, "CANCELADA"))?.citas.map((c) => c.estado)).toEqual(["RESERVADA", "CANCELADA"]);
  expect(conCitaCambiada(d, cita(9, null))?.citas).toHaveLength(2);
  expect(conCitaCambiada(null, cita(1, null))).toBeNull();
});
