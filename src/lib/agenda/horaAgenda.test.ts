import { describe, expect, it } from "vitest";
import { citaAgendada, inicioDeTira } from "./horaAgenda";

describe("inicioDeTira", () => {
  const domingo = "2026-12-13";

  it("arranca en hoy, aunque sea domingo", () => {
    expect(inicioDeTira(domingo, domingo)).toBe(domingo);
    expect(inicioDeTira("2026-12-19", domingo)).toBe(domingo);
  });

  it("avanza y retrocede de a 7 días contados desde hoy", () => {
    expect(inicioDeTira("2026-12-20", domingo)).toBe("2026-12-20");
    expect(inicioDeTira("2026-12-12", domingo)).toBe("2026-12-06");
    expect(inicioDeTira("2027-01-04", domingo)).toBe("2027-01-03");
  });
});

describe("citaAgendada", () => {
  // 13:00 UTC = 09:00 en Bolivia.
  const inicio = "2026-12-28T13:00:00.000Z";

  it("en el día que se está mirando alcanza con la hora", () => {
    expect(citaAgendada("Ana", inicio, "2026-12-28")).toBe("Cita agendada: Ana a las 09:00");
  });

  it("si es de otro día, dice cuál", () => {
    expect(citaAgendada("Ana", inicio, "2026-12-27")).toBe(
      "Cita agendada: Ana, el lunes 28 de diciembre a las 09:00",
    );
  });
});
