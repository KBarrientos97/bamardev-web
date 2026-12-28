import { describe, expect, it } from "vitest";
import {
  avisoDeMes,
  diaDeSemana,
  horasExtraBien,
  leerHoras,
  renglonesDe,
  rotuloDeDia,
  textoComoGana,
  textoPagoHecho,
  totalDe,
  type CuentaPago,
} from "./pagoPersonal.datos";

const cuenta = (c: Partial<CuentaPago>): CuentaPago => ({ forma: "DIA", tarifa: 0, cantidad: 0, horasExtra: 0, valorExtra: 0, ...c });

describe("la cuenta según cómo gana: la misma del backend", () => {
  it("por hora: 32 h a Bs 12,50, y las extra en otro renglón", () => {
    const c = cuenta({ forma: "HORA", tarifa: 12.5, cantidad: 32, horasExtra: 2.5, valorExtra: 15 });
    expect(totalDe(c)).toBe(437.5);
    expect(renglonesDe(c)).toEqual(["32 h × Bs 12,50 = Bs 400,00", "2,5 h extra × Bs 15,00 = Bs 37,50"]);
  });

  it("por día: el caso de La Tacada, 450 más 5 h extra a 15 = 525", () => {
    const c = cuenta({ tarifa: 75, cantidad: 6, horasExtra: 5, valorExtra: 15 });
    expect(totalDe(c)).toBe(525);
    expect(renglonesDe(c)).toEqual(["6 días × Bs 75,00 = Bs 450,00", "5 h extra × Bs 15,00 = Bs 75,00"]);
    expect(renglonesDe(cuenta({ tarifa: 75, cantidad: 1 }))).toEqual(["1 día × Bs 75,00 = Bs 75,00"]);
  });

  it("por semana y por mes: el monto fijo, sin contar nada", () => {
    expect(renglonesDe(cuenta({ forma: "SEMANA", tarifa: 600 }))).toEqual(["La semana: Bs 600,00"]);
    const mes = cuenta({ forma: "MES", tarifa: 2500, cantidad: 9 });
    expect(totalDe(mes)).toBe(2500);
    expect(renglonesDe(mes)).toEqual(["El mes: Bs 2.500,00"]);
  });

  it("a centavos: 7,25 h a 12,35 son 89,54", () => {
    expect(totalDe(cuenta({ forma: "HORA", tarifa: 12.35, cantidad: 7.25 }))).toBe(89.54);
  });
});

describe("las horas que se teclean", () => {
  it("con coma o con punto; vacío es cero y lo que no se entiende no pasa", () => {
    expect(leerHoras("2,5")).toBe(2.5);
    expect(leerHoras("2.5")).toBe(2.5);
    expect(leerHoras("")).toBe(0);
    for (const mal of ["dos", "2,5,1", "-3", "1,125"]) expect(leerHoras(mal)).toBeNull();
  });

  it("las extra van de media en media", () => {
    expect(horasExtraBien(2.5)).toBe(true);
    expect(horasExtraBien(2.25)).toBe(false);
  });
});

describe("lo que se lee", () => {
  it("cómo gana y cada cuánto cobra", () => {
    expect(textoComoGana({ forma: "HORA", montoBs: 12.5, cada: "SEMANA" })).toBe("Gana Bs 12,50 por hora y cobra cada semana.");
    expect(textoComoGana({ forma: "MES", montoBs: 2500, cada: "MES" })).toBe("Gana Bs 2.500,00 por mes.");
    expect(textoComoGana({ forma: "DIA", montoBs: null, cada: "DIA" })).toBe("Gana por día y cobra cada día.");
  });

  it("lo que ya se le pagó, y si falta pagarlo", () => {
    const p = { texto: "23 dic, de la caja", dias: ["2026-12-23"], monto: 80, pendiente: false };
    expect(textoPagoHecho(p)).toBe("23 dic, de la caja: Bs 80,00");
    expect(textoPagoHecho({ ...p, pendiente: true })).toMatch(/\(todavía sin pagar\)$/);
  });

  it("los días, y la semana que cruza de mes", () => {
    expect(rotuloDeDia("2026-12-27")).toEqual({ nombre: "Dom", numero: 27 });
    expect(diaDeSemana("2027-01-01")).toBe(4);
    expect(avisoDeMes({ cada: "SEMANA", desde: "2026-12-21", hasta: "2026-12-27" })).toBeNull();
    expect(avisoDeMes({ cada: "SEMANA", desde: "2026-12-28", hasta: "2027-01-03" })).toMatch(/cuenta entera en enero/);
    expect(avisoDeMes({ cada: "MES", desde: "2027-01-01", hasta: "2027-01-31" })).toBeNull();
  });
});
