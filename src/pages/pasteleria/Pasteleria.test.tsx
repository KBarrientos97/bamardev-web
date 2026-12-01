import type { ReactNode } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, NEGOCIO_KEY, USER_KEY } from "../../lib/api";
import { fijarVentaSinInternet } from "../../lib/offline/modo";
import { enCurso } from "../../lib/pasteleria/enCurso";
import type { PedidoEncargo } from "../../lib/pasteleria/tipos";
import { DialogoCancelar, EntregarPedido } from "./CobrosDePedido";
import PosPasteleria from "./PosPasteleria";

/**
 * Lo que no puede fallar con plata de por medio: un doble toque o un reintento
 * no duplican la venta ni la entrega, la pastelería no usa la venta sin
 * internet de la app instalada, y cancelar dice lo que va a pasar.
 */

const llamadas = vi.hoisted(() => ({
  crearVenta: vi.fn(),
  entregar: vi.fn(),
  cancelar: vi.fn(),
  encolar: vi.fn(),
}));

vi.mock("../../store/AuthContext", async () => {
  const { permisosDe } = await import("../../test/sesiones");
  const negocio = { id: 36, nombre: "La Cereza", tipoNegocio: "PASTELERIA", features: ["pos", "caja", "pedidos_encargo"] };
  const usuario = { id: 1, username: "admin", rol: "ADMIN", ...permisosDe("ADMIN", { extra: ["pedidos_encargo.ver"] }) };
  const auth = { negocio, usuario, rubro: "PASTELERIA", incluye: () => false, puede: () => true, cupo: null, licencia: null };
  return { useAuth: () => auth };
});

vi.mock("../../lib/api", async (original) => {
  const real = await original<typeof import("../../lib/api")>();
  return {
    ...real,
    api: {
      cajaActual: vi.fn(async () => ({
        caja: { id: 4, estado: "ABIERTA", almacenId: 1, almacen: null, fechaApertura: "2026-12-01T13:00:00Z", montoApertura: 50 },
      })),
      getProductos: vi.fn(async () => [
        { id: 50, nombre: "Alfajor", tipoProducto: "ALMACENABLE", precio: 8, stockTotal: 10, habilitado: true, categoria: null },
      ]),
      getFormasPago: vi.fn(async () => [{ id: 1, nombre: "Efectivo" }]),
      getCategorias: vi.fn(async () => []),
      crearVenta: llamadas.crearVenta,
    },
  };
});
vi.mock("../../lib/pasteleria/api", () => ({
  apiPasteleria: {
    ajustes: vi.fn(async () => ({
      diasAnticipacion: 2,
      anticipoMinimoPct: 50,
      devolverAnticipo: false,
      extraPersonalizado: false,
      hoy: "2026-12-01",
      primeraFecha: "2026-12-03",
    })),
    agenda: vi.fn(async () => null),
    entregar: llamadas.entregar,
    cancelar: llamadas.cancelar,
  },
}));
vi.mock("../../lib/offline/ventas", () => ({ venderOEncolar: llamadas.encolar }));
vi.mock("../../lib/offline/turno", () => ({ LATIDO_MS: 60_000, latidoDeCaja: vi.fn(async () => null) }));
vi.mock("../pos/PantallaRecibo", () => ({ default: () => <p>Venta registrada</p> }));
vi.mock("../pos/PantallaHistorial", () => ({ default: () => null }));
vi.mock("../pos/PantallaCierre", () => ({ default: () => null, CierreOk: () => null }));
vi.mock("../pos/ModificarVenta", () => ({ default: () => null }));

const enRuta = (nodo: ReactNode) => render(<MemoryRouter>{nodo}</MemoryRouter>);

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  localStorage.setItem(USER_KEY, JSON.stringify({ id: 1 }));
  localStorage.setItem(NEGOCIO_KEY, JSON.stringify({ id: 36 }));
  enCurso.reabrir();
  Object.values(llamadas).forEach((f) => f.mockReset());
});

async function hastaElCobro() {
  enRuta(<PosPasteleria />);
  fireEvent.click(await screen.findByRole("button", { name: /Alfajor/ }));
  fireEvent.click(await screen.findByRole("button", { name: /Ver carrito/ }));
  fireEvent.click(screen.getByRole("button", { name: "Cobrar" }));
  fireEvent.click(await screen.findByRole("button", { name: /^Bs\s8,00$/ }));
}
const confirmar = () => screen.getByRole("button", { name: /Confirmar cobro|Registrando/ });

describe("vender en la pastelería", () => {
  it("un doble toque manda una sola venta", async () => {
    llamadas.crearVenta.mockReturnValue(new Promise(() => {}));
    await hastaElCobro();
    const boton = confirmar();
    // Los dos toques en el mismo instante, antes de que el botón se apague.
    act(() => {
      boton.click();
      boton.click();
    });
    expect(llamadas.crearVenta).toHaveBeenCalledTimes(1);
  });

  it("sin respuesta no inventa un rechazo ni encola, aun en la app instalada; el reintento repite la clave", async () => {
    fijarVentaSinInternet(true);
    llamadas.crearVenta
      .mockRejectedValueOnce(new ApiError("No hay conexión.", 0))
      .mockResolvedValueOnce({ id: 9, total: 8, detalles: [] });
    await hastaElCobro();
    await act(async () => fireEvent.click(confirmar()));
    expect(screen.getByText(/No sabemos si la venta se registró/)).toBeInTheDocument();
    expect(llamadas.encolar).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(confirmar()));
    expect(await screen.findByText("Venta registrada")).toBeInTheDocument();
    const claves = llamadas.crearVenta.mock.calls.map((c) => c[0].clienteRequestId);
    expect(claves).toHaveLength(2);
    expect(claves[0]).toBe(claves[1]);
    expect(llamadas.crearVenta.mock.calls[0][0]).toMatchObject({
      detalles: [{ productoId: 50, cantidad: 1, precio: 8 }],
      pagos: [{ formaPagoId: 1, monto: 8, recibido: 8 }],
      tipoPedido: "LOCAL",
    });
    expect(llamadas.crearVenta.mock.calls[0][0]).not.toHaveProperty("encolada");
    fijarVentaSinInternet(null);
  });

  it("si el reintento devuelve una venta ya anulada no la da por hecha: el próximo cobro es otro", async () => {
    llamadas.crearVenta
      .mockResolvedValueOnce({ id: 9, total: 8, estado: "ANULADO", detalles: [] })
      .mockResolvedValueOnce({ id: 10, total: 8, estado: "APROBADO", detalles: [] });
    await hastaElCobro();
    await act(async () => fireEvent.click(confirmar()));
    expect(screen.getByText(/está anulada/)).toBeInTheDocument();
    await act(async () => fireEvent.click(confirmar()));
    expect(await screen.findByText("Venta registrada")).toBeInTheDocument();
    const claves = llamadas.crearVenta.mock.calls.map((c) => c[0].clienteRequestId);
    expect(claves[0]).not.toBe(claves[1]);
  });
});

const pedido = {
  id: 7,
  codigo: "P-0007",
  estado: "LISTO",
  clienteNombre: "Carla",
  descripcion: "Torta Oreo",
  total: 185,
  anticipado: 92.5,
  saldo: 92.5,
  cancelacion: { devuelveAnticipo: true, monto: 92.5 },
} as unknown as PedidoEncargo;

describe("entregar y cancelar un pedido", () => {
  it("entrega cobrando sólo el saldo, y el reintento viaja con la misma clave", async () => {
    llamadas.entregar
      .mockRejectedValueOnce(new ApiError("El servidor no está disponible.", 504))
      .mockResolvedValueOnce({ pedido, venta: { id: 3, estado: "APROBADO" } });
    const entregado = vi.fn();
    enRuta(
      <EntregarPedido
        pedido={pedido}
        formasPago={[{ id: 1, nombre: "Efectivo" }]}
        onAtras={() => {}}
        onEntregado={entregado}
        onCambio={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /^Bs\s100,00$/ }));
    const boton = () => screen.getByRole("button", { name: /Cobrar Bs\s92,50 y entregar|Registrando/ });
    await act(async () => fireEvent.click(boton()));
    expect(screen.getByText(/No sabemos si se registró/)).toBeInTheDocument();
    await act(async () => fireEvent.click(boton()));
    expect(entregado).toHaveBeenCalledTimes(1);
    const [uno, dos] = llamadas.entregar.mock.calls.map((c) => c[1]);
    expect(uno).toMatchObject({ saldoEsperado: 92.5, pagos: [{ formaPagoId: 1, monto: 92.5, recibido: 100 }] });
    expect(dos.clienteRequestId).toBe(uno.clienteRequestId);
  });

  it("cancelar dice si se devuelve y manda lo que se mostró, con motivo", async () => {
    llamadas.cancelar.mockResolvedValue({ ...pedido, estado: "CANCELADO" });
    enRuta(<DialogoCancelar pedido={pedido} onClose={() => {}} onCancelado={() => {}} onCambio={() => {}} />);
    expect(screen.getByText(/Devuelve Bs\s92,50 al cliente/)).toBeInTheDocument();
    const boton = screen.getByRole("button", { name: "Sí, cancelar pedido" });
    await act(async () => fireEvent.click(boton));
    expect(llamadas.cancelar).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "No viene" } });
    await act(async () => {
      boton.click();
      boton.click();
    });
    expect(llamadas.cancelar).toHaveBeenCalledTimes(1);
    expect(llamadas.cancelar).toHaveBeenCalledWith(7, { motivo: "No viene", devolverAnticipo: true });
  });
});
