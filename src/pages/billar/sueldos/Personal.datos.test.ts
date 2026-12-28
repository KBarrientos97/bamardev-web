import { describe, expect, it } from "vitest";
import type { PersonaSueldo } from "./apiSueldos";
import {
  borradorDe,
  cambioDeFila,
  conForma,
  conFormaDeDia,
  errorDeAlta,
  hayCambio,
  montoDeTexto,
  nombreLimpio,
  ordenarPersonal,
  PAGO_VACIO,
  textoDeMonto,
} from "./Personal.datos";

const base: Pick<PersonaSueldo, "forma" | "montoBs" | "porDia" | "cada" | "horaExtraBs"> = {
  forma: "DIA",
  montoBs: 80,
  porDia: [],
  cada: "SEMANA",
  horaExtraBs: 10,
};
const sinCargar = { ...base, montoBs: null, horaExtraBs: null };
const con = (monto: string, hora: string) => ({ ...PAGO_VACIO, monto, hora });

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
    expect(hayCambio(base, con("80,00", "10,00"))).toBe(false);
    expect(hayCambio(base, con("80", "10"))).toBe(false);
    expect(hayCambio(base, borradorDe(base))).toBe(false);
  });

  it("cambiar un monto, o borrarlo, es un cambio", () => {
    expect(hayCambio(base, con("90", "10"))).toBe(true);
    // Borrar el campo es dejarlo sin cargar: el servidor recibe null.
    expect(hayCambio(base, con("", "10"))).toBe(true);
    expect(hayCambio(sinCargar, con("", ""))).toBe(false);
    expect(hayCambio(sinCargar, con("50", ""))).toBe(true);
  });

  it("un campo que no se entiende no cuenta como cambio ni borra el monto", () => {
    expect(cambioDeFila(con("1,2,3", "10")).error).toBe("El sueldo por día no se entiende.");
    expect(cambioDeFila({ ...con("1,2,3", "10"), forma: "HORA" }).error).toBe("El sueldo por hora no se entiende.");
    expect(cambioDeFila(con("80", "x,y,z")).error).toMatch(/hora extra/);
  });

  it("vacío viaja como null (sin cargar) y un monto como número", () => {
    expect(cambioDeFila(con("", "12,50"))).toEqual({
      error: null,
      cambio: { forma: "DIA", montoBs: null, cada: "SEMANA", horaExtraBs: 12.5 },
    });
  });

  it("cambiar cómo gana vacía el monto, y al volver vuelve el suyo", () => {
    const guardado = borradorDe(base);
    const porHora = conForma(guardado, "HORA", guardado);
    expect(porHora).toEqual({ ...guardado, forma: "HORA", monto: "" });
    expect(hayCambio(base, porHora)).toBe(true);
    expect(conForma(porHora, "DIA", guardado)).toEqual(guardado);
  });

  it("según el día: lunes a miércoles por hora y viernes a domingo por día, escribiendo cada monto una vez", () => {
    const guardado = borradorDe(base);
    let b = conForma(guardado, "SEGUN_DIA", guardado);
    expect(cambioDeFila(b).error).toBe("Elegí qué días trabaja y cómo gana cada uno.");
    const poner = (dia: number, monto: string) => (b = { ...b, porDia: b.porDia.map((d, i) => (i === dia ? { ...d, monto } : d)) });
    const elegir = (dia: number, forma: "HORA" | "DIA" | "") => (b = { ...b, porDia: conFormaDeDia(b.porDia, dia, forma) });
    elegir(0, "HORA");
    expect(cambioDeFila(b).error).toBe("Poné cuánto gana el lunes.");
    poner(0, "15");
    elegir(1, "HORA");
    elegir(2, "HORA");
    elegir(4, "DIA");
    poner(4, "100");
    elegir(5, "DIA");
    elegir(6, "DIA");
    const porDia = [
      ...[0, 1, 2].map((dia) => ({ dia, forma: "HORA" as const, montoBs: 15 })),
      ...[4, 5, 6].map((dia) => ({ dia, forma: "DIA" as const, montoBs: 100 })),
    ];
    expect(cambioDeFila(b)).toEqual({ error: null, cambio: { forma: "SEGUN_DIA", montoBs: null, porDia, cada: "SEMANA", horaExtraBs: 10 } });
    // Lo guardado vuelve igual, y cambiar un solo día es un cambio.
    const ya = { ...base, forma: "SEGUN_DIA" as const, montoBs: null, porDia };
    expect(hayCambio(ya, borradorDe(ya))).toBe(false);
    expect(hayCambio(ya, { ...b, porDia: conFormaDeDia(b.porDia, 6, "") })).toBe(true);
    expect(hayCambio(ya, { ...b, porDia: b.porDia.map((d, i) => (i === 4 ? { ...d, monto: "90" } : d)) })).toBe(true);
  });

  it("el fijo por semana o por mes se paga con ese ritmo; por hora o por día, se elige", () => {
    const guardado = borradorDe(base);
    expect(conForma(guardado, "MES", guardado).cada).toBe("MES");
    expect(cambioDeFila({ ...guardado, forma: "SEMANA", cada: "MES" }).cambio.cada).toBe("SEMANA");
    expect(hayCambio(base, { ...guardado, cada: "MES" })).toBe(true);
  });
});

describe("dar de alta a alguien sin usuario", () => {
  it("el nombre pide al menos 2 letras y se limpia de espacios de más", () => {
    expect(nombreLimpio("  María   José ")).toBe("María José");
    expect(errorDeAlta("A", PAGO_VACIO)).toMatch(/nombre/);
    expect(errorDeAlta("Ana", PAGO_VACIO)).toBeNull();
  });

  it("los montos son opcionales, pero si se escriben tienen que entenderse", () => {
    expect(errorDeAlta("Ana", con("80", "10"))).toBeNull();
    expect(errorDeAlta("Ana", con("1,2,3", ""))).toMatch(/sueldo/);
    expect(errorDeAlta("Ana", con("", "1,2,3"))).toMatch(/hora extra/);
  });
});

describe("el orden de la lista", () => {
  it("activos primero y por nombre", () => {
    const p = (id: number, nombre: string, activo: boolean) => ({ id, nombre, activo }) as PersonaSueldo;
    expect(ordenarPersonal([p(1, "Zoe", true), p(2, "Ana", false), p(3, "Beto", true)]).map((x) => x.nombre)).toEqual(["Beto", "Zoe", "Ana"]);
  });
});
