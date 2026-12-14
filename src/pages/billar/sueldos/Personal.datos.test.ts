import { describe, expect, it } from "vitest";
import type { PersonaSueldo } from "./apiSueldos";
import { cambioDeFila, errorDeAlta, hayCambioMontos, montoDeTexto, nombreLimpio, ordenarPersonal, textoDeMonto } from "./Personal.datos";

const base = { sueldoDiaBs: 80, horaExtraBs: 10 };

describe("los montos del personal (Kevin, 13-dic)", () => {
  it("un monto sin cargar es un campo vacío, no un cero", () => {
    expect(textoDeMonto(null)).toBe("");
    expect(textoDeMonto(80)).toBe("80,00");
    expect(montoDeTexto("")).toBeNull();
    expect(montoDeTexto("   ")).toBeNull();
  });

  it("«1.500» son mil quinientos y lo que no se entiende no se guarda", () => {
    expect(montoDeTexto("1.500")).toBe(1500);
    expect(montoDeTexto("80,5")).toBe(80.5);
    expect(montoDeTexto("1,2,3")).toBeUndefined();
  });

  it("«80» y «80,00» son el mismo monto: no hay cambio que guardar", () => {
    expect(hayCambioMontos(base, "80,00", "10,00")).toBe(false);
    expect(hayCambioMontos(base, "80", "10")).toBe(false);
  });

  it("cambiar un monto, o borrarlo, es un cambio", () => {
    expect(hayCambioMontos(base, "90", "10")).toBe(true);
    // Borrar el campo es dejarlo sin cargar: el servidor recibe null.
    expect(hayCambioMontos(base, "", "10")).toBe(true);
    expect(hayCambioMontos({ sueldoDiaBs: null, horaExtraBs: null }, "", "")).toBe(false);
    expect(hayCambioMontos({ sueldoDiaBs: null, horaExtraBs: null }, "50", "")).toBe(true);
  });

  it("un campo que no se entiende no cuenta como cambio ni borra el monto", () => {
    expect(cambioDeFila("1,2,3", "10")).toMatchObject({ ok: false, error: "El sueldo por día no se entiende." });
    expect(cambioDeFila("80", "x,y,z")).toMatchObject({ ok: false });
  });

  it("vacío viaja como null (sin cargar) y un monto como número", () => {
    expect(cambioDeFila("", "12,50")).toEqual({ ok: true, error: "", sueldoDiaBs: null, horaExtraBs: 12.5 });
  });
});

describe("dar de alta a alguien sin usuario", () => {
  it("el nombre pide al menos 2 letras y se limpia de espacios de más", () => {
    expect(nombreLimpio("  María   José ")).toBe("María José");
    expect(errorDeAlta("A", "", "")).toMatch(/nombre/);
    expect(errorDeAlta("Ana", "", "")).toBeNull();
  });

  it("los montos son opcionales, pero si se escriben tienen que entenderse", () => {
    expect(errorDeAlta("Ana", "80", "10")).toBeNull();
    expect(errorDeAlta("Ana", "1,2,3", "")).toMatch(/sueldo/);
    expect(errorDeAlta("Ana", "", "1,2,3")).toMatch(/hora extra/);
  });
});

describe("el orden de la lista", () => {
  it("activos primero y por nombre", () => {
    const p = (id: number, nombre: string, activo: boolean) => ({ id, nombre, activo }) as PersonaSueldo;
    expect(ordenarPersonal([p(1, "Zoe", true), p(2, "Ana", false), p(3, "Beto", true)]).map((x) => x.nombre)).toEqual(["Beto", "Zoe", "Ana"]);
  });
});
