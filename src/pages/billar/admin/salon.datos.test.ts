import { describe, expect, it } from "vitest";
import {
  horasDeAviso,
  htmlHojaQr,
  leTocaMantenimiento,
  notaDeMantenimiento,
  renglonMantenimiento,
  textoHoras,
  urlCuenta,
} from "./salon.datos";

describe("el renglón de mantenimiento de cada mesa", () => {
  it("sin mantenimiento previo dice desde que se creó", () => {
    expect(renglonMantenimiento({ horasDeJuego: 12.5 })).toBe("12,5 h de juego desde que se creó");
  });
  it("con mantenimiento dice la fecha y la nota", () => {
    const r = renglonMantenimiento({
      horasDeJuego: 3,
      mantenimientoEn: "2026-08-12T15:00:00.000Z",
      mantenimientoNota: "Cambio de paño",
    });
    expect(r).toBe("3 h de juego desde el 12 ago · Cambio de paño");
  });
  it("una mesa sin horas dice 0 h", () => {
    expect(renglonMantenimiento({})).toBe("0 h de juego desde que se creó");
    expect(textoHoras(0)).toBe("0 h");
  });
});

describe("cuándo le toca mantenimiento", () => {
  it("sin aviso configurado nunca", () => {
    expect(leTocaMantenimiento(900, null)).toBe(false);
    expect(leTocaMantenimiento(900, undefined)).toBe(false);
  });
  it("al llegar a las horas, ya le toca", () => {
    expect(leTocaMantenimiento(199.9, 200)).toBe(false);
    expect(leTocaMantenimiento(200, 200)).toBe(true);
    expect(leTocaMantenimiento(250, 200)).toBe(true);
  });
});

describe("la nota del mantenimiento", () => {
  it("un motivo de la lista viaja tal cual", () => {
    expect(notaDeMantenimiento("Bolas", "ignorado")).toBe("Bolas");
  });
  it("«Otro» usa lo escrito, y vacío no se puede mandar", () => {
    expect(notaDeMantenimiento("Otro", "  Cambié la luz ")).toBe("Cambié la luz");
    expect(notaDeMantenimiento("Otro", "   ")).toBeNull();
  });
  it("sin elegir nada no hay nota", () => {
    expect(notaDeMantenimiento(null, "algo")).toBeNull();
  });
  it("se corta a 120 caracteres, como el backend", () => {
    expect(notaDeMantenimiento("Otro", "x".repeat(200))).toHaveLength(120);
  });
});

describe("el aviso cada N horas", () => {
  it("vacío es sin aviso", () => {
    expect(horasDeAviso("")).toEqual({ ok: true, horas: null });
    expect(horasDeAviso("  ")).toEqual({ ok: true, horas: null });
  });
  it("de 10 a 10000", () => {
    expect(horasDeAviso("200")).toEqual({ ok: true, horas: 200 });
    expect(horasDeAviso("10")).toEqual({ ok: true, horas: 10 });
    expect(horasDeAviso("9").ok).toBe(false);
    expect(horasDeAviso("10001").ok).toBe(false);
  });
  it("lo que no es entero se rechaza, no se redondea", () => {
    expect(horasDeAviso("12,5").ok).toBe(false);
    expect(horasDeAviso("abc").ok).toBe(false);
  });
});

describe("el enlace del QR", () => {
  it("es absoluto y lleva la llave", () => {
    expect(urlCuenta("https://app.ejemplo.com", "AbC_123-xyz")).toBe("https://app.ejemplo.com/mesa/AbC_123-xyz");
  });
});

describe("la hoja del QR para imprimir", () => {
  it("lleva la invitación, la mesa y el enlace, escapado", () => {
    const html = htmlHojaQr({ numero: 4, svg: "<svg></svg>", url: "https://x.com/mesa/a<b>" });
    expect(html).toContain("Escaneá y mirá tu cuenta");
    expect(html).toContain("Mesa 4");
    expect(html).toContain("<svg></svg>");
    expect(html).toContain("https://x.com/mesa/a&lt;b&gt;");
    expect(html).not.toContain("a<b>");
  });
});
