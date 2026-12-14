import { describe, expect, it } from "vitest";
import { promosVigentes } from "./promosHorario";
import type { Promo } from "./tipos";

const promo = (extra: Partial<Promo>): Promo => ({
  id: "p",
  nombre: "Hora feliz",
  desde: 0,
  pct: 25,
  activa: true,
  fijo: false,
  ...extra,
});
// 14-dic-2026 es lunes (hora local del navegador: el cálculo también lo es).
const en = (dia: number, h: number, m = 0) => new Date(2026, 11, dia, h, m);
const LUNES = 14;
const MARTES = 15;
const MIERCOLES = 16;
const JUEVES = 17;

describe("promosVigentes", () => {
  const lunMie = promo({ dias: [1, 2, 3], horaDesde: "14:00", horaHasta: "18:00" });

  it("el lunes a las 15:00 vale una promo de lunes a miércoles de 14 a 18", () => {
    expect(promosVigentes([lunMie], en(LUNES, 15), 0)).toHaveLength(1);
  });

  it("el jueves no vale aunque la hora caiga adentro", () => {
    expect(promosVigentes([lunMie], en(JUEVES, 15), 0)).toHaveLength(0);
  });

  it("a las 18:00 ya no vale: la hora final no entra", () => {
    expect(promosVigentes([lunMie], en(LUNES, 18), 0)).toHaveLength(0);
    expect(promosVigentes([lunMie], en(LUNES, 17, 59), 0)).toHaveLength(1);
  });

  it("la noche del martes sigue valiendo el miércoles a la 01:30 con corte 6:00", () => {
    // Es la jornada del martes: el reloj ya dice miércoles.
    const noche = promo({ dias: [2], horaDesde: "22:00", horaHasta: "02:00" });
    expect(promosVigentes([noche], en(MIERCOLES, 1, 30), 360)).toHaveLength(1);
    expect(promosVigentes([noche], en(MARTES, 23), 360)).toHaveLength(1);
    expect(promosVigentes([noche], en(MIERCOLES, 1, 30), 0)).toHaveLength(0);
    expect(promosVigentes([noche], en(MARTES, 10), 360)).toHaveLength(0);
  });

  it("sólo con días y sin horario vale todo ese día", () => {
    const finde = promo({ dias: [6, 7] });
    expect(promosVigentes([finde], en(13, 3), 0)).toHaveLength(1); // sábado
    expect(promosVigentes([finde], en(LUNES, 12), 0)).toHaveLength(0);
  });

  it("sin días ni horario rige siempre", () => {
    expect(promosVigentes([promo({})], en(JUEVES, 4), 0)).toHaveLength(1);
  });

  it("con una sola de las dos horas no hay horario: rige", () => {
    expect(promosVigentes([promo({ horaDesde: "14:00" })], en(LUNES, 3), 0)).toHaveLength(1);
  });
});
