import { describe, expect, it } from "vitest";
import { repartir, type EntradaReparto } from "./reparto";

// Los MISMOS casos que `src/socios/reparto.spec.ts` del backend: las dos
// funciones tienen que dar igual (el backend recalcula al cerrar el mes).

const A = { id: 1, nombre: "Ana", pct: 70 };
const B = { id: 2, nombre: "Beto", pct: 30 };

const base = (c: Partial<EntradaReparto> = {}): EntradaReparto => ({
  utilidadNeta: 0,
  perdidaAnterior: 0,
  reservaPct: 0,
  arrastrar: true,
  registrarRetiros: false,
  socios: [A, B],
  saldosAnteriores: {},
  retiros: {},
  ...c,
});

describe("repartir", () => {
  it("12.000 con 10 % de reserva y 70/30: lo que retiró cada uno da su saldo", () => {
    const r = repartir(base({ utilidadNeta: 12000, reservaPct: 10, registrarRetiros: true, retiros: { 1: 5000, 2: 4000 } }));
    expect(r.reservaBs).toBe(1200);
    expect(r.aRepartir).toBe(10800);
    const [a, b] = r.socios;
    expect(a.leToca).toBe(7560);
    expect(a.saldo).toBe(2560); // se le entrega
    expect(b.leToca).toBe(3240);
    expect(b.saldo).toBe(-760); // retiró de más
  });

  it("un mes en pérdida no reparte nada y la pérdida sigue", () => {
    const r = repartir(base({ utilidadNeta: -1500, reservaPct: 10 }));
    expect(r.aRepartir).toBe(0);
    expect(r.reservaBs).toBe(0);
    expect(r.perdidaQueSigue).toBe(1500);
    expect(r.socios.map((s) => s.leToca)).toEqual([0, 0]);
  });

  it("el mes siguiente tapa la pérdida de antes antes de repartir", () => {
    const r = repartir(base({ utilidadNeta: 4000, perdidaAnterior: 1500 }));
    expect(r.base).toBe(2500);
    expect(r.aRepartir).toBe(2500);
    expect(r.perdidaQueSigue).toBe(0);
  });

  it("si la ganancia no alcanza a tapar la pérdida de antes, lo que falta sigue", () => {
    const r = repartir(base({ utilidadNeta: 1000, perdidaAnterior: 1500 }));
    expect(r.aRepartir).toBe(0);
    expect(r.perdidaQueSigue).toBe(500);
  });

  it("con la casilla apagada la pérdida de antes no se descuenta ni sigue", () => {
    const r = repartir(base({ utilidadNeta: 4000, perdidaAnterior: 1500, arrastrar: false }));
    expect(r.base).toBe(4000);
    expect(r.aRepartir).toBe(4000);
    expect(repartir(base({ utilidadNeta: -800, arrastrar: false })).perdidaQueSigue).toBe(0);
  });

  it("100 entre 3 socios suma exacto: el último absorbe los centavos", () => {
    const r = repartir(
      base({
        utilidadNeta: 100,
        socios: [
          { id: 1, nombre: "A", pct: 33.33 },
          { id: 2, nombre: "B", pct: 33.33 },
          { id: 3, nombre: "C", pct: 33.34 },
        ],
      }),
    );
    const suma = r.socios.reduce((t, s) => t + s.leToca, 0);
    expect(Math.round(suma * 100) / 100).toBe(100);
    expect(r.socios.map((s) => s.leToca)).toEqual([33.33, 33.33, 33.34]);
  });

  it("sin retiros el saldo es lo que le toca, aunque lleguen saldos y retiros", () => {
    const r = repartir(base({ utilidadNeta: 1000, registrarRetiros: false, saldosAnteriores: { 1: 99 }, retiros: { 1: 50 } }));
    expect(r.socios[0]).toMatchObject({ saldoAnterior: 0, retirado: 0, saldo: 700 });
  });

  it("con retiros, el saldo de antes se suma", () => {
    const r = repartir(base({ utilidadNeta: 1000, registrarRetiros: true, saldosAnteriores: { 2: -760 }, retiros: { 2: 100 } }));
    expect(r.socios[1].saldo).toBe(-560); // le toca 300, debía 760 y retiró 100
  });
});
