import { describe, expect, it } from "vitest";
import type { CompraPorAnotar, VentaPorQr } from "./apiPlata";
import { buscarVentas, conSigno, OPCIONES_MOVIMIENTO, partesDe, pistasDelCuadre, textoDiferencia } from "./plata.datos";
import { textoFondoAlCerrar } from "./useFondoFijo";

describe("textoDiferencia (real − sistema)", () => {
  it("cuadra, sobra o falta", () => {
    expect(textoDiferencia(0)).toBe("Cuadra");
    expect(textoDiferencia(0.001)).toBe("Cuadra");
    expect(textoDiferencia(5)).toBe("Sobran Bs 5,00");
    expect(textoDiferencia(-8)).toBe("Faltan Bs 8,00");
  });
});

describe("conSigno", () => {
  it("con el signo menos de verdad", () => {
    expect(conSigno(69)).toBe("+Bs 69,00");
    expect(conSigno(-55)).toBe("−Bs 55,00");
  });
});

describe("partesDe", () => {
  it("un pase mueve los dos bolsillos; lo demás, uno", () => {
    expect(partesDe({ qr: 245, efectivo: -245 })).toEqual([
      { bolsillo: "QR", monto: 245 },
      { bolsillo: "EFECTIVO", monto: -245 },
    ]);
    expect(partesDe({ qr: 0, efectivo: -100 })).toEqual([{ bolsillo: "EFECTIVO", monto: -100 }]);
  });
});

describe("OPCIONES_MOVIMIENTO", () => {
  it("los dos pases traen su bolsillo; el resto se elige", () => {
    const pases = OPCIONES_MOVIMIENTO.filter((o) => o.tipo === "PASE");
    expect(pases.map((o) => o.bolsillo)).toEqual(["EFECTIVO", "QR"]);
    expect(OPCIONES_MOVIMIENTO.filter((o) => o.tipo !== "PASE").every((o) => o.bolsillo == null)).toBe(true);
    expect(new Set(OPCIONES_MOVIMIENTO.map((o) => o.clave)).size).toBe(OPCIONES_MOVIMIENTO.length);
  });
});

describe("textoFondoAlCerrar", () => {
  it("dice cuánto dejar y cuánto va al QR", () => {
    expect(textoFondoAlCerrar(300, 55)).toBe("Dejá Bs 55,00 en la caja para el próximo turno. El resto, Bs 245,00, va al QR.");
    expect(textoFondoAlCerrar(55, 55)).toBe("Dejá los Bs 55,00 en la caja para el próximo turno.");
    expect(textoFondoAlCerrar(40, 55)).toBe("Contaste menos que el fondo fijo (Bs 55,00): dejá todo en la caja.");
  });
});

const compra = (id: number, falta: number, contada = { qr: false, efectivo: false }): CompraPorAnotar => ({
  id,
  dia: "2026-12-26",
  titulo: `Compra ${id}`,
  total: falta,
  falta,
  contada,
});
const venta = (id: number, monto: number, titulo = "Mesa 3 · 6 Paceña"): VentaPorQr => ({
  id,
  en: "2026-12-27T02:00:00.000Z",
  titulo,
  monto,
});

describe("pistasDelCuadre: qué puede explicar que no dé", () => {
  const mirar = (p: Partial<Parameters<typeof pistasDelCuadre>[0]>) =>
    pistasDelCuadre({ dif: -392, bolsillo: "QR", compras: [], deudas: [], ventas: [], ...p });
  const claves = (p: Partial<Parameters<typeof pistasDelCuadre>[0]>) => mirar(p).map((x) => x.clave);

  it("si cuadra, nada", () => {
    expect(mirar({ dif: 0, compras: [compra(1, 10)] })).toEqual([]);
  });

  it("si falta justo una compra, muestra sólo ésa", () => {
    const pistas = mirar({ compras: [compra(1, 190), compra(2, 392)] });
    expect(pistas[0]).toMatchObject({ clave: "compras", compras: [{ id: 2 }], texto: "Es justo lo de esta compra sin anotar:" });
  });

  it("si es la suma lo dice, y si no, cuánto hay sin anotar", () => {
    expect(mirar({ dif: -582, compras: [compra(1, 190), compra(2, 392)] })[0].texto).toBe(
      "Es justo lo de estas compras sin anotar:",
    );
    expect(mirar({ dif: -50, compras: [compra(1, 190)] })[0].texto).toBe("Hay compras sin anotar por Bs 190,00:");
  });

  it("la compra de antes de contar ese bolsillo no explica nada", () => {
    const contada = compra(1, 392, { qr: true, efectivo: false });
    expect(claves({ compras: [contada] })).toEqual(["anotar"]);
    expect(claves({ compras: [contada], bolsillo: "EFECTIVO" })).toEqual(["compras", "anotar"]);
  });

  it("una venta por QR del mismo monto, sólo si al banco le falta", () => {
    const ventas = [venta(1, 20), venta(2, 183)];
    expect(mirar({ dif: -183, ventas })[0]).toMatchObject({ clave: "venta", venta: { id: 2 } });
    expect(claves({ dif: 183, ventas })).toEqual(["anotar"]);
    expect(claves({ dif: -183, ventas, bolsillo: "EFECTIVO" })).toEqual(["anotar"]);
  });

  it("si sobra justo lo que debían, pregunta si ya pagaron", () => {
    const deudas = [{ id: 9, en: "2026-12-27T02:00:00.000Z", titulo: "Mesa 3", monto: 183, nota: null }];
    expect(claves({ dif: 183, deudas })).toEqual(["deuda", "anotar"]);
    expect(claves({ dif: 100, deudas, compras: [compra(1, 100)] })).toEqual(["anotar"]);
  });
});

describe("buscarVentas", () => {
  const ventas = [venta(1, 183), venta(2, 1500, "Mesa 1 · 2 Ron"), venta(3, 12.5, "Coca")];
  it("por monto, mesa o producto, sin importar tildes", () => {
    expect(buscarVentas(ventas, "")).toHaveLength(3);
    expect(buscarVentas(ventas, "183").map((v) => v.id)).toEqual([1]);
    expect(buscarVentas(ventas, "1500").map((v) => v.id)).toEqual([2]);
    expect(buscarVentas(ventas, "12,5").map((v) => v.id)).toEqual([3]);
    expect(buscarVentas(ventas, "mesa pacena").map((v) => v.id)).toEqual([1]);
  });
});
