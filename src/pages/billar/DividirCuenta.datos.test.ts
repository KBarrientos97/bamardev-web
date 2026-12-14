import { describe, expect, it } from "vitest";
import {
  conPersonas,
  errorDeNombres,
  estadoInicial,
  faltaRepartir,
  filasDe,
  leerEstado,
  partesDe,
  textoCobrar,
  type EstadoDivision,
} from "./DividirCuenta.datos";

const base = { saldo: 78, total: 78, tiempoBs: 10, hora: 0 };
const con = (cambio: Partial<EstadoDivision>): EstadoDivision => ({ ...estadoInicial(), base, ...cambio });

describe("partesDe", () => {
  it("partes iguales redondea a 50 centavos y la última absorbe", () => {
    expect(partesDe(con({ n: 3, nombres: ["a", "b", "c"], libres: ["", "", ""], pagaTiempo: [0, 1, 2] }), [])).toEqual([
      26, 26, 26,
    ]);
  });

  it("cada uno lo suyo: el caso de la captura (tiempo entre todos, cada consumo a su dueño)", () => {
    const e = conPersonas(con({ modo: "consumo", asignacion: { conti: 2, corona: 0, monster: 1 } }), 3);
    const partes = partesDe(e, [
      { id: "conti", monto: 8 },
      { id: "corona", monto: 25 },
      { id: "monster", monto: 35 },
    ]);
    expect(partes).toEqual([28.5, 38.5, 11]);
  });

  it("una mesa sin consumos queda igual que partes iguales", () => {
    const e = conPersonas(con({ modo: "consumo" }), 3);
    expect(partesDe(e, [])).toEqual(partesDe({ ...e, modo: "iguales" }, []));
  });

  it("lo ya adelantado se descuenta parejo: las partes suman el saldo, no el total", () => {
    // Total 78 con Bs 18 ya cobrados sin nombre: se divide lo que falta (60).
    const e = conPersonas(
      con({ modo: "consumo", base: { saldo: 60, total: 78, tiempoBs: 10, hora: 0 }, asignacion: { a: 0, b: 1 } }),
      2,
    );
    const partes = partesDe(e, [
      { id: "a", monto: 34 },
      { id: "b", monto: 34 },
    ]);
    expect(Math.round(partes.reduce((s, x) => s + x, 0) * 100) / 100).toBe(60);
  });

  it("montos libres son lo que se tecleó, con coma o punto", () => {
    expect(partesDe(con({ modo: "libres", libres: ["30,5", "20"] }), [])).toEqual([30.5, 20]);
  });

  it("sin base todavía, todas las partes son 0", () => {
    expect(partesDe({ ...estadoInicial(), base: null }, [])).toEqual([0, 0]);
  });
});

describe("faltaRepartir", () => {
  it("positivo si falta, negativo si se pasaron", () => {
    expect(faltaRepartir([30, 20], 78)).toBe(28);
    expect(faltaRepartir([50, 40], 78)).toBe(-12);
    expect(faltaRepartir([39, 39], 78)).toBe(0);
  });
});

describe("filasDe", () => {
  const e = conPersonas(estadoInicial(), 3);
  it("marca pagado a quien tiene un pago con su nombre y a la única restante como la última", () => {
    const filas = filasDe(e, [26, 26, 26], [{ pagador: "Persona 1", monto: 26 }]);
    expect(filas.map((f) => f.pagado)).toEqual([true, false, false]);
    expect(filas.some((f) => f.esUltima)).toBe(false);
    const dos = filasDe(e, [26, 26, 26], [
      { pagador: "Persona 1", monto: 26 },
      { pagador: "persona 2", monto: 26 },
    ]);
    expect(dos.map((f) => f.esUltima)).toEqual([false, false, true]);
  });

  it("un mixto son dos pagos con el mismo nombre: suma los dos", () => {
    const filas = filasDe(e, [26, 26, 26], [
      { pagador: "Persona 1", monto: 16 },
      { pagador: "Persona 1", monto: 10 },
    ]);
    expect(filas[0].pagadoBs).toBe(26);
  });

  it("un pago sin nombre (adelanto) no marca a nadie", () => {
    expect(filasDe(e, [26, 26, 26], [{ monto: 20 }]).every((f) => !f.pagado)).toBe(true);
  });
});

describe("conPersonas y el guardado", () => {
  it("al bajar de 4 a 3, lo asignado a la cuarta pasa a «todos»", () => {
    const e = conPersonas({ ...estadoInicial(), asignacion: {} }, 4);
    const sin = conPersonas({ ...e, asignacion: { x: 3, y: 1 } }, 3);
    expect(sin.asignacion).toEqual({ x: "todos", y: 1 });
  });

  it("no baja de 2 ni pasa de 12", () => {
    expect(conPersonas(estadoInicial(), 1).n).toBe(2);
    expect(conPersonas(estadoInicial(), 40).n).toBe(12);
  });

  it("lo guardado se lee igual y lo roto da null", () => {
    const e = conPersonas(estadoInicial(), 3);
    expect(leerEstado(JSON.stringify(e))).toEqual(e);
    expect(leerEstado("{no es json")).toBeNull();
    expect(leerEstado(JSON.stringify({ ...e, n: 99 }))).toBeNull();
    expect(leerEstado(null)).toBeNull();
  });

  it("nombres vacíos o repetidos son un error", () => {
    expect(errorDeNombres({ ...estadoInicial(), nombres: ["Ana", "ana"] })).not.toBeNull();
    expect(errorDeNombres({ ...estadoInicial(), nombres: ["Ana", " "] })).not.toBeNull();
    expect(errorDeNombres({ ...estadoInicial(), nombres: ["Ana", "Luis"] })).toBeNull();
  });
});

describe("textoCobrar (12-dic)", () => {
  it("dice el monto de la parte, o qué falta", () => {
    // El botón quedaba grande, gris y sin decir por qué no se podía cobrar.
    expect(textoCobrar(7.5, false, 0)).toMatch(/^Cobrar Bs\s?7[,.]50$/);
    expect(textoCobrar(0, false, 0)).toBe("Falta el monto");
    expect(textoCobrar(7.5, false, -1)).toBe("Te pasaste del saldo");
    expect(textoCobrar(7.5, true, 0)).toBe("Revisá los nombres");
  });
});
