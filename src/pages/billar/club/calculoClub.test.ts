import { describe, expect, it } from "vitest";
import { cuentaDe } from "../calculo";
import type { Sesion, TipoMesa } from "../tipos";
import {
  acumular,
  canje,
  diaDeCanje,
  dondeSeUsaRecompensa,
  fmtTiempoClub,
  fmtTiempoClubConSigno,
  listaDeDias,
  minutosAcumulables,
  textoRecompensasDeMiembro,
  tiempoDeLista,
} from "./calculoClub";

/**
 * Los mismos casos que `bamardev-backend/src/billar/club/calculo-club.spec.ts`:
 * si un número cambia acá, cambia allá, o el cierre de la mesa le muestra al
 * cajero un total y la venta sale con otro.
 */

const POOL: TipoMesa = {
  id: "pool",
  nombre: "Pool",
  tarifa: 20,
  fraccion: 15,
  tolerancia: 3,
  minimo: 30,
  paquetes: [],
  promos: [{ id: "p3", nombre: "Promo 3 h", desde: 3, pct: 10, activa: true, fijo: false }],
};
const SIN_PROMO: TipoMesa = { ...POOL, promos: [] };
const LIBRE_25: TipoMesa = {
  ...POOL,
  promos: [{ id: "hf", nombre: "Hora feliz", desde: 0, pct: 25, activa: true, fijo: false }],
};
const FIJO_25: TipoMesa = {
  ...POOL,
  promos: [{ id: "f2", nombre: "Dos horas", desde: 2, pct: 25, activa: true, fijo: true }],
};

/** Una mesa que corre `min` minutos desde 0. */
const cuenta = (
  min: number,
  t: TipoMesa,
  prepago: { min: number; precio: number } | null = null,
  consumos: Sesion["consumos"] = [],
) =>
  cuentaDe(
    {
      id: "1",
      start: 0,
      pausedAt: null,
      pausedTotal: 0,
      prepago: prepago ? { ...prepago, pagado: false } : null,
      prev: null,
      consumos,
      pagos: [],
    },
    t,
    min * 60_000,
  );

describe("acumular", () => {
  it("paga 2 h: acumula 120 min y no hay recompensa", () => {
    expect(acumular(0, 120, 600)).toEqual({ saldo: 120, recompensas: 0 });
  });
  it("8 h + 2 h: una recompensa y el saldo queda en 0", () => {
    expect(acumular(480, 120, 600)).toEqual({ saldo: 0, recompensas: 1 });
  });
  it("9,5 h + 1 h: una recompensa y quedan 30 min (no se pierde la fracción)", () => {
    expect(acumular(570, 60, 600)).toEqual({ saldo: 30, recompensas: 1 });
  });
  it("19 h de una visita desde 3 h: dos recompensas independientes y quedan 120 min", () => {
    expect(acumular(180, 19 * 60, 600)).toEqual({ saldo: 120, recompensas: 2 });
  });
  it("un saldo negativo primero se tapa: sin recompensa hasta volver a la meta", () => {
    expect(acumular(-60, 120, 600)).toEqual({ saldo: 60, recompensas: 0 });
  });
});

describe("diaDeCanje", () => {
  const LUN_A_MIE = [1, 2, 3];
  // Mes 11 = diciembre: el 15/12/2026 es martes.
  it("un martes sí", () => {
    expect(diaDeCanje(new Date(2026, 11, 15, 15, 0), 360, LUN_A_MIE)).toBe(true);
  });
  it("un viernes no", () => {
    expect(diaDeCanje(new Date(2026, 11, 18, 15, 0), 360, LUN_A_MIE)).toBe(false);
  });
  it("el miércoles a la 1:30 con corte a las 6:00 todavía es la jornada del martes", () => {
    expect(diaDeCanje(new Date(2026, 11, 16, 1, 30), 360, [2])).toBe(true);
    // Con corte 0 (calendario) ya es miércoles.
    expect(diaDeCanje(new Date(2026, 11, 16, 1, 30), 0, [2])).toBe(false);
  });
  it("el jueves a la 1:30 es la jornada del miércoles: todavía se canjea", () => {
    expect(diaDeCanje(new Date(2026, 11, 17, 1, 30), 360, LUN_A_MIE)).toBe(true);
  });
  it("el domingo cuenta como día 7", () => {
    expect(diaDeCanje(new Date(2026, 11, 13, 15, 0), 360, [7])).toBe(true);
  });
});

describe("canje", () => {
  it("45 min (Bs 15) con una recompensa de Bs 20: descuenta 15 y se pierden 5", () => {
    const c = cuenta(45, SIN_PROMO);
    expect(c.tiempoBs).toBe(15);
    const r = canje({ c, prepago: null, t: SIN_PROMO, montos: [20] });
    expect(r).toMatchObject({ ok: true, base: 15, descuento: 15, perdido: 5, total: 0 });
  });
  it("dos recompensas en 1 h 10 min: de más (una por cada hora de mesa)", () => {
    const c = cuenta(70, SIN_PROMO);
    expect(canje({ c, prepago: null, t: SIN_PROMO, montos: [20, 20] })).toEqual({
      ok: false,
      codigo: "RECOMPENSA_DE_MAS",
    });
  });
  it("una visita corta (menos de 1 h) igual puede usar una", () => {
    expect(canje({ c: cuenta(20, SIN_PROMO), prepago: null, t: SIN_PROMO, montos: [20] }).ok).toBe(true);
  });
  it("la recompensa no toca los consumos", () => {
    const c = cuenta(60, SIN_PROMO, null, [
      { id: "1", productoId: 1, nombre: "Paceña", precio: 25, cant: 1, hora: 0 },
    ]);
    expect(canje({ c, prepago: null, t: SIN_PROMO, montos: [20] })).toMatchObject({ ok: true, descuento: 20, total: 25 });
  });
  it("con promo en tiempo libre la base es el bruto sin promo y la promo se descarta", () => {
    const c = cuenta(180, POOL);
    expect(c.tiempoBs).toBe(54);
    const r = canje({ c, prepago: null, t: POOL, montos: [20] });
    expect(r).toMatchObject({ ok: true, base: 60, descuento: 20, total: 40 });
    expect(r.ok && r.promoDescartada?.pct).toBe(10);
  });
  it("tiempo fijo con promo: no se puede, no se separa del paquete", () => {
    const prepago = { min: 120, precio: 30 };
    const c = cuenta(120, FIJO_25, prepago);
    expect(c.tiempoBs).toBe(30);
    expect(canje({ c, prepago, t: FIJO_25, montos: [20] })).toEqual({ ok: false, codigo: "RECOMPENSA_CON_PROMO" });
  });
  it("tiempo fijo sin promo: descuenta sobre lo contratado", () => {
    const prepago = { min: 60, precio: 20 };
    const c = cuenta(60, SIN_PROMO, prepago);
    expect(canje({ c, prepago, t: SIN_PROMO, montos: [20] })).toMatchObject({
      ok: true,
      base: 20,
      descuento: 20,
      total: 0,
    });
  });
});

describe("canje de a 50 centavos (21-dic)", () => {
  const POR_MINUTO: TipoMesa = { ...SIN_PROMO, fraccion: 1, tolerancia: 0 };

  it("lo que queda después de la recompensa también va de a 50: el pedazo que no llega se pierde", () => {
    // 95 min a Bs 20 = 31,67 → 32,00 de lista. Una recompensa de 18,75 deja
    // 13,25 → se cobra 13,50: la recompensa descuenta 18,50 y 0,25 no se usa.
    const c = cuenta(95, POR_MINUTO);
    expect(c.tiempoBs).toBe(32);
    const r = canje({ c, prepago: null, t: POR_MINUTO, montos: [18.75] });
    expect(r).toMatchObject({ ok: true, base: 32, descuento: 18.5, perdido: 0.25, total: 13.5 });
    expect(r.ok && r.totalExacto).toBe(12.92);
  });

  it("sin recompensa, el exacto es el de la cuenta", () => {
    const c = cuenta(95, POR_MINUTO, null, [{ id: "1", productoId: 1, nombre: "Paceña", precio: 25, cant: 1, hora: 0 }]);
    const r = canje({ c, prepago: null, t: POR_MINUTO, montos: [] });
    expect(r).toMatchObject({ ok: true, total: 57, totalExacto: 56.67 });
  });
});

describe("tiempoDeLista", () => {
  it("libre: lo cobrado más lo que la promo sacó", () => {
    expect(tiempoDeLista(cuenta(180, POOL), null, POOL)).toBe(60);
  });
  it("fijo con promo del 25 %: Bs 30 netos eran Bs 40 de lista", () => {
    const prepago = { min: 120, precio: 30 };
    expect(tiempoDeLista(cuenta(120, FIJO_25, prepago), prepago, FIJO_25)).toBe(40);
  });
});

describe("minutosAcumulables", () => {
  it("sin promo ni recompensa acumula todos los minutos cobrados", () => {
    const c = cuenta(120, SIN_PROMO);
    expect(minutosAcumulables(c, tiempoDeLista(c, null, SIN_PROMO), c.tiempoBs)).toBe(120);
  });
  it("con una promo del 25 % acumula el 75 % de los minutos", () => {
    const c = cuenta(120, LIBRE_25);
    expect(c.tiempoBs).toBe(30);
    expect(minutosAcumulables(c, tiempoDeLista(c, null, LIBRE_25), c.tiempoBs)).toBe(90);
  });
  it("una hora pagada con la recompensa no acumula", () => {
    expect(minutosAcumulables(cuenta(60, SIN_PROMO), 20, 0)).toBe(0);
  });
  it("con 2 h y media recompensa acumula su parte, sin pasarse de lo cobrado", () => {
    const c = cuenta(120, SIN_PROMO);
    expect(minutosAcumulables(c, 40, 20)).toBe(60);
    expect(minutosAcumulables(c, 40, 400)).toBe(120);
  });
  it("un tiempo de lista en cero no acumula (sin dividir por cero)", () => {
    expect(minutosAcumulables(cuenta(0, SIN_PROMO), 0, 0)).toBe(0);
  });
  // Kevin (13-dic): sumaba lo COBRADO (8 min sumaban media hora, 38 sumaban 45).
  it("suma los minutos jugados, no los cobrados", () => {
    const acumula = (c: ReturnType<typeof cuenta>) => minutosAcumulables(c, tiempoDeLista(c, null, SIN_PROMO), c.tiempoBs);
    const ocho = cuenta(8, SIN_PROMO);
    expect(ocho.cobradoMin).toBe(30);
    expect(acumula(ocho)).toBe(8);
    expect(acumula(cuenta(38, SIN_PROMO))).toBe(38);
    expect(acumula(cuenta(50, SIN_PROMO))).toBe(50);
    // 62 min con 3 de tolerancia se cobran 60: la gracia no suma.
    expect(acumula(cuenta(62, SIN_PROMO))).toBe(60);
  });
  it("una hora fija jugada 58 min suma 58, aunque se cobró la hora", () => {
    const c = cuenta(58, SIN_PROMO, { min: 60, precio: 20 });
    expect(c.cobradoMin).toBe(60);
    expect(minutosAcumulables(c, 20, 20)).toBe(58);
  });
});

describe("textos", () => {
  it("lista los días como se dicen", () => {
    expect(listaDeDias([3, 1, 2])).toBe("lunes, martes y miércoles");
    expect(listaDeDias([6])).toBe("sábado");
  });
  it("dice dónde se usa la recompensa y, si no son todos los días, cuáles", () => {
    // Kevin (13-dic) vio la recompensa «Disponible» en la ficha y no encontró
    // cómo canjearla: era sábado y el canje vive en «Finalizar mesa».
    expect(dondeSeUsaRecompensa([1, 2, 3])).toBe(
      "Se usa al finalizar su mesa, en «Usar recompensa» (lunes, martes y miércoles).",
    );
    expect(dondeSeUsaRecompensa([1, 2, 3, 4, 5, 6, 7])).toBe("Se usa al finalizar su mesa, en «Usar recompensa».");
  });
  it("las horas con coma y sin ceros de más", () => {
    expect(fmtTiempoClub(7.5)).toBe("7 h 30 min");
    expect(fmtTiempoClub(10)).toBe("10 h");
    expect(fmtTiempoClub(0.5)).toBe("30 min");
    expect(fmtTiempoClub(0)).toBe("0 min");
  });
  it("con las horas de 2 decimales del servidor vuelve a los minutos exactos", () => {
    // 599 min = 9,98 h: tiene que decir que le falta un minuto, no «10 h».
    expect(fmtTiempoClub(9.98)).toBe("9 h 59 min");
    expect(fmtTiempoClub(0.63)).toBe("38 min");
    expect(fmtTiempoClub(10 - 9.98)).toBe("1 min");
  });
  it("los movimientos llevan signo", () => {
    expect(fmtTiempoClubConSigno(38)).toBe("+38 min");
    expect(fmtTiempoClubConSigno(-600)).toBe("−10 h");
    expect(fmtTiempoClubConSigno(0)).toBe("0 min");
  });
});

describe("textoRecompensasDeMiembro", () => {
  // El 16/12/2026 es miércoles.
  const miercoles = new Date(2026, 11, 16, 15, 0);
  it("singular, plural y vacío", () => {
    expect(textoRecompensasDeMiembro(0, [1], miercoles, 0)).toBe("");
    expect(textoRecompensasDeMiembro(1, [3], miercoles, 0)).toBe(" · 1 recompensa · se canjea hoy");
    expect(textoRecompensasDeMiembro(2, [3], miercoles, 0)).toBe(" · 2 recompensas · se canjea hoy");
  });
  it("si hoy no es día de canje, dice cuáles son", () => {
    expect(textoRecompensasDeMiembro(1, [1, 2, 5], miercoles, 0)).toBe(" · 1 recompensa · se canjea lun, mar y vie");
  });
});
