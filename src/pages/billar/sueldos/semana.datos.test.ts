import { describe, expect, it } from "vitest";
import type { PersonaSemana } from "./apiSueldos";
import { avisoDeMes, rotuloDeDia, textoCuenta, textoPagados, totalSemana } from "./semana.datos";

const persona = (pagados: PersonaSemana["pagados"]): PersonaSemana => ({
  id: 1,
  nombre: "Miguel",
  cargo: null,
  sueldoDiaBs: 100,
  horaExtraBs: 12.5,
  pagados,
  sueltos: [],
});

describe("la semana del personal", () => {
  it("la cuenta: días por sueldo más horas por su valor", () => {
    expect(totalSemana(6, 100, 1.5, 12.5)).toBe(618.75);
    expect(totalSemana(5, 80, 0, null)).toBe(400);
    expect(textoCuenta(6, 100, 1.5, 12.5)).toBe("6 días × Bs 100,00 + 1,5 h extra × Bs 12,50");
    expect(textoCuenta(1, 100, 0, null)).toBe("1 día × Bs 100,00");
    expect(textoCuenta(0, 100, 0, null)).toBe("");
  });

  it("el botón de cada día dice su nombre y su número", () => {
    expect(rotuloDeDia("2026-12-21", 0)).toEqual({ nombre: "Lun", numero: 21 });
    expect(rotuloDeDia("2027-01-03", 6)).toEqual({ nombre: "Dom", numero: 3 });
  });

  it("lo ya pagado dice de dónde salió", () => {
    expect(textoPagados(persona([]))).toBeNull();
    expect(
      textoPagados(
        persona([
          { dia: "2026-12-21", por: "CAJA", monto: 100 },
          { dia: "2026-12-22", por: "CAJA", monto: 80 },
          { dia: "2026-12-23", por: "SEMANA", monto: 100 },
        ]),
      ),
    ).toBe("De esta semana ya le pagaste 2 días de la caja (Bs 180,00) y 1 día con «Pagar la semana».");
  });

  it("la semana que cruza de mes cuenta en el que termina", () => {
    expect(avisoDeMes({ lunes: "2026-12-21", domingo: "2026-12-27" })).toBeNull();
    expect(avisoDeMes({ lunes: "2026-12-28", domingo: "2027-01-03" })).toBe(
      "Esta semana cruza de mes: cuenta entera en enero, que es cuando termina.",
    );
  });
});
