import { describe, expect, it } from "vitest";
import { cuentaDe } from "../calculo";
import type { ClubTablero, MiembroDeMesa, Sesion, TipoMesa } from "../tipos";
import { avisoRecompensaDeMas, cuentaConClub, planDeClub } from "./cierreClub.datos";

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

const CLUB: ClubTablero = { activo: true, metaHoras: 10, premioBs: 20, diasCanje: [1, 2, 3, 4, 5, 6, 7] };

const miembro = (n: number): MiembroDeMesa => ({
  id: 1,
  nombre: "Juan",
  horas: 3,
  metaHoras: 10,
  recompensas: Array.from({ length: n }, (_, i) => ({ id: i + 1, monto: 20, venceEn: null })),
  canjeHoy: true,
  motivoNoCanje: null,
});

const cuenta = (min: number, pagos: Sesion["pagos"] = []) =>
  cuentaDe(
    { id: "1", start: 0, pausedAt: null, pausedTotal: 0, prepago: null, prev: null, consumos: [], pagos },
    POOL,
    min * 60_000,
  );

// El 16/12/2026 es miércoles.
const HASTA = new Date(2026, 11, 16, 15, 0).getTime();
const base = { club: CLUB, tipo: POOL, prepago: null, hasta: HASTA, corteMin: 0 };

describe("planDeClub", () => {
  it("sin club prendido, sin miembro o sin recompensas no hay nada que mostrar", () => {
    const c = cuenta(60);
    expect(planDeClub({ ...base, club: null, miembro: miembro(1), cuenta: c, usar: 1 }).hay).toBe(false);
    expect(planDeClub({ ...base, club: { ...CLUB, activo: false }, miembro: miembro(1), cuenta: c, usar: 1 }).hay).toBe(false);
    expect(planDeClub({ ...base, miembro: null, cuenta: c, usar: 1 }).hay).toBe(false);
    expect(planDeClub({ ...base, miembro: miembro(0), cuenta: c, usar: 1 }).hay).toBe(false);
  });

  it("arranca en 0: la recompensa no se aplica sola", () => {
    const c = cuenta(60);
    const p = planDeClub({ ...base, miembro: miembro(1), cuenta: c, usar: 0 });
    expect(p).toMatchObject({ hay: true, maximo: 1, usar: 0, canje: null, ids: [] });
    expect(cuentaConClub(c, p.canje)).toBe(c);
  });

  it("45 min (Bs 15) con una recompensa: total 0 y la recompensa se pierde en parte", () => {
    const c = cuenta(45);
    const p = planDeClub({ ...base, miembro: miembro(1), cuenta: c, usar: 1 });
    expect(p.canje).toMatchObject({ base: 15, descuento: 15, perdido: 5, total: 0 });
    expect(p.ids).toEqual([1]);
    expect(cuentaConClub(c, p.canje)).toMatchObject({ total: 0, saldo: 0, tiempoBs: 0, promo: null });
  });

  it("el total con el club es el que viaja como totalEsperado y cierra con el saldo", () => {
    const c = cuenta(120);
    const p = planDeClub({ ...base, miembro: miembro(1), cuenta: c, usar: 1 });
    const conClub = cuentaConClub(c, p.canje);
    // 2 h = Bs 40, menos la recompensa de Bs 20.
    expect(conClub.total).toBe(20);
    expect(conClub.saldo).toBe(20);
  });

  it("con pagos previos el saldo baja por lo pagado", () => {
    const c = cuenta(120, [{ id: "1", hora: 0, metodo: "Efectivo", monto: 10 }]);
    const conClub = cuentaConClub(c, planDeClub({ ...base, miembro: miembro(1), cuenta: c, usar: 1 }).canje);
    expect(conClub).toMatchObject({ total: 20, pagado: 10, saldo: 10 });
  });

  it("no ofrece más que una por hora de mesa", () => {
    expect(planDeClub({ ...base, miembro: miembro(3), cuenta: cuenta(70), usar: 3 }).maximo).toBe(1);
    expect(planDeClub({ ...base, miembro: miembro(3), cuenta: cuenta(130), usar: 3 }).maximo).toBe(2);
  });

  it("una recompensa que no descontaría nada no se ofrece", () => {
    // 1 h = Bs 20: con una recompensa de Bs 20 el tiempo ya está cubierto.
    expect(planDeClub({ ...base, miembro: miembro(2), cuenta: cuenta(120), usar: 2 }).maximo).toBe(2);
    expect(planDeClub({ ...base, miembro: miembro(2), cuenta: cuenta(61), usar: 2 }).maximo).toBe(1);
  });

  it("con una promo la base es el bruto: se compara con lo que costaría con la promo", () => {
    const c = cuenta(180);
    const p = planDeClub({ ...base, miembro: miembro(1), cuenta: c, usar: 1 });
    // 3 h = Bs 60 de lista; con promo del 10 % serían Bs 54; con la recompensa, 40.
    expect(p.canje).toMatchObject({ base: 60, total: 40 });
    expect(p.conPromo).toBe(54);
  });

  it("fuera de los días del club el control va apagado y dice por qué", () => {
    const viernes = new Date(2026, 11, 18, 15, 0).getTime();
    const p = planDeClub({
      ...base,
      club: { ...CLUB, diasCanje: [1, 2, 3] },
      hasta: viernes,
      miembro: miembro(1),
      cuenta: cuenta(60),
      usar: 1,
    });
    expect(p).toMatchObject({ hay: true, maximo: 0, usar: 0, canje: null });
    expect(p.motivoApagado).toBe("Las recompensas se canjean lunes, martes y miércoles.");
  });

  it("tiempo fijo con promo: apagado, la recompensa no se suma a otra promo", () => {
    const FIJO: TipoMesa = { ...POOL, promos: [{ id: "f", nombre: "Dos h", desde: 2, pct: 25, fijo: true, activa: true }] };
    const prepago = { min: 120, precio: 30 };
    const c = cuentaDe(
      { id: "1", start: 0, pausedAt: null, pausedTotal: 0, prepago: { ...prepago, pagado: false }, prev: null, consumos: [], pagos: [] },
      FIJO,
      120 * 60_000,
    );
    const p = planDeClub({ ...base, tipo: FIJO, prepago, miembro: miembro(1), cuenta: c, usar: 1 });
    expect(p.motivoApagado).toContain("tiempo fijo ya salió con promo");
    expect(p.canje).toBeNull();
  });

  it("ya cobrado por adelantado: no deja una recompensa que obligue a devolver plata", () => {
    const c = cuenta(60, [{ id: "1", hora: 0, metodo: "Efectivo", monto: 20 }]);
    const p = planDeClub({ ...base, miembro: miembro(1), cuenta: c, usar: 1 });
    expect(p.motivoApagado).toContain("por adelantado");
    expect(p.canje).toBeNull();
  });
});

describe("avisoRecompensaDeMas", () => {
  it("avisa con los montos reales cuando la recompensa vale más que el tiempo", () => {
    // El probador vio 45 min (Bs 15) con una recompensa de Bs 20 y el total en 0 sin aviso.
    const p = planDeClub({ ...base, miembro: miembro(1), cuenta: cuenta(45), usar: 1 });
    const aviso = avisoRecompensaDeMas(p.canje)!;
    expect(aviso).toContain("20");
    expect(aviso).toContain("15");
    expect(aviso).toContain("se pierden");
  });

  it("sin pérdida o sin canje no hay aviso", () => {
    expect(avisoRecompensaDeMas(null)).toBeNull();
    const p = planDeClub({ ...base, miembro: miembro(1), cuenta: cuenta(120), usar: 1 });
    expect(avisoRecompensaDeMas(p.canje)).toBeNull();
  });
});
