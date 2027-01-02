import { describe, expect, it } from "vitest";
import type { PatronDeDia } from "./apiSueldos";
import {
  avisoDeMes,
  diaDeSemana,
  faltaEnDias,
  filaDeDia,
  horasExtraBien,
  leerHoras,
  propuestaDeDia,
  renglonesDe,
  rotuloDeDia,
  textoComoGana,
  textoPagoHecho,
  totalDe,
  type CuentaPago,
} from "./pagoPersonal.datos";

const cuenta = (c: Partial<CuentaPago>): CuentaPago => ({ forma: "DIA", tarifa: 0, cantidad: 0, porDia: null, horasExtra: 0, valorExtra: 0, ...c });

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

const PATRON: PatronDeDia[] = [
  { dia: 0, forma: "HORA", montoBs: 15 },
  { dia: 1, forma: "HORA", montoBs: 15 },
  { dia: 2, forma: "HORA", montoBs: 15 },
  { dia: 4, forma: "DIA", montoBs: 100 },
  { dia: 5, forma: "DIA", montoBs: 100 },
  { dia: 6, forma: "DIA", montoBs: 120 },
];
const porDia100 = { tarifa: 100, patron: [], horaExtraBs: 15 };
const segunDia = { tarifa: null, patron: PATRON, horaExtraBs: 20 };

describe("cada día a su precio (Kevin, 28-dic)", () => {
  it("el lunes medio día y los demás enteros, con las extra aparte", () => {
    const filas = ["2026-12-21", "2026-12-23", "2026-12-25", "2026-12-26", "2026-12-27"].map((d, i) =>
      filaDeDia(d, i === 0 ? { tipo: "MEDIO", horas: "", monto: null } : undefined, porDia100),
    );
    const c = cuenta({ tarifa: 100, cantidad: 5, porDia: filas.map((f) => f.pago), horasExtra: 5, valorExtra: 15 });
    expect(totalDe(c)).toBe(525);
    expect(renglonesDe(c)).toEqual([
      "4 días × Bs 100,00 = Bs 400,00",
      "1 medio día × Bs 50,00 = Bs 50,00",
      "5 h extra × Bs 15,00 = Bs 75,00",
    ]);
    expect(faltaEnDias(filas)).toBeNull();
  });

  it("cada día propone lo de su ficha, y las horas se juntan", () => {
    const horas = (h: string) => ({ tipo: "HORA" as const, horas: h, monto: null });
    const filas = [
      filaDeDia("2026-12-21", horas("4"), segunDia),
      filaDeDia("2026-12-22", horas("4,5"), segunDia),
      filaDeDia("2026-12-25", undefined, segunDia),
      filaDeDia("2026-12-27", undefined, segunDia),
    ];
    expect(renglonesDe(cuenta({ forma: "SEGUN_DIA", porDia: filas.map((f) => f.pago) }))).toEqual([
      "1 día × Bs 100,00 = Bs 100,00",
      "1 día × Bs 120,00 = Bs 120,00",
      "8,5 h × Bs 15,00 = Bs 127,50",
    ]);
  });

  it("cambiar un día: medio es la mitad, por hora lo que gana así o su hora extra", () => {
    const lunes = "2026-12-21";
    expect(propuestaDeDia(lunes, segunDia)).toEqual({ tipo: "HORA", monto: 15 });
    expect(propuestaDeDia(lunes, segunDia, "DIA")).toEqual({ tipo: "DIA", monto: 100 });
    expect(propuestaDeDia("2026-12-27", segunDia, "MEDIO")).toEqual({ tipo: "MEDIO", monto: 60 });
    expect(propuestaDeDia(lunes, porDia100, "HORA")).toEqual({ tipo: "HORA", monto: 15 });
    // Vino un jueves, que no está en su ficha: como sus otros días.
    expect(propuestaDeDia("2026-12-24", segunDia)).toEqual({ tipo: "DIA", monto: 100 });
    expect(propuestaDeDia("2026-12-24", { ...segunDia, patron: PATRON.slice(0, 3) })).toEqual({ tipo: "HORA", monto: 15 });
    expect(propuestaDeDia(lunes, { tarifa: null, patron: [], horaExtraBs: null }, "MEDIO")).toEqual({ tipo: "MEDIO", monto: null });
  });

  it("dice qué día falta", () => {
    const fila = (tipo: "DIA" | "HORA", horas: string, monto: string | null) => [filaDeDia("2026-12-22", { tipo, horas, monto }, segunDia)];
    expect(faltaEnDias(fila("HORA", "", null))).toBe("Poné cuántas horas trabajó el mar 22.");
    expect(faltaEnDias(fila("HORA", "25", null))).toBe("Las horas del mar 22 no se entienden.");
    expect(faltaEnDias(fila("HORA", "4", ""))).toBe("Poné cuánto se le paga la hora del mar 22.");
    expect(faltaEnDias(fila("DIA", "", "0"))).toBe("Poné cuánto se le paga el mar 22.");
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
    expect(textoComoGana({ forma: "HORA", montoBs: 12.5, porDia: [], cada: "SEMANA" })).toBe("Gana Bs 12,50 por hora y cobra cada semana.");
    expect(textoComoGana({ forma: "MES", montoBs: 2500, porDia: [], cada: "MES" })).toBe("Gana Bs 2.500,00 por mes.");
    expect(textoComoGana({ forma: "DIA", montoBs: null, porDia: [], cada: "DIA" })).toBe("Gana por día y cobra cada día.");
    expect(textoComoGana({ forma: "SEGUN_DIA", montoBs: null, porDia: PATRON, cada: "SEMANA" })).toBe(
      "Gana según el día: lun a mié Bs 15,00 la hora; vie y sáb Bs 100,00 el día; dom Bs 120,00 el día. Cobra cada semana.",
    );
    expect(textoComoGana({ forma: "SEGUN_DIA", montoBs: null, porDia: [], cada: "MES" })).toBe("Gana según el día, sin cargar. Cobra cada mes.");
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
    // Con el mes que cierra el 10, la que cruza es la del 10 de enero y no la de fin de año.
    expect(avisoDeMes({ cada: "SEMANA", desde: "2026-12-28", hasta: "2027-01-03" }, 10)).toBeNull();
    expect(avisoDeMes({ cada: "SEMANA", desde: "2027-01-08", hasta: "2027-01-14" }, 10)).toMatch(/va del 11 de enero al 10 de febrero/);
  });
});
