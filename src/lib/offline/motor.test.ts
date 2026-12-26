import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getProductos = vi.fn();
const rubro = { actual: "BILLAR" };

vi.mock("../api", () => ({
  api: {
    cajaActual: () => Promise.resolve({ caja: { id: 1, almacenId: 7 } }),
    getFormasPago: () => Promise.resolve([]),
    getCategorias: () => Promise.resolve([]),
    getProductos: (...a: unknown[]) => getProductos(...a),
    getClientesCredito: () => Promise.resolve([]),
  },
}));
vi.mock("./modo", () => ({ ventaSinInternet: () => true }));
vi.mock("./copias", () => ({
  claveCaja: () => "caja",
  claveCatalogo: (id: number) => `productos:${id}`,
  conCopia: (_: string, pedir: () => Promise<unknown>) => pedir(),
}));
vi.mock("./cola", () => ({
  cargarCola: () => Promise.resolve([]),
  hayPorSubir: () => false,
  sincronizar: () => Promise.resolve({}),
}));
vi.mock("./sesionLocal", () => ({ sedeDeCajaActual: () => null }));
vi.mock("../../store/useCupo", () => ({ useCupo: () => ({ actualizarCupo: () => {} }) }));
vi.mock("../../store/AuthContext", () => ({
  useAuth: () => ({ rubro: rubro.actual, negocio: { features: [] } }),
}));

import { refrescarCopiaDelCatalogo, useMotorOffline } from "./motor";

describe("la copia del catálogo para vender sin internet", () => {
  beforeEach(() => {
    getProductos.mockReset().mockResolvedValue([]);
  });

  it("en el billar es la del Punto de venta: sin lo que ya está en las mesas", async () => {
    rubro.actual = "BILLAR";
    const { unmount } = renderHook(() => useMotorOffline());
    await waitFor(() => expect(getProductos).toHaveBeenCalledWith(false, 7, true));
    // Y también al volver a guardarla después de cambiar un artículo.
    getProductos.mockClear();
    await refrescarCopiaDelCatalogo();
    expect(getProductos).toHaveBeenCalledWith(false, 7, true);
    unmount();
  });

  it("en los demás rubros se pide la de siempre", async () => {
    rubro.actual = "RESTAURANTE";
    const { unmount } = renderHook(() => useMotorOffline());
    await waitFor(() => expect(getProductos).toHaveBeenCalledWith(false, 7));
    unmount();
  });
});
