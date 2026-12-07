import { describe, expect, it } from "vitest";
import { colorLegibleParaQr, svgDeQrMarca } from "./qr";

const luminancia = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const URL = "https://link-qa.bamardev.com/academiatatuajes";

describe("QR con la marca del negocio", () => {
  it("un color claro se oscurece hasta tener contraste y uno oscuro queda como está", () => {
    for (const claro of ["#F5B301", "#FACC15", "#7DD3FC", "#A3E635"]) {
      expect(luminancia(colorLegibleParaQr(claro))).toBeLessThanOrEqual(0.1);
    }
    expect(colorLegibleParaQr("#111827")).toBe("#111827");
    expect(colorLegibleParaQr("#1E4A7A")).toBe("#1E4A7A");
  });

  it("dibuja los tres ojos y los módulos del color pedido", () => {
    const svg = svgDeQrMarca(URL, { color: "#1E4A7A" });
    expect(svg).toContain('viewBox="0 0 ');
    expect(svg.match(/stroke-width="1"/g)).toHaveLength(3);
    expect(svg).toContain('fill="#1E4A7A"');
    expect(svg).not.toContain("NaN");
  });

  it("el hueco del logo quita módulos del centro y sólo del centro", () => {
    const con = svgDeQrMarca(URL, { color: "#111827", hueco: true });
    const sin = svgDeQrMarca(URL, { color: "#111827", hueco: false });
    const cuenta = (s: string) => (s.match(/<rect x="[\d.]+" y="[\d.]+" width="0\.92"/g) ?? []).length;
    expect(cuenta(con)).toBeLessThan(cuenta(sin));
    // El hueco es el 4,8 % del área (22 % de lado): lejos del 25 % que repara el nivel Q.
    expect((cuenta(sin) - cuenta(con)) / cuenta(sin)).toBeLessThan(0.1);
  });

  it("la forma cuadrada usa módulos pegados", () => {
    expect(svgDeQrMarca(URL, { color: "#111827", forma: "cuadrado" })).toContain('width="1.02"');
  });
});
