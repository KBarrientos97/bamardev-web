import { beforeEach, describe, expect, it, vi } from "vitest";
import { estadoResultado } from "../../../lib/resultado";
import type { Gasto } from "../../../types";

const financiero = vi.fn();
const resumen = vi.fn();
const efectivoBillar = vi.fn();
const clasesAcademia = vi.fn();
const getGastos = vi.fn();

vi.mock("../api", () => ({
  apiReportes: {
    financiero: (...a: unknown[]) => financiero(...a),
    resumen: (...a: unknown[]) => resumen(...a),
    efectivoBillar: (...a: unknown[]) => efectivoBillar(...a),
    clasesAcademia: (...a: unknown[]) => clasesAcademia(...a),
  },
}));
vi.mock("../../../lib/api", () => ({ api: { getGastos: (...a: unknown[]) => getGastos(...a) } }));

import { cargarResultado, resultadoDeCarga } from "./EstadoResultado.carga";
import { gastosDeCaja, perfilResultado } from "./EstadoResultado.datos";

const gasto = (id: number, monto: number, categoria = "ALQUILER") => ({ id, concepto: categoria, categoria, categoriaNombre: categoria, monto, pagado: 0 }) as Gasto;

const RANGO = { desde: "2027-01-01", hasta: "2027-01-31" };
const FIN = { ventas: 10000, costoVentas: 4000, utilidadBruta: 6000 };

beforeEach(() => {
  vi.clearAllMocks();
  financiero.mockResolvedValue(FIN);
  resumen.mockResolvedValue({ tickets: { valor: 3 } });
  efectivoBillar.mockResolvedValue({ porMotivo: { CENA: { monto: 300 }, GASTO: { monto: 200 } } });
  clasesAcademia.mockResolvedValue({ cursos: [] });
  getGastos.mockResolvedValue([gasto(1, 1500), gasto(2, 800, "SUELDOS")]);
});

describe("la carga del Estado de resultado", () => {
  it("la ganancia que se reparte es la misma cuenta del reporte, no una segunda", async () => {
    const carga = await cargarResultado(RANGO, RANGO, perfilResultado("RESTAURANTE"), { soloLaCuenta: true });
    // 6000 - 1500 - 800: la que daría el reporte con los mismos datos.
    expect(resultadoDeCarga(carga).utilidadNeta).toBe(estadoResultado(FIN, [gasto(1, 1500), gasto(2, 800, "SUELDOS")]).utilidadNeta);
    expect(resultadoDeCarga(carga).utilidadNeta).toBe(3700);
  });

  it("un billar resta las cenas y los gastos de la caja, como el reporte", async () => {
    const carga = await cargarResultado(RANGO, RANGO, perfilResultado("BILLAR"), { soloLaCuenta: true });
    expect(efectivoBillar).toHaveBeenCalledTimes(1);
    expect(resultadoDeCarga(carga).utilidadNeta).toBe(estadoResultado(FIN, [gasto(1, 1500), gasto(2, 800, "SUELDOS")], gastosDeCaja(await efectivoBillar())).utilidadNeta);
    expect(resultadoDeCarga(carga).utilidadNeta).toBe(3200);
  });

  it("si falla el efectivo del billar falla la carga entera: una ganancia sin los gastos de la caja sale inflada", async () => {
    efectivoBillar.mockRejectedValue(new Error("sin red"));
    await expect(cargarResultado(RANGO, RANGO, perfilResultado("BILLAR"), { soloLaCuenta: true })).rejects.toThrow("sin red");
  });

  it("si fallan los gastos falla la carga entera", async () => {
    getGastos.mockRejectedValue(new Error("sin red"));
    await expect(cargarResultado(RANGO, RANGO, perfilResultado("RESTAURANTE"))).rejects.toThrow("sin red");
  });

  it("sólo la cuenta no pide el resumen ni las clases; el reporte sí", async () => {
    await cargarResultado(RANGO, RANGO, perfilResultado("ACADEMIA"), { soloLaCuenta: true });
    expect(resumen).not.toHaveBeenCalled();
    expect(clasesAcademia).not.toHaveBeenCalled();
    await cargarResultado(RANGO, RANGO, perfilResultado("ACADEMIA"));
    expect(resumen).toHaveBeenCalledTimes(1);
    expect(clasesAcademia).toHaveBeenCalledTimes(1);
  });

  it("el resumen o las clases que no llegan no tumban el reporte (no son una mitad de la cuenta)", async () => {
    resumen.mockRejectedValue(new Error("x"));
    clasesAcademia.mockRejectedValue(new Error("x"));
    const [fin, , res, , clases] = await cargarResultado(RANGO, RANGO, perfilResultado("ACADEMIA"));
    expect(fin).toBe(FIN);
    expect(res).toBeNull();
    expect(clases).toBeNull();
  });

  it("los gastos se piden por la medianoche local de los mismos días, sin el corte de la jornada", async () => {
    await cargarResultado({ ...RANGO, corteMin: 360 }, RANGO, perfilResultado("BILLAR"), { soloLaCuenta: true });
    const pedido = getGastos.mock.calls[0][0] as { desde: string; hasta: string };
    // Medianoche (00:00), no las 06:00 del corte de la jornada.
    expect(pedido.desde).toMatch(/^2027-01-01T00:00:00/);
    expect(pedido.hasta).toMatch(/^2027-02-01T00:00:00/);
  });
});
