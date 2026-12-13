import { describe, expect, it } from "vitest";
import { ErrorCuenta } from "./apiCuenta";
import { clasificarFalla, cronometro, llaveConForma, restanteAhora, segundosAhora, textoActualizado } from "./CuentaMesa.datos";

describe("el cronómetro del celular", () => {
  it("suma lo que pasó desde que llegó la respuesta", () => {
    expect(segundosAhora({ jugadoSeg: 2280, pausada: false, recibidoEn: 1_000, ahora: 8_900 })).toBe(2287);
  });
  it("pausada no corre", () => {
    expect(segundosAhora({ jugadoSeg: 2280, pausada: true, recibidoEn: 1_000, ahora: 99_000 })).toBe(2280);
  });
  it("un reloj atrasado no resta tiempo", () => {
    // Si el equipo corrigió su hora hacia atrás entre respuestas, no da menos que lo informado.
    expect(segundosAhora({ jugadoSeg: 100, pausada: false, recibidoEn: 50_000, ahora: 10_000 })).toBe(100);
  });
  it("el tiempo fijo resta y puede pasarse", () => {
    expect(restanteAhora({ restanteSeg: 600, pausada: false, recibidoEn: 0, ahora: 30_000 })).toBe(570);
    expect(restanteAhora({ restanteSeg: 5, pausada: false, recibidoEn: 0, ahora: 30_000 })).toBe(-25);
    expect(restanteAhora({ restanteSeg: 600, pausada: true, recibidoEn: 0, ahora: 30_000 })).toBe(600);
  });
});

describe("cronometro", () => {
  it("con y sin horas", () => {
    expect(cronometro(0)).toBe("00:00");
    expect(cronometro(2280)).toBe("38:00");
    expect(cronometro(3909)).toBe("1:05:09");
    expect(cronometro(-5)).toBe("00:00");
  });
});

describe("actualizado hace", () => {
  it("segundos y minutos", () => {
    expect(textoActualizado(0, 2_000)).toBe("Actualizado ahora");
    expect(textoActualizado(0, 5_000)).toBe("Actualizado hace 5 s");
    expect(textoActualizado(0, 130_000)).toBe("Actualizado hace 2 min");
  });
});

describe("la llave y las fallas", () => {
  it("la llave corta o con símbolos ni se pregunta", () => {
    expect(llaveConForma("corta")).toBe(false);
    expect(llaveConForma("a".repeat(32))).toBe(true);
    expect(llaveConForma("a".repeat(30) + "<>")).toBe(false);
  });
  it("404 es «no disponible»; la red o un 5xx se reintentan", () => {
    expect(clasificarFalla(new ErrorCuenta("x", 404))).toBe("noDisponible");
    expect(clasificarFalla(new ErrorCuenta("x", 500))).toBe("sinConexion");
    expect(clasificarFalla(new ErrorCuenta("x", 429))).toBe("sinConexion");
    expect(clasificarFalla(new ErrorCuenta("x", 0))).toBe("sinConexion");
    expect(clasificarFalla(new Error("x"))).toBe("sinConexion");
  });
});
