import { describe, expect, it } from "vitest";
import { conSigno, OPCIONES_MOVIMIENTO, partesDe, textoDiferencia } from "./plata.datos";
import { textoFondoAlCerrar } from "./useFondoFijo";

describe("textoDiferencia (real − sistema)", () => {
  it("cuadra, sobra o falta", () => {
    expect(textoDiferencia(0)).toBe("Cuadra");
    expect(textoDiferencia(0.001)).toBe("Cuadra");
    expect(textoDiferencia(5)).toBe("Sobran Bs 5,00");
    expect(textoDiferencia(-8)).toBe("Faltan Bs 8,00");
  });
});

describe("conSigno", () => {
  it("con el signo menos de verdad", () => {
    expect(conSigno(69)).toBe("+Bs 69,00");
    expect(conSigno(-55)).toBe("−Bs 55,00");
  });
});

describe("partesDe", () => {
  it("un pase mueve los dos bolsillos; lo demás, uno", () => {
    expect(partesDe({ qr: 245, efectivo: -245 })).toEqual([
      { bolsillo: "QR", monto: 245 },
      { bolsillo: "EFECTIVO", monto: -245 },
    ]);
    expect(partesDe({ qr: 0, efectivo: -100 })).toEqual([{ bolsillo: "EFECTIVO", monto: -100 }]);
  });
});

describe("OPCIONES_MOVIMIENTO", () => {
  it("los dos pases traen su bolsillo; el resto se elige", () => {
    const pases = OPCIONES_MOVIMIENTO.filter((o) => o.tipo === "PASE");
    expect(pases.map((o) => o.bolsillo)).toEqual(["EFECTIVO", "QR"]);
    expect(OPCIONES_MOVIMIENTO.filter((o) => o.tipo !== "PASE").every((o) => o.bolsillo == null)).toBe(true);
    expect(new Set(OPCIONES_MOVIMIENTO.map((o) => o.clave)).size).toBe(OPCIONES_MOVIMIENTO.length);
  });
});

describe("textoFondoAlCerrar", () => {
  it("dice cuánto dejar y cuánto va al QR", () => {
    expect(textoFondoAlCerrar(300, 55)).toBe("Dejá Bs 55,00 en la caja para el próximo turno. El resto, Bs 245,00, va al QR.");
    expect(textoFondoAlCerrar(55, 55)).toBe("Dejá los Bs 55,00 en la caja para el próximo turno.");
    expect(textoFondoAlCerrar(40, 55)).toBe("Contaste menos que el fondo fijo (Bs 55,00): dejá todo en la caja.");
  });
});
