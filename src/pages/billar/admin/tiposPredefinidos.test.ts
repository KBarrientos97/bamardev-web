import { describe, expect, it } from "vitest";
import { codigoDeNombre, iconoDeTipo, predefinidosQueFaltan, TIPOS_PREDEFINIDOS } from "./tiposPredefinidos";

describe("codigoDeNombre", () => {
  it("pasa a minúsculas, sin tildes y con guiones", () => {
    expect(codigoDeNombre("Dominó Grande", [])).toBe("domino-grande");
    expect(codigoDeNombre("  Ping Pong  ", [])).toBe("ping-pong");
  });

  it("deja sólo letras, números y guiones", () => {
    expect(codigoDeNombre("Mesa #1 (VIP)!", [])).toBe("mesa-1-vip");
  });

  it("no pasa de 40 letras y nunca queda vacío", () => {
    expect(codigoDeNombre("a".repeat(80), []).length).toBeLessThanOrEqual(40);
    expect(codigoDeNombre("¡¡¡", [])).toBe("tipo");
  });

  it("si choca con uno existente le suma -2, -3…", () => {
    // Un código repetido pisaría las tarifas del tipo que ya está.
    expect(codigoDeNombre("Cacho", ["cacho"])).toBe("cacho-2");
    expect(codigoDeNombre("Cacho", ["cacho", "cacho-2"])).toBe("cacho-3");
  });

  it("el sufijo no hace pasar los 40 caracteres", () => {
    const largo = "a".repeat(80);
    const primero = codigoDeNombre(largo, []);
    expect(codigoDeNombre(largo, [primero]).length).toBeLessThanOrEqual(40);
  });
});

describe("iconoDeTipo", () => {
  it("los de billar y los desconocidos usan la bola", () => {
    expect(iconoDeTipo("pool")).toBe("bola");
    expect(iconoDeTipo("carambola")).toBe("bola");
    expect(iconoDeTipo("snooker")).toBe("bola");
    expect(iconoDeTipo("lo-que-sea")).toBe("bola");
  });

  it("el cacho tiene su dado, no la bola de billar", () => {
    // El probador veía la bola en la mesa del Cacho recién creada.
    expect(iconoDeTipo("cacho")).toBe("dado");
  });

  it("la consola tiene el suyo", () => {
    expect(iconoDeTipo("consola")).toBe("pantalla");
  });
});

describe("predefinidosQueFaltan", () => {
  it("no ofrece los que ya están", () => {
    const faltan = predefinidosQueFaltan(["cacho", "pool"]).map((t) => t.codigo);
    expect(faltan).not.toContain("cacho");
    expect(faltan).toHaveLength(TIPOS_PREDEFINIDOS.length - 1);
  });
});
