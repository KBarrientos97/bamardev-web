import { describe, expect, it } from "vitest";
import { cambioDesdeElCierre, estadoSuma, etiquetaMes, mesesParaElegir, mesPorDefecto, mesTerminado, rangoDelMes, sumaActivos, tonoDelSaldo, ultimoDia } from "./socios.datos";

describe("meses del reparto", () => {
  it("el mes por defecto es el anterior, que ya se puede repartir", () => {
    expect(mesPorDefecto("2027-03-15")).toBe("2027-02");
    // Enero mira diciembre del año anterior.
    expect(mesPorDefecto("2027-01-02")).toBe("2026-12");
  });

  it("el mes en curso no terminó; el anterior sí", () => {
    expect(mesTerminado("2027-03", "2027-03-31")).toBe(false);
    expect(mesTerminado("2027-02", "2027-03-01")).toBe(true);
  });

  it("el selector arranca en el mes en curso y baja de a uno cruzando el año", () => {
    const meses = mesesParaElegir("2027-02-10", 4);
    expect(meses).toEqual(["2027-02", "2027-01", "2026-12", "2026-11"]);
  });

  it("el rango del mes llega al último día (también en febrero bisiesto)", () => {
    expect(ultimoDia("2028-02")).toBe("2028-02-29");
    expect(rangoDelMes("2027-02")).toEqual({ desde: "2027-02-01", hasta: "2027-02-28" });
  });

  it("en un billar el rango lleva el corte de su jornada; sin corte, no lleva el campo", () => {
    expect(rangoDelMes("2027-02", 360)).toMatchObject({ corteMin: 360 });
    expect(rangoDelMes("2027-02", 0)).not.toHaveProperty("corteMin");
  });

  it("nombra el mes en español", () => {
    expect(etiquetaMes("2027-01")).toBe("enero 2027");
  });
});

describe("porcentajes de los socios", () => {
  it("suma sólo los activos", () => {
    expect(sumaActivos([{ porcentaje: 60, activo: true }, { porcentaje: 30, activo: true }, { porcentaje: 10, activo: false }])).toBe(90);
  });

  it("dice cuánto falta o cuánto se pasó, y 100 es verde", () => {
    expect(estadoSuma(100, true)).toEqual({ ok: true, texto: "Suma 100 %" });
    expect(estadoSuma(80, true)).toEqual({ ok: false, texto: "Faltan 20 %" });
    expect(estadoSuma(105, true)).toEqual({ ok: false, texto: "Te pasaste por 5 %" });
    expect(estadoSuma(0, false).ok).toBe(true);
  });

  it("33,33 + 33,33 + 33,34 cuenta como 100 aunque el binario diga otra cosa", () => {
    expect(estadoSuma(sumaActivos([{ porcentaje: 33.33, activo: true }, { porcentaje: 33.33, activo: true }, { porcentaje: 33.34, activo: true }]), true).ok).toBe(true);
  });
});

describe("el saldo de cada socio", () => {
  it("positivo se le entrega, negativo retiró de más, centavos es cero", () => {
    expect(tonoDelSaldo(2560)).toBe("entrega");
    expect(tonoDelSaldo(-760)).toBe("demas");
    expect(tonoDelSaldo(0.004)).toBe("cero");
  });
});

describe("un mes cerrado cuya ganancia cambió", () => {
  it("avisa con un cambio de medio centavo o más; no con ruido binario", () => {
    expect(cambioDesdeElCierre(12000, 11800)).toBe(true);
    expect(cambioDesdeElCierre(12000, 12000.001)).toBe(false);
  });
});
