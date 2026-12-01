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
 * internet de la app instalada, y cancelar dice lo que va a pasar. Y que
 * acomodar la grilla no carga nada y un pausado pregunta antes de venderse.
 */

const llamadas = vi.hoisted(() => ({
  crearVenta: vi.fn(),
  entregar: vi.fn(),
  cancelar: vi.fn(),
  encolar: vi.fn(),
  pausados: vi.fn(),
  productos: vi.fn(),
}));

vi.mock("../../store/AuthContext", async () => {
  const { permisosDe } = await import("../../test/sesiones");
  const negocio = { id: 36, nombre: "La Cereza", tipoNegocio: "PASTELERIA", features: ["pos", "caja", "pedidos_encargo", "precio_libre"] };
  const usuario = { id: 1, username: "admin", rol: "ADMIN", ...permisosDe("ADMIN", { extra: ["pedidos_encargo.ver", "ventas.precio_libre"] }) };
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
      getProductos: llamadas.productos,
      productosPausados: llamadas.pausados,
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

const producto = (id: number, nombre: string, mas: object = {}) => ({
  id,
  nombre,
  tipoProducto: "ALMACENABLE",
  precio: 8,
  stockTotal: 10,
  habilitado: true,
  categoria: null,
  ...mas,
});
const ALFAJOR = producto(50, "Alfajor");

const enRuta = (nodo: ReactNode) => render(<MemoryRouter>{nodo}</MemoryRouter>);

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  localStorage.setItem(USER_KEY, JSON.stringify({ id: 1 }));
  localStorage.setItem(NEGOCIO_KEY, JSON.stringify({ id: 36 }));
  enCurso.reabrir();
  Object.values(llamadas).forEach((f) => f.mockReset());
  llamadas.productos.mockResolvedValue([ALFAJOR]);
  llamadas.pausados.mockResolvedValue({ sucursal: { id: 1, nombre: "Centro" }, pausados: [] });
});

async function hastaElCobro() {
  enRuta(<PosPasteleria />);
  fireEvent.click(await screen.findByText("Alfajor"));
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

describe("la grilla de la pastelería", () => {
  it("arrastrar una tarjeta la reacomoda y la guarda sin cargar nada; el extra sigue primero", async () => {
    llamadas.productos.mockResolvedValue([
      ALFAJOR,
      producto(51, "Brownie"),
      producto(60, "Extra personalizado", { precioLibre: true }),
    ]);
    enRuta(<PosPasteleria />);
    const tarjeta = (nombre: string) => screen.getByText(nombre).closest("li")!;
    await screen.findByText("Alfajor");
    const orden = () => Array.from(tarjeta("Alfajor").parentElement!.children).map((li) => li.querySelector('button > span[class*="text-[15px]"]')?.textContent);
    expect(orden()).toEqual(["Extra personalizado", "Alfajor", "Brownie"]);

    const brownie = tarjeta("Brownie");
    const destino = tarjeta("Alfajor");
    document.elementFromPoint = vi.fn(() => destino);
    fireEvent.pointerDown(brownie, { pointerType: "mouse", button: 0, clientX: 200, clientY: 10 });
    act(() => void window.dispatchEvent(new MouseEvent("pointermove", { clientX: 20, clientY: 10 })));
    act(() => void window.dispatchEvent(new MouseEvent("pointerup")));
    // El click que el navegador dispara al soltar.
    fireEvent.click(screen.getByText("Brownie"));

    expect(orden()).toEqual(["Extra personalizado", "Brownie", "Alfajor"]);
    expect(localStorage.getItem("bamardev.pos.orden_sin_negocio.pasteleria_admin")).toBe("51,50,60");
    expect(screen.queryByRole("button", { name: /Ver carrito/ })).not.toBeInTheDocument();
  });

  it("un pausado pregunta antes de agregarse, y no vuelve a preguntar con él en el carrito", async () => {
    llamadas.pausados.mockResolvedValue({
      sucursal: { id: 1, nombre: "Centro" },
      pausados: [{ productoId: 50, nombre: "Alfajor", desde: "2026-12-01T12:00:00Z", por: null }],
    });
    enRuta(<PosPasteleria />);
    expect(await screen.findByRole("button", { name: "Pausados (1)" })).toBeInTheDocument();
    expect(llamadas.pausados).toHaveBeenCalledWith(1);
    const tocar = () => fireEvent.click(screen.getByText("Alfajor", { selector: "li span" }));

    tocar();
    expect(screen.getByText(/está pausado en Centro/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("button", { name: /Ver carrito/ })).not.toBeInTheDocument();

    tocar();
    fireEvent.click(screen.getByRole("button", { name: "Sí, venderlo" }));
    tocar();
    expect(screen.queryByText(/está pausado en Centro/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Ver carrito \(2\)/ })).toBeInTheDocument();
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
