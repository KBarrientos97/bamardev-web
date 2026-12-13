import { describe, expect, it } from "vitest";
import type { SueldosReporteApi } from "../../api";
import { agruparPorDia, lineaDePersona, sinSueldos, textoExtra, textoHorasTotal } from "./Sueldos.datos";

const pago = (id: number, fecha: string, monto: number, extra: Partial<SueldosReporteApi["pagos"][number]> = {}) => ({
  id,
  fecha,
  nombre: "Rosa",
  sueldoBs: monto,
  horasExtra: 0,
  horasExtraBs: 0,
  monto,
  cajera: "Pepe",
  quien: "Kevin",
  ...extra,
});

describe("el reporte de sueldos (Kevin, 13-dic)", () => {
  it("agrupa por día de jornada, del más nuevo al más viejo, y suma cada día", () => {
    const dias = agruparPorDia([pago(1, "2026-12-10", 80), pago(2, "2026-12-11", 80), pago(3, "2026-12-11", 40)]);
    expect(dias.map((d) => [d.dia, d.total])).toEqual([
      ["2026-12-11", 120],
      ["2026-12-10", 80],
    ]);
    // Un doble turno el mismo día son dos pagos en el mismo día, no dos días.
    expect(dias[0].pagos.map((p) => p.id)).toEqual([2, 3]);
  });

  it("la suma de un día no arrastra restos de punto flotante", () => {
    const dias = agruparPorDia([pago(1, "2026-12-10", 0.1), pago(2, "2026-12-10", 0.2)]);
    expect(dias[0].total).toBe(0.3);
  });

  it("la línea de una persona nombra las horas extra sólo si hubo", () => {
    expect(lineaDePersona({ pagos: 3, sueldoBs: 240, horasExtra: 2.5, horasExtraBs: 25 })).toBe("3 pagos · Bs 240 de sueldo · 2,5 h extra (Bs 25)");
    expect(lineaDePersona({ pagos: 1, sueldoBs: 80, horasExtra: 0, horasExtraBs: 0 })).toBe("1 pago · Bs 80 de sueldo");
  });

  it("el extra de un pago se dice con coma y sin «,00» de más", () => {
    expect(textoExtra({ horasExtra: 1.5, horasExtraBs: 15 })).toBe("1,5 h extra · Bs 15");
    expect(textoExtra({ horasExtra: 0, horasExtraBs: 0 })).toBeNull();
  });

  it("las horas extra totales: «0 h» si no hubo", () => {
    expect(textoHorasTotal(0)).toBe("0 h");
    expect(textoHorasTotal(4)).toBe("4 h");
  });

  it("sin pagos en pie no hay nada que mostrar; con uno, sí", () => {
    expect(sinSueldos({ total: 0, pagos: [] })).toBe(true);
    expect(sinSueldos({ total: 80, pagos: [pago(1, "2026-12-10", 80)] })).toBe(false);
  });
});
