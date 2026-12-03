import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CompraCosto, HistorialCostos as Historial } from "../types";

vi.setConfig({ testTimeout: 30_000 });

vi.mock("../lib/api", () => ({ api: { historialCostos: vi.fn() } }));

import { api } from "../lib/api";
import HistorialCostos from "./HistorialCostos";

function compra(extra: Partial<CompraCosto>): CompraCosto {
  return {
    movimientoId: 1,
    fecha: "2026-12-01",
    comprobante: null,
    descripcion: null,
    almacen: null,
    cantidad: 10,
    costoUnitario: 6.3,
    total: 63,
    costoAnterior: null,
    variacion: null,
    esCostoActual: false,
    ...extra,
  };
}

const historial = (compras: CompraCosto[]): Historial => ({
  productoId: 1,
  nombre: "Arroz",
  esInsumo: true,
  unidad: "Kilogramo",
  costoActual: 6.3,
  ultimoCosto: 6.3,
  costoMinimo: 6,
  costoMaximo: 6.3,
  costoPromedio: 6.2,
  cantidadTotal: 30,
  montoTotal: 186,
  compras,
});

beforeEach(() => vi.clearAllMocks());

describe("el porcentaje del historial de costos (4-dic)", () => {
  it("dice «5,1 %» con coma y un espacio, como el resto de la pantalla, con su flecha", async () => {
    vi.mocked(api.historialCostos).mockResolvedValue(
      historial([
        compra({ movimientoId: 3, costoAnterior: 6, variacion: 5.1 }),
        compra({ movimientoId: 2, costoUnitario: 6, costoAnterior: 5, variacion: 100 }),
        compra({ movimientoId: 1, costoUnitario: 5 }),
      ]),
    );
    render(<HistorialCostos productoId={1} nombre="Arroz" onClose={() => {}} />);
    expect(await screen.findByText("5,1 %")).toBeInTheDocument();
    expect(screen.getByText("100 %")).toBeInTheDocument();
    expect(screen.queryByText(/\d\.\d%/)).not.toBeInTheDocument();
  });

  it("una compra al mismo costo no lleva flecha ni porcentaje: dice «sin cambio»", async () => {
    vi.mocked(api.historialCostos).mockResolvedValue(
      historial([compra({ movimientoId: 2, costoAnterior: 6.3, variacion: 0.004 }), compra({ movimientoId: 1 })]),
    );
    render(<HistorialCostos productoId={1} nombre="Arroz" onClose={() => {}} />);
    expect(await screen.findByText("sin cambio")).toBeInTheDocument();
    expect(screen.queryByText(/0,0/)).not.toBeInTheDocument();
  });
});
